import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import ganache from 'ganache';
import * as E from 'ethers';
import {artifact} from './protocol.mjs';

const count = 1000;
const sim = ganache.provider({chain:{chainId:31337},wallet:{totalAccounts:count},logging:{quiet:true}});
const provider = new E.BrowserProvider(sim);
const rpc = (method,params=[]) => sim.request({method,params});
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'leaf-race-'));
try {
  const addresses = await rpc('eth_accounts');
  const signer = await provider.getSigner();
  const contract = await new E.ContractFactory(artifact.abi,artifact.evm.bytecode.object,signer).deploy('TEST',1000,2,1,E.ZeroAddress,0,addresses[0],addresses[0]);
  await contract.waitForDeployment();
  await (await contract.open(0)).wait();
  const anchor = await contract.anchor(0);
  const roots = addresses.map(()=>E.hexlify(crypto.randomBytes(32)));
  const jobs = roots.map(root=>[0,E.sha256(E.solidityPacked(['string','uint256','address','bytes32','uint32','bytes32'],['SYNDREL/2',31337,contract.target,anchor,0,root])).slice(2),2]);
  assert.equal('0x'+jobs[0][1],await contract.challenge(0,roots[0]));
  const file=path.join(dir,'jobs.json');
  fs.writeFileSync(file,JSON.stringify(jobs));
  const proofs=JSON.parse(execFileSync(process.env.SYNDREL_PYTHON||'python',['miner.py','mine','--batch','1024','--jobs',file],{encoding:'utf8',maxBuffer:4e6}));
  assert.equal(proofs.length,count);
  // Independently validate all four rounds of every contestant before the race.
  proofs.forEach((r,i)=>{
    let c=Buffer.from(jobs[i][1],'hex');
    for(const nonce of r.nonces){
      const m=Buffer.alloc(54);c.copy(m,0,0,8);m.writeBigUInt64BE(BigInt(nonce),8);m.writeUInt32BE(16384,16);m.writeUInt16BE(0x8282,20);c.copy(m,22);
      c=crypto.createHash('sha256').update(m).digest();assert(c[0]<128);
    }
    assert.equal(c.toString('hex'),r.leaf);
  });
  await rpc('miner_stop');
  const pending=await Promise.all(addresses.map((from,i)=>rpc('eth_sendTransaction',[{from,to:contract.target,gas:'0x30d40',data:contract.interface.encodeFunctionData('claim',[0,roots[i],proofs[i].nonces,'0x'])}])));
  let receipts;
  for(let i=0;i<32;i++){
    await rpc('evm_mine');receipts=await Promise.all(pending.map(h=>rpc('eth_getTransactionReceipt',[h])));
    if(receipts.every(Boolean))break;
  }
  assert(receipts.every(Boolean));
  const winner=receipts.findIndex(r=>r.status==='0x1');
  assert.equal(receipts.filter(r=>r.status==='0x1').length,1);
  assert.equal(await contract.owner(0),roots[winner]);
  console.log('PASS: 1000 distinct EVM accounts, 1000 valid GPU proofs, one slot, 1 credited and 999 reverted.');
}finally{await sim.disconnect();fs.rmSync(path.join(dir,'jobs.json'),{force:true});fs.rmdirSync(dir)}
