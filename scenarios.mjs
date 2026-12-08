import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import ganache from 'ganache';
import solc from 'solc';
import * as E from 'ethers';
const hash=b=>crypto.createHash('sha256').update(b).digest();
function key(){const sk=crypto.randomBytes(16384),pub=Array.from({length:512},(_,i)=>hash(sk.subarray(32*i,32*i+32)));return {sk,pub,root:E.hexlify(hash(Buffer.concat(pub)))}}
function sign(k,msg){let parts=[];for(let i=0;i<256;i++){const bit=Number(BigInt(msg)>>BigInt(255-i)&1n),j=2*i+bit;parts.push(k.sk.subarray(j*32,j*32+32),k.pub[2*i+1-bit])}return Buffer.concat(parts)}
const {factory,artifact}=await import('./protocol.mjs');
const sim=ganache.provider({chain:{chainId:31337},logging:{quiet:true}}),p=new E.BrowserProvider(sim);
try{
 const s=await p.getSigner(),buyer=await p.getSigner(1);
 const reg=await new E.ContractFactory(factory.abi,factory.evm.bytecode.object,s).deploy(65536,256,E.ZeroAddress,await (await p.getSigner(2)).getAddress());await reg.waitForDeployment();
 const c=new E.Contract(await reg.asset('TIDE'),artifact.abi,s);
 assert.equal(await c.maxSupply(),9344000n);assert.equal(await c.totalSupply(),0n);
 await(await reg.connect(buyer).issuePaid('WAVE',17,1000)).wait();
 await assert.rejects(reg.issue.staticCall('TIDE',10));
 const other=new E.Contract(await reg.asset('WAVE'),artifact.abi,s);
 assert.equal(await other.maxSupply(),158848n);await(await other.open(0)).wait();
 await(await c.open(0)).wait();await assert.rejects(c.open.staticCall(72));
 fs.mkdirSync('.lab',{recursive:true});const keys=[key(),key(),key(),key()],k=keys[0],next=key(),b=key();
 const jobs=await Promise.all(keys.map(async (v,slot)=>[slot,(await c.challenge(slot,v.root)).slice(2),Number(await c.work(slot))]));
 fs.writeFileSync('.lab/jobs.json',JSON.stringify(jobs));
 const proofs=JSON.parse(execFileSync(process.env.SYNDREL_PYTHON||'python',['miner.py','mine','--jobs','.lab/jobs.json'],{encoding:'utf8'}));
 const changed=[...proofs[0].nonces]; changed[1]=String(BigInt(changed[1])+1n);
 await assert.rejects(c.claim.staticCall(0,k.root,changed,"0x"));
 await assert.rejects(c.claim.staticCall(1,k.root,proofs[0].nonces,"0x"));
 await assert.rejects(c.connect(buyer).claim.staticCall(0,b.root,proofs[0].nonces,'0x'));
 await(await c.connect(buyer).claim(0,k.root,proofs[0].nonces,'0x')).wait();
 assert.equal(await c.owner(0),k.root);
 for(const r of proofs.slice(1))await(await c.claim(r.slot,keys[r.slot].root,r.nonces,'0x')).wait();
 await assert.rejects(c.claim.staticCall(0,k.root,proofs[0].nonces,'0x'));
 await assert.rejects(other.claim.staticCall(0,k.root,proofs[0].nonces,'0x',{value:1000}));
 const to=await buyer.getAddress(),msg=await c.redeemMessage(1,to),auth=sign(keys[1],msg);
 await assert.rejects(c.redeem.staticCall(1,await s.getAddress(),auth));
 await(await c.redeem(1,to,auth)).wait();
 assert.equal(await c.balanceOf(to),1000n);await assert.rejects(c.redeem.staticCall(1,to,auth));
 await(await c.connect(buyer).transfer(await s.getAddress(),73)).wait();
 assert.equal(await c.balanceOf(to),927n);assert.equal(await other.totalSupply(),0n);
 const paidJob=[[0,(await other.challenge(0,k.root)).slice(2),Number(await other.work(0))]];
 fs.writeFileSync('.lab/paid-job.json',JSON.stringify(paidJob));
 const [paid]=JSON.parse(execFileSync(process.env.SYNDREL_PYTHON||'python',['miner.py','mine','--jobs','.lab/paid-job.json','--lane','9','--lanes','10'],{encoding:'utf8'}));
 await assert.rejects(other.claim.staticCall(0,k.root,paid.nonces,'0x'));
 await(await other.claim(0,k.root,paid.nonces,'0x',{value:1000})).wait();
 assert.equal(await other.credit(await c.treasury()),50n);assert.equal(await other.credit(to),950n);
 const price=123456n,order=[await s.getAddress(),price,4000000000];
 const sig=sign(k,await c.orderMessage(0,next.root,order));
 await(await c.order(0,next.root,order,sig)).wait();await assert.rejects(c.order.staticCall(0,next.root,order,sig));
 await assert.rejects(c.connect(buyer).buy.staticCall(0,1,b.root,{value:price}));
 await(await c.connect(buyer).buy(0,1,b.root,{value:price+price/50n})).wait();
 assert.equal(await c.owner(0),b.root);assert.equal(await c.credit(await s.getAddress()),price-price/50n);assert.equal(await c.credit(await c.treasury()),2n*(price/50n));
 await(await c.withdraw()).wait();assert.equal(await c.credit(await s.getAddress()),0n);
 const start=Number(await c.start());await sim.request({method:'evm_setTime',params:[(start+64799)*1000]});await p.send('evm_mine',[]);await assert.rejects(c.open.staticCall(72));
 await sim.request({method:'evm_setTime',params:[(start+64800)*1000]});await p.send('evm_mine',[]);await(await c.open(72)).wait();
 console.log('PASS: GPU batch, replay rejection, Lamport-authorized ETH sale, withdrawal and 18h boundary');
}finally{await sim.disconnect()}

