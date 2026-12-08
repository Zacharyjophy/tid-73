import http from 'node:http';
import {spawn} from 'node:child_process';
import pathUtil from 'node:path';
import fs from 'node:fs';
import ganache from 'ganache';
import * as E from 'ethers';
import {artifact,factory} from './protocol.mjs';
fs.mkdirSync(".lab",{recursive:true});
const rpc=ganache.server({wallet:{deterministic:true},chain:{chainId:31337},logging:{quiet:true},database:{dbPath:'.lab/chain-v2'}});
await rpc.listen(18546,'127.0.0.1');
const p=new E.JsonRpcProvider('http://127.0.0.1:18546'),s=await p.getSigner();
const path='.lab/deployment-terminal.json';
let c;
if(fs.existsSync(path)) c=new E.Contract(JSON.parse(fs.readFileSync(path)).address,artifact.abi,s);
else{
 const reg=await new E.ContractFactory(factory.abi,factory.evm.bytecode.object,s).deploy(65536,256,E.ZeroAddress);
 await reg.waitForDeployment();c=new E.Contract(await reg.asset('TIDE'),artifact.abi,s);
 fs.writeFileSync(path,JSON.stringify({address:c.target,registry:reg.target}));await(await c.open(0)).wait();
}
const sales=new Map(),roots=new Map();
const start=Number(await c.start()), offers=new Map();let from=0,state;
async function sync(){
 const block=await p.getBlock('latest');
 for(const log of (from<=block.number?await p.getLogs({address:c.target,fromBlock:from,toBlock:block.number}):[])){
  const e=c.interface.parseLog(log),slot=Number(e.args.slot);
  if(['Found','Offer','Trade'].includes(e.name))roots.set(slot,await c.owner(slot,{blockTag:block.number}));
  if(e.name==='Redeemed')roots.set(slot,null);
  if(e.name==='Posted')sales.set(String(e.args.id),{id:String(e.args.id),seller:e.args.seller,amount:String(e.args.amount),price:E.formatEther(e.args.price)});
  if(e.name==='Closed')sales.delete(String(e.args.id));
  if(e.name==='Offer')offers.set(slot,{slot,sequence:String(e.args.seq),price:E.formatEther(e.args.price),expiry:Number(e.args.expiry)});
  if(e.name==='Trade'||e.name==='Redeemed')offers.delete(slot);
 }
 from=block.number+1;
 state=JSON.stringify({localLots:[...roots].filter(([,r])=>r && fs.existsSync('.lab/'+r+'.key')).map(([slot])=>slot),nextSlot:Array.from({length:9344},(_,i)=>i).find(i=>!roots.has(i)),start,minted:String(await c.totalSupply()),token:c.target,sales:[...sales.values()],network:'Local testnet',block:block.number,unlocked:Math.min(9344,128*(1+Math.floor((block.timestamp-start)/900))),offers:[...offers.values()].filter(x=>Number(x.price)>0&&x.expiry>block.timestamp)});
}
await sync();setInterval(async function tick(){if(tick.busy)return;tick.busy=true;try{await sync()}catch(e){console.error(e.shortMessage||e.message)}finally{tick.busy=false}},1500);
const assets=new Map([
 ['/terminal.css',['text/css;charset=utf-8',fs.readFileSync('terminal.css')]],
 ['/manual',['text/plain;charset=utf-8',fs.readFileSync('TRANSFERS.md')]],
 ['/protocol',['text/plain;charset=utf-8',fs.readFileSync('TID73.md')]],
 ['/', ['text/html;charset=utf-8',fs.readFileSync('index.html')]],
 ['/desk.js',['text/javascript;charset=utf-8',fs.readFileSync('desk.js')]],
 ['/ethers.js',['text/javascript',fs.readFileSync(new URL('../dist/ethers.umd.min.js',import.meta.resolve('ethers')))]]
]);
let job={running:false,message:'Ready to mine.'};
http.createServer(async(req,res)=>{
 if(req.url==='/lot'){
  const reply=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:18732'||req.headers.host!=='127.0.0.1:18732'||req.headers['x-tid-local']!=='1')return reply(403,{error:'Local requests only.'});
  try{
   let body='';for await(const part of req){body+=part;if(body.length>512)return reply(413,{error:'Request too large.'})}
   const {action,slot,price,sequence}=JSON.parse(body);
   if(!['sell','buy','cancel'].includes(action)||!Number.isInteger(slot)||slot<0||slot>=9344)throw Error('Invalid lot.');
   if(action!=='cancel'&&(typeof price!=='string'||!/^\d+(?:\.\d{1,18})?$/.test(price)||E.parseEther(price)<=0n))throw Error('Enter a positive ETH price.');
   const seq=String(await c.sequence(slot));if(action==='buy'&&seq!==sequence)throw Error('Quote changed. Refresh and retry.');
   const args=['client.mjs',action,String(slot)];if(action!=='cancel')args.push(price);
   await new Promise((resolve,reject)=>{const child=spawn(process.execPath,args,{windowsHide:true,env:{...process.env,TID_ASSET:'TIDE',TID_EXPECT_SEQ:seq},stdio:'ignore'});child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error('Transaction failed. Check ownership, funds and the current quote.')))});
   return reply(200,{message:'Transaction confirmed for lot #'+slot+'.'})
  }catch(e){return reply(400,{error:e.message})}
 }
 if(req.url==='/mining'){
  const reply=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(req.method==='GET')return reply(200,job);
  if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:18732'||req.headers.host!=='127.0.0.1:18732'||req.headers['x-tid-local']!=='1')return reply(403,{error:'Use the local site.'});
  try{
   let body='';for await(const part of req){body+=part;if(body.length>512)return reply(413,{error:'Request too large.'})}
   const {slots}=JSON.parse(body);
   if(!Array.isArray(slots)||slots.length<1||slots.length>4||slots.some(x=>!Number.isInteger(x)||x<0||x>=JSON.parse(state).unlocked))return reply(400,{error:'Invalid slot.'});
   if(job.running)return reply(409,{error:'Miner already running.'});
   const candidates=['.venv/Scripts/python.exe','.venv/bin/python','../.venv/Scripts/python.exe'];
   const py=process.env.SYNDREL_PYTHON||candidates.filter(f=>fs.existsSync(f)).map(f=>pathUtil.resolve(f))[0]||'python';
   const child=spawn(process.execPath,['client.mjs','mine',[...new Set(slots)].join(',')],{windowsHide:true,env:{...process.env,SYNDREL_PYTHON:py,TID_ASSET:'TIDE'},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',d=>output=(output+d).slice(-8192));child.stderr.resume();
   job={running:true,message:'Mining locally · '+slots.join(', ')};
   child.on('error',()=>{job={running:false,message:'Miner failed to start.'}});
   child.on('close',code=>{const count=output.split('\n').filter(x=>x.includes('"tx"')).length;job={running:false,message:code===0?'Finished: '+count+' lots confirmed. Claimed slots were skipped.':'Mining failed. Check GPU, test gas and slot availability.'}});
   return reply(202,job)
  }catch{return reply(400,{error:'Invalid request.'})}
 }

 if(req.url==='/state'){res.setHeader('Content-Type','application/json');return res.end(state)}
 const asset=assets.get(req.url);if(!asset){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',asset[0]);res.end(asset[1]);
}).listen(18732,'127.0.0.1',()=>console.log('TID-73 · http://127.0.0.1:18732'));
