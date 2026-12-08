import http from 'node:http';
import {execFileSync,spawn} from 'node:child_process';
import pathUtil from 'node:path';
import fs from 'node:fs';
import ganache from 'ganache';
import * as E from 'ethers';
import {artifact,factory} from './protocol.mjs';
fs.mkdirSync(".lab",{recursive:true});
const rpc=ganache.server({wallet:{deterministic:true},chain:{chainId:31337},logging:{quiet:true},database:{dbPath:'.lab/chain-v2'}});
const rpcPort=Number(process.env.TID_RPC_PORT || 18546);
const webPort=Number(process.env.TID_WEB_PORT || 18732);
const webHost='127.0.0.1:'+webPort;
await rpc.listen(rpcPort,'127.0.0.1');
const p=new E.JsonRpcProvider('http://127.0.0.1:'+rpcPort),s=await p.getSigner();
const path='.lab/deployment-market-bilateral200.json';
let c;
if(fs.existsSync(path)) c=new E.Contract(JSON.parse(fs.readFileSync(path)).address,artifact.abi,s);
else{
 const reg=await new E.ContractFactory(factory.abi,factory.evm.bytecode.object,s).deploy(65536,256,E.ZeroAddress,await (await p.getSigner(2)).getAddress());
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
const pythonPaths=['.venv/Scripts/python.exe','.venv/bin/python','../.venv/Scripts/python.exe'];
const python=process.env.SYNDREL_PYTHON||pythonPaths.filter(f=>fs.existsSync(f)).map(f=>pathUtil.resolve(f))[0]||'python';
let devices=[];
function detect(){try{devices=JSON.parse(execFileSync(python,['miner.py','devices'],{encoding:'utf8',windowsHide:true,timeout:10000}));}catch{devices=[]}}
detect();
let job={running:false,message:'Ready to mine.'},stopping=false;
let stopFile=null;
async function mineLoop(first,continuous){
 let count=0,rounds=0,slots=first;
 try{
  while(!stopping){
   if(!slots?.length){
    const unlocked=JSON.parse(state).unlocked;
    slots=[];
    for(let i=0;i<unlocked && slots.length<Math.min(16,Math.max(4,devices.length));i++)if(!roots.has(i)&&await c.owner(i)===E.ZeroHash)slots.push(i);
    if(!slots.length){if(unlocked===9344){job.message='Season complete.';break}if(Date.now()/1000>=start+unlocked/128*900)await p.send('evm_mine',[]);job.message='Waiting for open slots. Stop at any time.';await new Promise(r=>setTimeout(r,1500));slots=null;continue}
   }
   if(stopping)break;
   job.message='Mining slots '+slots.join(', ')+' · '+count+' confirmed';
   const output=await new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['client.mjs','mine',slots.join(',')],{windowsHide:true,env:{...process.env,SYNDREL_PYTHON:python,TID_STOP_FILE:stopFile,TID_ASSET:'TIDE'},stdio:['ignore','pipe','pipe']});
    let logs='';child.stdout.on('data',d=>logs=(logs+d).slice(-16384));child.stderr.resume();
    child.on('error',reject);child.on('close',code=>code===0||stopping?resolve(logs):reject(Error('Mining failed. Check OpenCL, test gas and available slots.')));
   });
   count+=output.split('\n').filter(x=>x.includes('"tx"')).length;rounds++;
   job.confirmed=count;job.rounds=rounds;
   if(!continuous)break;slots=null;
  }
  job.message=(stopping?'Stopped':'Finished')+' · '+count+' lots confirmed.';
 }catch(e){job.message=e.message}finally{job.running=false;fs.rmSync(stopFile,{force:true})}
}
http.createServer(async(req,res)=>{
 if(req.url==='/lot'){
  const reply=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(req.method!=='POST'||req.headers.origin!=='http://'+webHost||req.headers.host!==webHost||req.headers['x-tid-local']!=='1')return reply(403,{error:'Local requests only.'});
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
  if(req.method==='GET')return reply(200,{...job,devices});
  if(req.method!=='POST'||req.headers.origin!=='http://'+webHost||req.headers.host!==webHost||req.headers['x-tid-local']!=='1')return reply(403,{error:'Use the local site.'});
  try{
   let body='';for await(const part of req){body+=part;if(body.length>512)return reply(413,{error:'Request too large.'})}
   const {slots,action,continuous}=JSON.parse(body);
   if(action==='stop'){if(job.running){stopping=true;fs.writeFileSync(stopFile,'stop');job.message='Stopping after the current GPU dispatch or submitted transaction…'}return reply(200,job)}
   if(job.running)return reply(409,{error:'Miner already running.'});
   if(!devices.length){detect();if(!devices.length)return reply(400,{error:'No compatible local OpenCL GPU found.'})}
   if(!Array.isArray(slots)||slots.length>4||(!continuous&&!slots.length)||slots.some(x=>!Number.isInteger(x)||x<0||x>=JSON.parse(state).unlocked))return reply(400,{error:'Invalid slot selection.'});
   stopping=false;stopFile=pathUtil.resolve('.lab','stop-'+Date.now());
   job={running:true,continuous:Boolean(continuous),confirmed:0,rounds:0,message:'Starting local miner…'};
   void mineLoop([...new Set(slots)],continuous);
   return reply(202,job)
  }catch{return reply(400,{error:'Invalid request.'})}
 }

 if(req.url==='/state'){res.setHeader('Content-Type','application/json');return res.end(state)}
 const asset=assets.get(req.url);if(!asset){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',asset[0]);res.end(asset[1]);
}).listen(webPort,'127.0.0.1',()=>console.log('TID-73 · http://'+webHost));

