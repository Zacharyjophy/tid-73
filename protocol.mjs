import fs from 'node:fs';import solc from 'solc';import crypto from 'node:crypto';import * as E from 'ethers';
const hash=b=>crypto.createHash('sha256').update(b).digest();
function key(){const sk=crypto.randomBytes(16384),pub=Array.from({length:512},(_,i)=>hash(sk.subarray(32*i,32*i+32)));return {sk,pub,root:E.hexlify(hash(Buffer.concat(pub)))}}
function sign(k,msg){let parts=[];for(let i=0;i<256;i++){const bit=Number(BigInt(msg)>>BigInt(255-i)&1n),j=2*i+bit;parts.push(k.sk.subarray(j*32,j*32+32),k.pub[2*i+1-bit])}return Buffer.concat(parts)}
const input={language:'Solidity',sources:{'AutomataTdxGate.sol':{content:fs.readFileSync('AutomataTdxGate.sol','utf8')},'Syndrel.sol':{content:fs.readFileSync('Syndrel.sol','utf8')},'TID73.sol':{content:fs.readFileSync('TID73.sol','utf8')}},settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
const build=JSON.parse(solc.compile(JSON.stringify(input)));for(const e of build.errors||[])if(e.severity==='error')throw Error(e.formattedMessage);
export const tdxGate=build.contracts['AutomataTdxGate.sol'].AutomataTdxGate;export const artifact=build.contracts['TID73.sol'].TIDAsset;export const factory=build.contracts['TID73.sol'].TID73;export {key,sign};
