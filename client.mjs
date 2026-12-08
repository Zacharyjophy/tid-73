import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import * as E from 'ethers';
import {artifact,factory,key,sign} from './protocol.mjs';
const [op,ids,arg]=process.argv.slice(2);
const p=new E.JsonRpcProvider('http://127.0.0.1:'+Number(process.env.TID_RPC_PORT || 18546)),s=await p.getSigner(op==='buy'||op==='fill'?1:0);
if((await p.getNetwork()).chainId!==31337n)throw Error('Local laboratory only');
const deployment=JSON.parse(fs.readFileSync('.lab/deployment-bound-work-v3.json'));
const registry=new E.Contract(deployment.registry,factory.abi,s);
if(op==='issue'){await(await registry.issuePaid(ids,BigInt(arg),BigInt(process.argv[5]||'0'))).wait();console.log(await registry.asset(ids));await p.destroy();process.exit(0)}
const token=await registry.asset(process.env.TID_ASSET||'TIDE');
if(token===E.ZeroAddress)throw Error('Unknown asset');
const c=new E.Contract(token,artifact.abi,s);
const price=await c.mintPrice();
if(['mine','submit','prepare'].includes(op)){
 console.log(JSON.stringify({mintPriceWei:String(price),protocolFeeWei:String(price/20n),treasury:await c.treasury(),issuer:await c.issuer(),gas:'separate'}));
 if(price!==BigInt(process.env.TID_ACCEPT_MINT_WEI||'0'))throw Error('Set TID_ACCEPT_MINT_WEI to accept exact price');
}
const hardwareRequired = ['mine','submit','prepare'].includes(op) && await c.gate() !== E.ZeroAddress;
function claimEvidence(proof) {
 const evidence = proof.evidence ?? '0x';
 if (!E.isHexString(evidence, true) || (hardwareRequired && evidence === '0x'))
  throw Error('This deployment requires hardware execution evidence for each proof.');
 return evidence;
}
if (op === 'mine' && hardwareRequired)
 throw Error('The OpenCL miner produces work proofs only. Use an attested miner and submit its evidence with each proof.');
const saveKey=()=>{const k=key();fs.writeFileSync('.lab/'+k.root+'.key',k.sk,{flag:'wx',mode:0o600});return k};
const lab=fs.mkdtempSync('.lab/job-');
if(op==='mine'||op==='prepare'){
 const slots=[...new Set(ids.split(',').map(Number))],jobs=[],keys=new Map();
 for(const slot of slots){if(process.env.TID_STOP_FILE && fs.existsSync(process.env.TID_STOP_FILE))break;if(await c.owner(slot)!==E.ZeroHash)continue;await(await c.open(Math.floor(slot/128))).wait();const k=saveKey();keys.set(slot,k);jobs.push([slot,(await c.challenge(slot,k.root)).slice(2),Number(await c.work(slot))])}
 fs.writeFileSync(lab+'/jobs.json',JSON.stringify(jobs));
 fs.writeFileSync(lab+'/owners.json',JSON.stringify({token,submitter:await s.getAddress(),roots:Object.fromEntries([...keys].map(([i,k])=>[i,k.root]))}));
 if(op==='prepare'){console.log(lab);await p.destroy();process.exit(0)}
 const proofs=JSON.parse(execFileSync(process.env.SYNDREL_PYTHON||'python',['miner.py','mine','--jobs',lab+'/jobs.json'],{encoding:'utf8'}));
 for(const r of proofs){if(process.env.TID_STOP_FILE && fs.existsSync(process.env.TID_STOP_FILE))break;try{const tx=await c.claim(r.slot,keys.get(r.slot).root,r.nonces,claimEvidence(r),{value:price});await tx.wait();console.log(JSON.stringify({slot:r.slot,tx:tx.hash}))}catch(e){console.error(r.slot,e.shortMessage||e.message);process.exitCode=1}}
}else if(op==='submit'){
 const manifest=JSON.parse(fs.readFileSync(ids)),rs=JSON.parse(fs.readFileSync(arg));
 if(manifest.token!==token || manifest.submitter!==await s.getAddress())throw Error('Claim asset or submitter mismatch. Prepare a new job for this account.');
 for(const r of rs)await(await c.claim(r.slot,manifest.roots[r.slot],r.nonces,claimEvidence(r),{value:price})).wait();
}else if(op==='sell'||op==='cancel'||op==='redeem'){
 const slot=Number(ids),root=await c.owner(slot),sk=fs.readFileSync('.lab/'+root+'.key');
 const {createHash}=await import('node:crypto');const pub=Array.from({length:512},(_,i)=>createHash('sha256').update(sk.subarray(32*i,32*i+32)).digest());
 if(op==='redeem'){
  const msg=await c.redeemMessage(slot,E.getAddress(arg)),file='.lab/'+root+'.order';
  if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify({op,msg}),{flag:'wx'});
  const saved=JSON.parse(fs.readFileSync(file));if(saved.op!==op||saved.msg!==msg)throw Error('One-time key committed');
  await(await c.redeem(slot,arg,sign({sk,pub},msg))).wait();await p.destroy();process.exit(0);
 }
 const file='.lab/'+root+'.order';let rec;
 if(fs.existsSync(file)){rec=JSON.parse(fs.readFileSync(file));if(rec.op!==op||rec.arg!==(arg||''))throw Error('One-time key already committed to another order')}
 else{const n=saveKey(),o=[await s.getAddress(),op==='cancel'?'0':E.parseEther(arg).toString(),(await p.getBlock('latest')).timestamp+86400];rec={op,arg:arg||'',next:n.root,o,msg:await c.orderMessage(slot,n.root,o)};fs.writeFileSync(file,JSON.stringify(rec),{flag:'wx'})}
 if(await c.orderMessage(slot,rec.next,rec.o)!==rec.msg)throw Error('Order changed');
 await(await c.order(slot,rec.next,rec.o,sign({sk,pub},rec.msg))).wait();
}else if(op==='buy'){
 const slot=Number(ids),seq=await c.sequence(slot),o=await c.offers(slot);if((process.env.TID_EXPECT_SEQ && seq!==BigInt(process.env.TID_EXPECT_SEQ))||o.price!==E.parseEther(arg))throw Error('Price changed');await(await c.buy(slot,seq,saveKey().root,{value:await c.buyerTotal(o.price)})).wait();
}else if(op==='transfer'){
 const tx=await c.transfer(E.getAddress(ids),BigInt(arg));await tx.wait();console.log(tx.hash);
}else if(op==='post'){
 const receipt=await(await c.post(BigInt(ids),E.parseEther(arg))).wait();
 console.log(String(receipt.logs.map(l=>c.interface.parseLog(l)).find(e=>e.name==='Posted').args.id));
}else if(op==='unlist')await(await c.cancelSale(BigInt(ids))).wait();
else if(op==='fill')await(await c.fill(BigInt(ids),{value:await c.buyerTotal(E.parseEther(arg))})).wait();
else if(op==='withdraw')await(await c.withdraw()).wait();
else throw Error('mine SLOTS | sell SLOT ETH | cancel SLOT | buy SLOT ETH | withdraw');
await p.destroy();
