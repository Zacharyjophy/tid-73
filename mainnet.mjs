import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as E from 'ethers';
import {recoverSaved,recoverOnChain} from './recovery.mjs';

const REGISTRY = '0x2aBa65ce5616d979E336C2b910617c4c74692db9';
const args=process.argv.slice(2);
let symbol=process.env.TID_SYMBOL || 'TIDE';
const standardMining=args.includes('--standard-asset');
const paidMining=args.includes('--paid-asset');
const selector=args.indexOf(standardMining?'--standard-asset':paidMining?'--paid-asset':'--asset');
if(selector>=0){
    if(!['status','mine','recover','redeem'].includes(args[0]) || selector!==args.length-2 || !/^(?:[A-Z]{3,8}|[0-9]{2,8})$/.test(args[selector+1])) throw Error('Use --asset followed by a registered ticker.');
    symbol=args[selector+1];
    args.splice(selector,2);
}
let tokenAddress = '0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f';
const [action = 'status', slotArg] = args;
const python = process.env.SYNDREL_PYTHON || 'python';
const keystore = process.env.TID_KEYSTORE || path.join(os.homedir(), '.tid73', 'mining-wallet.json');

function password(confirm = false) {
    if (!process.stdin.isTTY) throw Error('Open an interactive terminal to unlock the keystore.');
    const code = [
        'import getpass,sys,warnings',
        'warnings.simplefilter("error",getpass.GetPassWarning)',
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
        .update('TID73/LOT-KEY/1/1/' + tokenAddress + '/' + slot).digest();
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
    if (action === 'export') {
        if (!['private-key','mnemonic'].includes(slotArg) || process.argv.length !== 4) {
            throw Error('Usage: npm run mainnet -- export private-key | mnemonic');
        }
        if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) {
            throw Error('Open a private interactive terminal to display wallet secrets.');
        }
        const encrypted = fs.readFileSync(keystore,'utf8');
        if (!E.isKeystoreJson(encrypted)) throw Error('Expected an encrypted Ethereum V3 keystore.');
        const pass = password();
        let wallet;
        try { wallet = await E.Wallet.fromEncryptedJson(encrypted,pass); }
        catch { throw Error('Could not unlock the keystore. Check the password and wallet file.'); }
        if (slotArg === 'mnemonic' && !wallet.mnemonic?.phrase) {
            throw Error('This keystore has no recoverable mnemonic. Use export private-key to back up this wallet.');
        }
        console.log('Wallet:',wallet.address);
        if (slotArg === 'private-key') console.log('Private key:',wallet.privateKey);
        else {
            console.log('Derivation path:',wallet.path);
            console.log('Recovery phrase:',wallet.mnemonic.phrase);
        }
        return;
    }
    if (!['status','mine','redeem','recover'].includes(action)) throw Error('Commands: status | wallet | mine [slot] | recover | redeem <slot> | export private-key | export mnemonic');
    const {artifact, factory, sign} = await import('./protocol.mjs');
    const provider = new E.JsonRpcProvider(process.env.TID_RPC_URL || 'https://ethereum-rpc.publicnode.com');
    try {
        if ((await provider.getNetwork()).chainId !== 1n) throw Error('Ethereum mainnet required.');
        const registry = new E.Contract(standardMining?'0xdd46B5667547c275Fd509Da89C0A27125BD58f32':paidMining?'0xCd1c084239e177CC1c821Bda5468A74E2D7EE7fD':/^[0-9]+$/.test(symbol)?'0x6f27c16cfa98C44Dc825335a60bf7B0d18977a5E':REGISTRY, factory.abi, provider);
        let registered=await registry.asset(symbol);
        if(standardMining && registered===E.ZeroAddress){
            const legacy=new E.Contract('0x1a48ffCc86680f535B8062B01BaE149B94444fd2',factory.abi,provider);
            registered=await legacy.asset(symbol);
        }
        if(registered===E.ZeroAddress || (symbol==='TIDE' && registered!==tokenAddress)) throw Error('Unknown official asset.');
        tokenAddress=registered;
        const asset = new E.Contract(tokenAddress, artifact.abi, provider);
        const [block,start,base,slope,price] = await Promise.all([provider.getBlock('latest'),asset.start(),asset.baseWork(),asset.slope(),asset.mintPrice()]);
        if (base !== 2n**36n || slope !== 2n**28n) throw Error('Unexpected mining parameters.');
        const interval=paidMining?Number(await asset.unlockInterval()):900;
        if(![300,900].includes(interval))throw Error('Unknown release interval.');
        const unlocked = Math.min(9344,128*(1+Math.floor((block.timestamp-Number(start))/interval)));
        console.log('Ethereum mainnet |', symbol, tokenAddress, '| Claim price (ETH):', E.formatEther(price), '| Unlocked slots:', unlocked);
        if (action === 'status') return;
        if((action==='mine' || action==='recover') && price>E.parseEther(process.env.TID_MAX_CLAIM_ETH||(paidMining?'0.00073':'0'))) throw Error('Set TID_MAX_CLAIM_ETH to authorize this asset claim price.');
        if (!fs.existsSync(keystore)) throw Error('Create a mining wallet first or set TID_KEYSTORE to an Ethereum V3 keystore.');
        if (slotArg !== undefined && (!/^\d+$/.test(slotArg) || Number(slotArg)>=unlocked)) throw Error('Choose an unlocked slot.');
        if (action === 'redeem' && slotArg === undefined) throw Error('Specify the claimed slot.');
        const wallet = (await E.Wallet.fromEncryptedJson(fs.readFileSync(keystore,'utf8'),password())).connect(provider);
        const c = asset.connect(wallet);
        async function send(method,args,value=0n) {
            const counts=await Promise.all(['latest','pending'].map(tag=>provider.getTransactionCount(wallet.address,tag)));
            if(counts[0]!==counts[1]) throw Error('Wallet has a pending transaction. Retry after confirmation.');
            const gas = await method.estimateGas(...args,{value});
            const fees = await provider.getFeeData();
            const limit = gas*12n/10n;
            const cost = limit*fees.maxFeePerGas;
            if (cost+value > await provider.getBalance(wallet.address)) throw Error('Insufficient ETH for gas.');
            console.log('Maximum transaction fee:', E.formatEther(cost), 'ETH');
            const tx = await method(...args,{value,gasLimit:limit,maxFeePerGas:fees.maxFeePerGas,maxPriorityFeePerGas:fees.maxPriorityFeePerGas});
            console.log('Transaction:',tx.hash);
            return await tx.wait();
        }
        async function redeemClaim(slot,key){
            console.log('Claim confirmed. Redemption pending. To resume: npm run mainnet -- redeem '+slot);
            const [sequence,units,quotedMessage]=await Promise.all([
                c.sequence(slot), c.unitsPerLot(), c.redeemMessage(slot,wallet.address)
            ]);
            if(sequence!==0n || units===0n) throw Error('Unexpected initial lot state.');
            const message=E.sha256(E.solidityPacked(
                ['string','uint256','address','uint32','uint64','bytes32','address','uint64'],
                ['TID73/REDEEM/1',1,tokenAddress,slot,sequence,key.root,wallet.address,units]
            ));
            if(message!==quotedMessage) throw Error('Redemption digest mismatch.');
            const receipt=await send(c.redeem,[slot,wallet.address,sign(key,message)]);
            const minted=receipt.logs.some(log=>log.address.toLowerCase()===tokenAddress.toLowerCase()
                && log.fragment?.name==='Transfer' && log.args.from===E.ZeroAddress
                && log.args.to===wallet.address && log.args.amount===units);
            if(!minted)throw Error('Redemption receipt is missing the expected token mint: '+receipt.hash);
            console.log('Confirmed:',String(units),symbol,'minted to',wallet.address,'in',receipt.hash);
        }
        const proofDir=path.join(os.homedir(),'.tid73','work','1',tokenAddress,wallet.address);
        fs.mkdirSync(proofDir,{recursive:true,mode:0o700});
        if(action==='mine' || action==='recover'){
            await recoverSaved({claimPrice:price,dir:proofDir,unlocked,asset:c,deriveKey:slot=>lotKey(wallet,slot),send,redeem:redeemClaim});
            if(action==='recover'){
                await recoverOnChain({asset:c,first:26584211,last:block.number,deriveKey:slot=>lotKey(wallet,slot),redeem:redeemClaim});
                return;
            }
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
        if(owner===key.root){await redeemClaim(slot,key);return;}
        if(action==='mine' && slotArg!==undefined && BigInt(owner)===1n && fs.existsSync(path.join(proofDir,slot+'.json'))){console.log('Slot already redeemed:',slot);return;}
        if(action==='redeem')throw Error('No redeemable lot for this wallet and slot.');
        if(owner!==E.ZeroHash)throw Error('Slot already occupied.');
        const tide=Math.floor(slot/128);
        const needsOpen=await c.anchor(tide)===E.ZeroHash;
        // A valid result is needed for an exact claim estimate. Budget before hashing,
        // then use estimateGas for the actual transaction once the nonces are known.
        const fee=(await provider.getFeeData()).maxFeePerGas;
        const openingGas=needsOpen ? (await c.open.estimateGas(tide))*12n/10n : 0n;
        const count=paidMining||standardMining?await new E.Contract(tokenAddress,['function claims() view returns(uint32)'],provider).claims():0n;
        const claimGas=(standardMining?count===9343n:(count+1n)%128n===0n)?8000000n:150000n;
        const reserve=price+(claimGas+1150000n+openingGas)*fee;
        const balance=await provider.getBalance(wallet.address,'pending');
        console.log('Estimated ETH budget for claim, automatic redemption and any tide opening:',E.formatEther(reserve));
        if(balance<reserve)throw Error('Fund '+wallet.address+' before mining. Available ETH: '+E.formatEther(balance));
        const proofPath=path.join(proofDir,slot+'.json');
        if(!fs.existsSync(proofPath)){
            const devices=JSON.parse(execFileSync(python,['miner.py','devices'],{encoding:'utf8'}));
            console.log('GPU:',devices.join(', '));
        }
        if(needsOpen)await send(c.open,[tide]);
        const job=[slot,(await c.challenge(slot,key.root)).slice(2),Number(await c.work(slot))];
        let proof=fs.existsSync(proofPath)?JSON.parse(fs.readFileSync(proofPath,'utf8')):null;
        if(proof?.challenge!==job[1] || proof?.root!==key.root){
            console.log('Mining four stages. Keep this terminal open.');
            const [result]=JSON.parse(execFileSync(python,['miner.py','mine','--jobs','-'],{input:JSON.stringify([job]),encoding:'utf8',stdio:['pipe','pipe','inherit']}));
            proof={challenge:job[1],root:key.root,nonces:result.nonces};
            const temp=proofPath+'.'+crypto.randomUUID()+'.tmp';
            fs.writeFileSync(temp,JSON.stringify(proof),{flag:'wx',mode:0o600,flush:true});
            fs.renameSync(temp,proofPath);
        }
        console.log('Proof saved. Retry this slot with: npm run mainnet -- mine '+slot);
        await send(c.claim,[slot,key.root,proof.nonces],price);
        if(await c.owner(slot)!==key.root)throw Error('Could not confirm lot ownership.');
        await redeemClaim(slot,key);
    } finally { await provider.destroy(); }
}
run().catch(e=>{console.error(e.shortMessage || e.message);process.exitCode=1});
