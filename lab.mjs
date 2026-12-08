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
const sales=new Map();
const start=Number(await c.start()), offers=new Map();let from=0,state;
async function sync(){
 const block=await p.getBlock('latest');
 for(const log of (from<=block.number?await p.getLogs({address:c.target,fromBlock:from,toBlock:block.number}):[])){
  const e=c.interface.parseLog(log),slot=Number(e.args.slot);
  if(e.name==='Posted')sales.set(String(e.args.id),{id:String(e.args.id),seller:e.args.seller,amount:String(e.args.amount),price:E.formatEther(e.args.price)});
  if(e.name==='Closed')sales.delete(String(e.args.id));
  if(e.name==='Offer')offers.set(slot,{slot,price:E.formatEther(e.args.price),expiry:Number(e.args.expiry)});
  if(e.name==='Trade'||e.name==='Redeemed')offers.delete(slot);
 }
 from=block.number+1;
 state=JSON.stringify({start,minted:String(await c.totalSupply()),token:c.target,sales:[...sales.values()],network:'本地测试链',block:block.number,unlocked:Math.min(9344,128*(1+Math.floor((block.timestamp-start)/900))),offers:[...offers.values()].filter(x=>Number(x.price)>0&&x.expiry>block.timestamp)});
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
let job={running:false,message:'等待启动'};
http.createServer(async(req,res)=>{
 if(req.url==='/mining'){
  const reply=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(req.method==='GET')return reply(200,job);
  if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:18732'||req.headers.host!=='127.0.0.1:18732'||req.headers['x-tid-local']!=='1')return reply(403,{error:'请通过本地官网启动'});
  try{
   let body='';for await(const part of req){body+=part;if(body.length>512)return reply(413,{error:'请求过长'})}
   const {slots}=JSON.parse(body);
   if(!Array.isArray(slots)||slots.length<1||slots.length>4||slots.some(x=>!Number.isInteger(x)||x<0||x>=JSON.parse(state).unlocked))return reply(400,{error:'叶位无效'});
   if(job.running)return reply(409,{error:'已有任务运行中'});
   const candidates=['.venv/Scripts/python.exe','.venv/bin/python','../.venv/Scripts/python.exe'];
   const py=process.env.SYNDREL_PYTHON||candidates.filter(f=>fs.existsSync(f)).map(f=>pathUtil.resolve(f))[0]||'python';
   const child=spawn(process.execPath,['client.mjs','mine',[...new Set(slots)].join(',')],{windowsHide:true,env:{...process.env,SYNDREL_PYTHON:py,TID_ASSET:'TIDE'},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',d=>output=(output+d).slice(-8192));child.stderr.resume();
   job={running:true,message:'本机任务运行中 · '+slots.join(', ')};
   child.on('error',()=>{job={running:false,message:'矿工启动失败'}});
   child.on('close',code=>{const count=output.split('\n').filter(x=>x.includes('"tx"')).length;job={running:false,message:code===0?'已结束 · '+count+' 份上链（已占用叶位会跳过）':'任务失败，请在终端检查 GPU、Gas 和叶位状态'}});
   return reply(202,job)
  }catch{return reply(400,{error:'请求无效'})}
 }

 if(req.url==='/state'){res.setHeader('Content-Type','application/json');return res.end(state)}
 const asset=assets.get(req.url);if(!asset){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',asset[0]);res.end(asset[1]);
}).listen(18732,'127.0.0.1',()=>console.log('TID-73 · http://127.0.0.1:18732'));
