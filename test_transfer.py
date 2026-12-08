"""Run from the repository with the GPU-enabled Python environment."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
import urllib.request
from pathlib import Path

from_hex = bytes.fromhex
def sha(data): return hashlib.sha256(data).digest()
def word(n): return int(n).to_bytes(32, "big")
def address_word(s): return from_hex(s[2:]).rjust(32,b"\0")

class AssetFlow(unittest.TestCase):
    def test_transfer_and_orders(self):
        node=subprocess.Popen(["node","test-node.mjs"],stdout=subprocess.PIPE,text=True)
        self.addCleanup(node.stdout.close)
        self.addCleanup(node.wait)
        self.addCleanup(node.terminate)
        config=json.loads(node.stdout.readline())
        def rpc(method,params):
            req=urllib.request.Request(config["url"],json.dumps(dict(jsonrpc="2.0",id=1,method=method,params=params)).encode(),{"Content-Type":"application/json"})
            ret=json.load(urllib.request.urlopen(req))
            if "error" in ret: raise RuntimeError(ret["error"])
            return ret["result"]
        alice,bob,fund,*_=rpc("eth_accounts",[])
        def call(sig,args=b"",sender=alice,write=False,value=0):
            selector=rpc("web3_sha3",["0x"+sig.encode().hex()])[:10]
            tx=dict(to=config["address"],data=selector+args.hex(),value=hex(value))
            tx["from"]=sender
            if not write:return int(rpc("eth_call",[tx,"latest"]),16)
            tx["gas"]=hex(14000000)
            receipt=rpc("eth_getTransactionReceipt",[rpc("eth_sendTransaction",[tx])])
            return int(receipt["status"],16)
        def bal(a):return call("balanceOf(address)",address_word(a))
        secret=os.urandom(16384)
        public=[sha(secret[i:i+32]) for i in range(0,len(secret),32)]
        root=sha(b"".join(public))
        c=call("challenge(uint32,bytes32)",word(0)+root)
        with tempfile.TemporaryDirectory() as d:
            job=Path(d)/"jobs.json";job.write_text(json.dumps([[0,word(c).hex(),1024]]))
            proof=json.loads(subprocess.check_output([sys.executable,"miner.py","mine","--jobs",str(job),"--batch","8192"]))[0]
        args=word(0)+root+b"".join(word(n) for n in proof["nonces"])+word(224)+word(0)
        self.assertEqual(call("claim(uint32,bytes32,uint64[4],bytes)",args,write=True),1)
        head=word(0)+address_word(alice)
        message=call("redeemMessage(uint32,address)",head)
        openings=[]
        for i in range(256):
            bit=(message>>(255-i))&1;j=2*i+bit
            openings.extend([secret[j*32:j*32+32],public[2*i+1-bit]])
        self.assertEqual(call("redeem(uint32,address,bytes)",head+word(96)+word(16384)+b"".join(openings),write=True),1)
        self.assertEqual(bal(alice),1000)
        self.assertEqual(call("transfer(address,uint256)",address_word(bob)+word(200),write=True),1)
        self.assertEqual((bal(alice),bal(bob)),(800,200))
        self.assertEqual(call("transfer(address,uint256)",address_word(bob)+word(801),write=True),0)
        price=15000000000000049
        buyer_total=price+price//50
        def post():self.assertEqual(call("post(uint128,uint128)",word(300)+word(price),write=True),1)
        post();self.assertEqual(bal(alice),500)
        self.assertEqual(call("cancelSale(uint256)",word(1),bob,True),0)
        self.assertEqual(call("cancelSale(uint256)",word(1),alice,True),1)
        self.assertEqual(bal(alice),800);post()
        self.assertEqual(call("fill(uint256)",word(2),bob,True,price),0)
        self.assertEqual(call("fill(uint256)",word(2),bob,True,buyer_total),1)
        self.assertEqual(call("fill(uint256)",word(2),bob,True,price),0)
        self.assertEqual((bal(alice),bal(bob)),(500,500))
        self.assertEqual(call("credit(address)",address_word(alice)),price-price//50)
        self.assertEqual(call("credit(address)",address_word(fund)),2*(price//50))
        self.assertEqual(call("withdraw()",write=True),1)
        self.assertEqual(call("credit(address)",address_word(alice)),0)

        for count in (50,100):
            start=call("saleCount()")+1
            self.assertEqual(call("postGroups(uint128,uint128,uint8)",word(2)+word(price)+word(count),write=True),1)
            ids=list(range(start,start+count))
            def sweep(items,value):
                payload=word(32)+word(len(items))+b"".join(word(i) for i in items)
                return call("sweep(uint256[])",payload,bob,True,value)
            before=bal(bob)
            self.assertEqual(sweep(ids,buyer_total*count-1),0)
            self.assertEqual(sweep(ids[:-1]+ids[:1],buyer_total*count),0)
            self.assertEqual(bal(bob),before)
            self.assertEqual(sweep(ids,buyer_total*count),1)
            self.assertEqual(bal(bob),before+2*count)
            self.assertEqual(call("credit(address)",address_word(alice)),(price-price//50)*count)
            self.assertEqual(call("credit(address)",address_word(fund)),2*(price//50)*(1+sum(k for k in (50,100) if k<=count)))
            self.assertEqual(call("withdraw()",write=True),1)
        self.assertEqual(call("postGroups(uint128,uint128,uint8)",word(1)+word(1)+word(101),write=True),0)

if __name__=="__main__":unittest.main()


