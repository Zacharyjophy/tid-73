"""Publish a block-consistent, read-only TID-73 mainnet snapshot."""
import json, os, time, urllib.request
from decimal import Decimal
from pathlib import Path

TOKEN = '0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f'
FIRST = 26584211
RPC = os.environ.get('TID_RPC_URL', 'https://ethereum-rpc.publicnode.com')
SITE = Path(os.environ.get('TID_SITE_ROOT', '/srv/tid73'))
CACHE = Path(os.environ.get('TID_DATA_DIR', '/var/lib/tid73')) / 'checkpoint.json'
FOUND = '0x245dcae9766b6891cd487c4d9223fdea197d6716468ab1fb7232ac3fdacfc6d9'
TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
POSTED = '0x070f436caf4f0c83a828600e59d74e1d4ce832a4f9c64ca7d3ac9a1588867aec'
CLOSED = '0xc3b744b0ebdbd13b13fb44c794a77b6d5dd52e121e2640b35db2b7265ddcdcba'
ZERO = '0x' + '0'*40

def rpc(method, params):
    data=json.dumps(dict(jsonrpc='2.0',id=1,method=method,params=params)).encode()
    req=urllib.request.Request(RPC,data,{'Content-Type':'application/json','User-Agent':'TID73-Indexer/1'})
    with urllib.request.urlopen(req,timeout=25) as res: result=json.load(res)
    if 'error' in result: raise RuntimeError(result['error'])
    return result['result']

def save(path,data):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,separators=(',',':')))
    tmp.replace(path)

def update():
    if rpc('eth_chainId',[])!='0x1': raise ValueError('Wrong network')
    latest=int(rpc('eth_blockNumber',[]),16)-3
    db=json.loads(CACHE.read_text()) if CACHE.exists() else None
    if db and 'miners' not in db: db=None
    if db and db['block']>latest: return
    if db and rpc('eth_getBlockByNumber',[hex(db['block']),False])['hash']!=db['hash']: db=None
    if db is None: db=dict(block=FIRST-1,claims=0,balances={},miners={},recent=[],sales={})
    if db['block']==latest and (SITE/'state.json').exists():return
    end=rpc('eth_getBlockByNumber',[hex(latest),False])
    for n in range(db['block']+1,latest+1,500):
        logs=rpc('eth_getLogs',[dict(address=TOKEN,fromBlock=hex(n),toBlock=hex(min(n+499,latest)),topics=[[FOUND,TRANSFER,POSTED,CLOSED]])])
        for log in sorted(logs,key=lambda x:(int(x['blockNumber'],16),int(x['logIndex'],16))):
            topics=log['topics'];kind=topics[0];data=log['data'][2:]
            if kind==FOUND:
                db['claims']+=1
                sender=rpc('eth_getTransactionByHash',[log['transactionHash']])['from'].lower()
                db['miners'][sender]=db['miners'].get(sender,0)+1
                db['recent']=([dict(slot=int(topics[1],16),tx=log['transactionHash'],block=int(log['blockNumber'],16))]+db['recent'])[:5]
            elif kind==TRANSFER:
                amount=int(data,16)
                for topic,delta in [(topics[1],-amount),(topics[2],amount)]:
                    a='0x'+topic[-40:]
                    if a!=ZERO: db['balances'][a]=db['balances'].get(a,0)+delta
            elif kind==POSTED:
                key=str(int(topics[1],16))
                db['sales'][key]=dict(id=key,seller='0x'+topics[2][-40:],amount=str(int(data[:64],16)),price=format(Decimal(int(data[64:128],16)).scaleb(-18),'f'))
            elif kind==CLOSED: db['sales'].pop(str(int(topics[1],16)),None)
    def read(selector):return int(rpc('eth_call',[dict(to=TOKEN,data=selector),hex(latest)]),16)
    start=read('0xbe9a6555'); minted=read('0x18160ddd'); stamp=int(end['timestamp'],16)
    if sum(db['balances'].values())!=minted or any(v<0 for v in db['balances'].values()):raise ValueError('Balance reconciliation failed')
    if rpc('eth_getBlockByNumber',[hex(latest),False])['hash']!=end['hash']:raise ValueError('Chain changed during sync')
    holders=sorted(([a,str(v)] for a,v in db['balances'].items() if v>0),key=lambda row:(-int(row[1]),row[0]))
    state=dict(token=TOKEN,block=latest,start=start,timestamp=stamp,unlocked=min(9344,(1+(stamp-start)//900)*128),claims=db['claims'],minted=str(minted),holders=holders,claimSenders=sorted(db['miners'].items(),key=lambda row:(-row[1],row[0])),recent=db['recent'],sales=list(db['sales'].values()))
    save(SITE/'state.json',state)
    db.update(block=latest,hash=end['hash']);save(CACHE,db)

if __name__=='__main__':
    while True:
        try:update()
        except Exception as err: print(str(err),flush=True)
        time.sleep(12)
