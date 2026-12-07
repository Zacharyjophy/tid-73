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
const input={language:'Solidity',sources:{'S.sol':{content:fs.readFileSync('Syndrel.sol','utf8')}},settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
const build=JSON.parse(solc.compile(JSON.stringify(input)));for(const e of build.errors||[])if(e.severity==='error')throw Error(e.formattedMessage);
const sim=ganache.provider({chain:{chainId:31337},logging:{quiet:true}}),p=new E.BrowserProvider(sim);
try{
 const s=await p.getSigner(),buyer=await p.getSigner(1),a=build.contracts['S.sol'].Syndrel;
 const c=await new E.ContractFactory(a.abi,a.evm.bytecode.object,s).deploy(65536,256,E.ZeroAddress);await c.waitForDeployment();
 await(await c.open(0)).wait();await assert.rejects(c.open.staticCall(72));
 fs.mkdirSync('.lab',{recursive:true});const keys=[key(),key(),key(),key()],k=keys[0],next=key(),b=key();
 const jobs=await Promise.all(keys.map(async (v,slot)=>[slot,(await c.challenge(slot,v.root)).slice(2),Number(await c.work(slot))]));
 fs.writeFileSync('.lab/jobs.json',JSON.stringify(jobs));
 const proofs=JSON.parse(execFileSync(process.env.SYNDREL_PYTHON||'python',['miner.py','mine','--jobs','.lab/jobs.json'],{encoding:'utf8'}));
 for(const r of proofs)await(await c.claim(r.slot,keys[r.slot].root,r.nonce,'0x')).wait();
 await assert.rejects(c.claim.staticCall(0,k.root,proofs[0].nonce,'0x'));
 const price=123456n,order=[await s.getAddress(),price,4000000000];
 const sig=sign(k,await c.orderMessage(0,next.root,order));
 await(await c.order(0,next.root,order,sig)).wait();await assert.rejects(c.order.staticCall(0,next.root,order,sig));
 await assert.rejects(c.connect(buyer).buy.staticCall(0,1,b.root,{value:price-1n}));
 await(await c.connect(buyer).buy(0,1,b.root,{value:price})).wait();
 assert.equal(await c.owner(0),b.root);assert.equal(await c.credit(await s.getAddress()),price);
 await(await c.withdraw()).wait();assert.equal(await c.credit(await s.getAddress()),0n);
 const start=Number(await c.start());await sim.request({method:'evm_setTime',params:[(start+64799)*1000]});await p.send('evm_mine',[]);await assert.rejects(c.open.staticCall(72));
 await sim.request({method:'evm_setTime',params:[(start+64800)*1000]});await p.send('evm_mine',[]);await(await c.open(72)).wait();
 console.log('PASS: GPU batch, replay rejection, Lamport-authorized ETH sale, withdrawal and 18h boundary');
}finally{await sim.disconnect()}
