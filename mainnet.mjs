import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as E from 'ethers';
import {artifact, factory, sign} from './protocol.mjs';

const REGISTRY = '0xf80cC5c414c690EAe6D78822bBBD6bda4f7990B2';
const TIDE = '0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f';
const [action = 'status', slotArg] = process.argv.slice(2);
const python = process.env.SYNDREL_PYTHON || 'python';
const keystore = process.env.TID_KEYSTORE || path.join(os.homedir(), '.tid73', 'mining-wallet.json');

function password(confirm = false) {
    if (!process.stdin.isTTY) throw Error('Open an interactive terminal to unlock the keystore.');
    const code = [
        'import getpass,sys',
        'p=getpass.getpass("Keystore password: ")',
        ...(confirm ? ['if len(p)<12 or p!=getpass.getpass("Repeat password: "): sys.exit("Use a matching password of at least 12 characters.")'] : []),
        'sys.stdout.buffer.write(p.encode("utf8"))'
    ].join('\n');
    return execFileSync(python, ['-c', code], {stdio:['inherit','pipe','inherit']}).toString('utf8');
}

// Each slot has exactly one initial key for this account and deployment.
// This CLI signs only redemption to the same Ethereum account.
function lotKey(wallet, slot) {
    const seed = crypto.createHmac('sha256', E.getBytes(wallet.privateKey))
        .update('TID73/LOT-KEY/1/1/' + TIDE + '/' + slot).digest();
    const sk = crypto.createHash('shake256', {outputLength:16384}).update(seed).digest();
    const pub = Array.from({length:512}, (_,i) => crypto.createHash('sha256').update(sk.subarray(i*32,i*32+32)).digest());
    return {sk, pub, root:E.sha256(Buffer.concat(pub))};
}

async function run() {
    if (action === 'wallet') {
        if (fs.existsSync(keystore)) throw Error('Keystore already exists: ' + keystore);
        const wallet = E.Wallet.createRandom();
        const encrypted = await wallet.encrypt(password(true));
        fs.mkdirSync(path.dirname(keystore), {recursive:true,mode:0o700});
        fs.writeFileSync(keystore, encrypted, {flag:'wx',mode:0o600,flush:true});
        console.log('Mining wallet:', wallet.address, '\nBack up the encrypted file and password:', keystore);
        return;
    }
    if (!['status','mine','redeem'].includes(action)) throw Error('Commands: status | wallet | mine [slot] | redeem <slot>');
    const provider = new E.JsonRpcProvider(process.env.TID_RPC_URL || 'https://ethereum-rpc.publicnode.com');
    try {
        if ((await provider.getNetwork()).chainId !== 1n) throw Error('Ethereum mainnet required.');
        const registry = new E.Contract(REGISTRY, factory.abi, provider);
        if (await registry.asset('TIDE') !== TIDE) throw Error('Official asset mismatch.');
        const asset = new E.Contract(TIDE, artifact.abi, provider);
        const [block,start,base,slope,price] = await Promise.all([provider.getBlock('latest'),asset.start(),asset.baseWork(),asset.slope(),asset.mintPrice()]);
        if (base !== 2n**36n || slope !== 2n**28n || price !== 0n) throw Error('Unexpected mining parameters.');
        const unlocked = Math.min(9344,128*(1+Math.floor((block.timestamp-Number(start))/900)));
        console.log('Ethereum mainnet | TIDE', TIDE, '| Unlocked slots:', unlocked);
        if (action === 'status') return;
        if (!fs.existsSync(keystore)) throw Error('Create a mining wallet first or set TID_KEYSTORE to an Ethereum V3 keystore.');
        if (slotArg !== undefined && (!/^\d+$/.test(slotArg) || Number(slotArg)>=unlocked)) throw Error('Choose an unlocked slot.');
        if (action === 'redeem' && slotArg === undefined) throw Error('Specify the claimed slot.');
        const wallet = (await E.Wallet.fromEncryptedJson(fs.readFileSync(keystore,'utf8'),password())).connect(provider);
        const c = asset.connect(wallet);
        async function send(method,args) {
            const gas = await method.estimateGas(...args);
            const fees = await provider.getFeeData();
            const limit = gas*12n/10n;
            const cost = limit*fees.maxFeePerGas;
            if (cost > await provider.getBalance(wallet.address)) throw Error('Insufficient ETH for gas.');
            console.log('Maximum transaction fee:', E.formatEther(cost), 'ETH');
            const tx = await method(...args,{gasLimit:limit,maxFeePerGas:fees.maxFeePerGas,maxPriorityFeePerGas:fees.maxPriorityFeePerGas});
            console.log('Transaction:',tx.hash);
            await tx.wait();
        }
        let slot = Number(slotArg);
        if(action==='mine' && slotArg===undefined){
            const offset=crypto.randomInt(Math.min(128,unlocked));
            for(let i=0;i<unlocked;i++){
                const candidate=Math.floor(i/128)*128+(offset+i)%128;
                if(await c.owner(candidate)===E.ZeroHash){slot=candidate;break}
            }
            if(!Number.isInteger(slot)) throw Error('All unlocked slots are occupied.');
        }
        const key=lotKey(wallet,slot);
        const owner=await c.owner(slot);
        console.log('Wallet:',wallet.address,'| Slot:',slot);
        if(action==='redeem'){
            if(owner!==key.root) throw Error('This slot is not held by this wallet and key format.');
            const [sequence,units,quotedMessage]=await Promise.all([
                c.sequence(slot), c.unitsPerLot(), c.redeemMessage(slot,wallet.address)
            ]);
            if(sequence!==0n || units!==1000n) throw Error('Unexpected initial lot state.');
            const message=E.sha256(E.solidityPacked(
                ['string','uint256','address','uint32','uint64','bytes32','address','uint64'],
                ['TID73/REDEEM/1',1,TIDE,slot,sequence,key.root,wallet.address,units]
            ));
            if(message!==quotedMessage) throw Error('Redemption digest mismatch.');
            await send(c.redeem,[slot,wallet.address,sign(key,message)]);
            console.log('Redeemed to',wallet.address); return;
        }
        if(owner!==E.ZeroHash)throw Error('Slot already occupied.');
        const devices=JSON.parse(execFileSync(python,['miner.py','devices'],{encoding:'utf8'}));
        console.log('GPU:',devices.join(', '));
        if(await provider.getBalance(wallet.address)===0n)throw Error('Fund the mining wallet with mainnet ETH for gas.');
        const tide=Math.floor(slot/128);
        if(await c.anchor(tide)===E.ZeroHash)await send(c.open,[tide]);
        const job=[slot,(await c.challenge(slot,key.root)).slice(2),Number(await c.work(slot))];
        console.log('Mining four stages. Keep this terminal open.');
        const [result]=JSON.parse(execFileSync(python,['miner.py','mine','--jobs','-'],{input:JSON.stringify([job]),encoding:'utf8',stdio:['pipe','pipe','inherit']}));
        await send(c.claim,[slot,key.root,result.nonces]);
        if(await c.owner(slot)!==key.root)throw Error('Could not confirm lot ownership.');
        console.log('Claim confirmed. To redeem: npm run mainnet -- redeem '+slot);
    } finally { await provider.destroy(); }
}
run().catch(e=>{console.error(e.shortMessage || e.message);process.exitCode=1});
