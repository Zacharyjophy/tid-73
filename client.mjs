import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import * as E from 'ethers';
import {artifact,key,sign} from './protocol.mjs';
const [op,ids,arg]=process.argv.slice(2);
const p=new E.JsonRpcProvider('http://127.0.0.1:18545'),s=await p.getSigner(op==='buy'?1:0);
if((await p.getNetwork()).chainId!==31337n)throw Error('Local laboratory only');
const c=new E.Contract(JSON.parse(fs.readFileSync('.lab/deployment.json')).address,artifact.abi,s);
const saveKey=()=>{const k=key();fs.writeFileSync('.lab/'+k.root+'.key',k.sk,{flag:'wx',mode:0o600});return k};
const lab=fs.mkdtempSync('.lab/job-');
if(op==='mine'){
 const slots=[...new Set(ids.split(',').map(Number))],jobs=[],keys=new Map();
 for(const slot of slots){if(await c.owner(slot)!==E.ZeroHash)continue;await(await c.open(Math.floor(slot/128))).wait();const k=saveKey();keys.set(slot,k);jobs.push([slot,(await c.challenge(slot,k.root)).slice(2),Number(await c.work(slot))])}
 fs.writeFileSync(lab+'/jobs.json',JSON.stringify(jobs));
 const proofs=JSON.parse(execFileSync(process.env.SYNDREL_PYTHON||'python',['miner.py','mine','--jobs',lab+'/jobs.json'],{encoding:'utf8'}));
 for(const r of proofs){try{const tx=await c.claim(r.slot,keys.get(r.slot).root,r.nonce,'0x');await tx.wait();console.log(JSON.stringify({slot:r.slot,tx:tx.hash}))}catch(e){console.error(r.slot,e.shortMessage||e.message);process.exitCode=1}}
}else if(op==='sell'||op==='cancel'){
 const slot=Number(ids),root=await c.owner(slot),sk=fs.readFileSync('.lab/'+root+'.key');
 const {createHash}=await import('node:crypto');const pub=Array.from({length:512},(_,i)=>createHash('sha256').update(sk.subarray(32*i,32*i+32)).digest());
 const file='.lab/'+root+'.order';let rec;
 if(fs.existsSync(file)){rec=JSON.parse(fs.readFileSync(file));if(rec.op!==op||rec.arg!==(arg||''))throw Error('One-time key already committed to another order')}
 else{const n=saveKey(),o=[await s.getAddress(),op==='cancel'?'0':E.parseEther(arg).toString(),(await p.getBlock('latest')).timestamp+86400];rec={op,arg:arg||'',next:n.root,o,msg:await c.orderMessage(slot,n.root,o)};fs.writeFileSync(file,JSON.stringify(rec),{flag:'wx'})}
 if(await c.orderMessage(slot,rec.next,rec.o)!==rec.msg)throw Error('Order changed');
 await(await c.order(slot,rec.next,rec.o,sign({sk,pub},rec.msg))).wait();
}else if(op==='buy'){
 const slot=Number(ids),seq=await c.sequence(slot),o=await c.offers(slot);if(o.price!==E.parseEther(arg))throw Error('Price changed');await(await c.buy(slot,seq,saveKey().root,{value:o.price})).wait();
}else if(op==='withdraw')await(await c.withdraw()).wait();
else throw Error('mine SLOTS | sell SLOT ETH | cancel SLOT | buy SLOT ETH | withdraw');
await p.destroy();
