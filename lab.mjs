import http from 'node:http';
import fs from 'node:fs';
import ganache from 'ganache';
import * as E from 'ethers';
import {artifact} from './protocol.mjs';
fs.mkdirSync(".lab",{recursive:true});
const rpc=ganache.server({wallet:{deterministic:true},chain:{chainId:31337},logging:{quiet:true},database:{dbPath:'.lab/chain'}});
await rpc.listen(18545,'127.0.0.1');
const p=new E.JsonRpcProvider('http://127.0.0.1:18545'),s=await p.getSigner();
const path='.lab/deployment.json';
let c;
if(fs.existsSync(path)) c=new E.Contract(JSON.parse(fs.readFileSync(path)).address,artifact.abi,s);
else{c=await new E.ContractFactory(artifact.abi,artifact.evm.bytecode.object,s).deploy(65536,256,E.ZeroAddress);await c.waitForDeployment();fs.writeFileSync(path,JSON.stringify({address:c.target}));await(await c.open(0)).wait()}
const start=Number(await c.start()), offers=new Map();let from=0,state;
async function sync(){
 const block=await p.getBlock('latest');
 for(const log of (from<=block.number?await p.getLogs({address:c.target,fromBlock:from,toBlock:block.number}):[])){
  const e=c.interface.parseLog(log),slot=Number(e.args.slot);
  if(e.name==='Offer')offers.set(slot,{slot,price:E.formatEther(e.args.price),expiry:Number(e.args.expiry)});
  if(e.name==='Trade')offers.delete(slot);
 }
 from=block.number+1;
 state=JSON.stringify({network:'本地测试链',block:block.number,unlocked:Math.min(9344,128*(1+Math.floor((block.timestamp-start)/900))),offers:[...offers.values()].filter(x=>Number(x.price)>0&&x.expiry>block.timestamp)});
}
await sync();setInterval(async function tick(){if(tick.busy)return;tick.busy=true;try{await sync()}catch(e){console.error(e.shortMessage||e.message)}finally{tick.busy=false}},1500);
const page=fs.readFileSync('index.html');
http.createServer((req,res)=>{if(req.url==='/state'){res.setHeader('Content-Type','application/json');res.end(state)}else if(req.url==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(page)}else{res.writeHead(404);res.end()}}).listen(18731,'127.0.0.1',()=>console.log('Syndrel · http://127.0.0.1:18731'));

