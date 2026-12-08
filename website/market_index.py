"""Index registered ERC-20 asset markets into one shared public snapshot."""
import json
import os
import time
from pathlib import Path
from functools import lru_cache
from indexer import CLOSED, FOUND, FIRST, POSTED, SITE, ZERO, rpc, save

REGISTRY = '0x2aba65ce5616d979e336c2b910617c4c74692db9'
TIDE = '0xa5e5d8239144c7dff50a5e75c414b9ac79c44b8f'
ISSUED = '0xdb5223e0ef73693915cdacfaee2c7f4d083e9fdf265bf378e800d75a4248498c'
CHECKPOINT = Path(os.environ.get('TID_DATA_DIR', '/var/lib/tid73')) / 'market-fill-history-v1.json'


PAID_REGISTRY = '0xcd1c084239e177cc1c821bda5468a74e2d7ee7fd'

STANDARD_REGISTRIES = ('0xdd46b5667547c275fd509da89c0a27125bd58f32', '0x1a48ffcc86680f535b8062b01bae149b94444fd2')


def logs(addresses, topics, start, end):
    return rpc('eth_getLogs', [dict(address=addresses, topics=[topics], fromBlock=hex(start), toBlock=hex(end))])


REDEEMED = '0xa779c6b617217cffe58184e2af6c96f51d1858f3de69cb4cd39d71f243ca43c9'


def mint_price_wei(address, block):
    return str(int(rpc('eth_call', [dict(to=address, data='0x6817c76c'), hex(block)]), 16))


def new_asset(address, symbol, reward, block):
    start = int(rpc('eth_call', [dict(to=address, data='0xbe9a6555'), hex(block)]), 16)
    return dict(symbol=symbol, orders={}, volumeWei='0', filled=0, recent=[],
                start=start, mintPriceWei=mint_price_wei(address, block), unitsPerLot=str(reward), claims=0, redeemedLots=0)


@lru_cache(maxsize=512)
def block_time(block_hash):
    return int(rpc('eth_getBlockByHash', [block_hash, False])['timestamp'], 16)


def apply_order(asset, event):
    topics = event['topics']
    order = str(int(topics[1], 16))
    party = '0x' + topics[2][-40:]
    if topics[0] == POSTED:
        data = event['data'][2:]
        asset['orders'][order] = dict(id=order, seller=party, amount=str(int(data[:64], 16)), wei=str(int(data[64:128], 16)))
        return
    listing = asset['orders'].pop(order)
    if party != ZERO:
        asset['volumeWei'] = str(int(asset['volumeWei']) + int(listing['wei']))
        asset['filled'] += 1
        asset['recent'] = [dict(**listing, buyer=party, tx=event['transactionHash'],
                                timestamp=block_time(event['blockHash']))] + asset['recent']


def update():
    if rpc('eth_chainId', []) != '0x1':
        raise ValueError('Wrong chain')
    end = int(rpc('eth_blockNumber', []), 16) - 3
    state = json.loads(CHECKPOINT.read_text()) if CHECKPOINT.exists() else None
    if state and state['block'] > end:
        return
    if state and rpc('eth_getBlockByNumber', [hex(state['block']), False])['hash'] != state['hash']:
        state = None
    if state is None:
        state = dict(block=FIRST - 1, assets={TIDE: new_asset(TIDE, 'TIDE', 1000, end)})
    output = SITE / 'market.json'
    book = state['assets']
    missing_prices = [address for address, asset in book.items() if 'mintPriceWei' not in asset]
    for address in missing_prices:
        book[address]['mintPriceWei'] = mint_price_wei(address, end)
    if state['block'] == end and missing_prices:
        save(CHECKPOINT, state)
    if state['block'] == end and output.exists() and not missing_prices:
        return
    for start in range(state['block'] + 1, end + 1, 500):
        last = min(start + 499, end)
        block = rpc('eth_getBlockByNumber', [hex(last), False])
        for event in logs([REGISTRY, '0x6f27c16cfa98c44dc825335a60bf7b0d18977a5e', PAID_REGISTRY, *STANDARD_REGISTRIES], [ISSUED], start, last):
            raw = bytes.fromhex(event['data'][2:])
            offset = int.from_bytes(raw[:32], 'big')
            length = int.from_bytes(raw[offset:offset+32], 'big')
            symbol = raw[offset+32:offset+32+length].decode('ascii')
            address = '0x' + event['topics'][1][-40:]
            book[address] = new_asset(address, symbol, int.from_bytes(raw[32:64], 'big'), last)
            if event['address'].lower() in STANDARD_REGISTRIES:
                book[address].update(standardMining=True, interval=900, standardRegistry=event['address'].lower())
            if event['address'].lower() == PAID_REGISTRY:
                book[address].update(paidMining=True, interval=int(rpc('eth_call', [dict(to=address, data='0x343054cd'), hex(last)]), 16))
        addresses = list(book)
        for i in range(0, len(addresses), 32):
            events = logs(addresses[i:i+32], [POSTED, CLOSED, FOUND, REDEEMED], start, last)
            for event in sorted(events, key=lambda e: (int(e['blockNumber'], 16), int(e['logIndex'], 16))):
                asset = book[event['address'].lower()]
                kind = event['topics'][0]
                if kind == FOUND:
                    asset['claims'] += 1
                elif kind == REDEEMED:
                    asset['redeemedLots'] += 1
                else:
                    apply_order(asset, event)
        if rpc('eth_getBlockByNumber', [hex(last), False])['hash'] != block['hash']:
            raise ValueError('Chain changed during sync')
        state.update(block=last, hash=block['hash'], timestamp=int(block['timestamp'], 16))
        save(CHECKPOINT, state)
    public_assets = {a: item for a, item in book.items() if a != '0xcf711863ef197900c38f0acd12404d45f40d21bf'}
    save(output, dict(state, assets=public_assets))


if __name__ == '__main__':
    delay = 4
    while True:
        try:
            update()
            delay = 12
        except Exception as error:
            print(error, flush=True)
            delay = min(60, delay * 2)
        time.sleep(delay)
