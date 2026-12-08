import http from 'node:http';
import fs from 'node:fs';
import ganache from 'ganache';
import * as E from 'ethers';
import {artifact,factory} from './protocol.mjs';
fs.mkdirSync(".lab",{recursive:true});
const rpc=ganache.server({wallet:{deterministic:true},chain:{chainId:31337},logging:{quiet:true},database:{dbPath:'.lab/chain-v2'}});
await rpc.listen(18546,'127.0.0.1');
const p=new E.JsonRpcProvider('http://127.0.0.1:18546'),s=await p.getSigner();
const path='.lab/deployment-desk.json';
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
 state=JSON.stringify({token:c.target,sales:[...sales.values()],network:'本地测试链',block:block.number,unlocked:Math.min(9344,128*(1+Math.floor((block.timestamp-start)/900))),offers:[...offers.values()].filter(x=>Number(x.price)>0&&x.expiry>block.timestamp)});
}
await sync();setInterval(async function tick(){if(tick.busy)return;tick.busy=true;try{await sync()}catch(e){console.error(e.shortMessage||e.message)}finally{tick.busy=false}},1500);
const assets=new Map([
 ['/', ['text/html;charset=utf-8',fs.readFileSync('index.html')]],
 ['/desk.js',['text/javascript;charset=utf-8',fs.readFileSync('desk.js')]],
 ['/ethers.js',['text/javascript',fs.readFileSync(new URL('../dist/ethers.umd.min.js',import.meta.resolve('ethers')))]]
]);
http.createServer((req,res)=>{
 if(req.url==='/state'){res.setHeader('Content-Type','application/json');return res.end(state)}
 const asset=assets.get(req.url);if(!asset){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',asset[0]);res.end(asset[1]);
}).listen(18732,'127.0.0.1',()=>console.log('TID-73 · http://127.0.0.1:18732'));
