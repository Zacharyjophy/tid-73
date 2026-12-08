"""Index registered ERC-20 asset markets into one shared public snapshot."""
import json
import os
import time
from pathlib import Path
from indexer import CLOSED, FIRST, POSTED, SITE, ZERO, rpc, save

REGISTRY = '0x2aba65ce5616d979e336c2b910617c4c74692db9'
TIDE = '0xa5e5d8239144c7dff50a5e75c414b9ac79c44b8f'
ISSUED = '0xdb5223e0ef73693915cdacfaee2c7f4d083e9fdf265bf378e800d75a4248498c'
CHECKPOINT = Path(os.environ.get('TID_DATA_DIR', '/var/lib/tid73')) / 'market-paid-registry-checkpoint.json'


def logs(addresses, topics, start, end):
    return rpc('eth_getLogs', [dict(address=addresses, topics=[topics], fromBlock=hex(start), toBlock=hex(end))])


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
        asset['recent'] = [dict(**listing, buyer=party, tx=event['transactionHash'])] + asset['recent'][:9]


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
        state = dict(block=FIRST - 1, assets={TIDE: dict(symbol='TIDE', orders={}, volumeWei='0', filled=0, recent=[])})
    output = SITE / 'market.json'
    if state['block'] == end and output.exists():
        return
    book = state['assets']
    for start in range(state['block'] + 1, end + 1, 500):
        last = min(start + 499, end)
        block = rpc('eth_getBlockByNumber', [hex(last), False])
        for event in logs(REGISTRY, [ISSUED], start, last):
            raw = bytes.fromhex(event['data'][2:])
            offset = int.from_bytes(raw[:32], 'big')
            length = int.from_bytes(raw[offset:offset+32], 'big')
            symbol = raw[offset+32:offset+32+length].decode('ascii')
            address = '0x' + event['topics'][1][-40:]
            book[address] = dict(symbol=symbol, orders={}, volumeWei='0', filled=0, recent=[])
        addresses = list(book)
        for i in range(0, len(addresses), 32):
            events = logs(addresses[i:i+32], [POSTED, CLOSED], start, last)
            for event in sorted(events, key=lambda e: (int(e['blockNumber'], 16), int(e['logIndex'], 16))):
                apply_order(book[event['address'].lower()], event)
        if rpc('eth_getBlockByNumber', [hex(last), False])['hash'] != block['hash']:
            raise ValueError('Chain changed during sync')
        state.update(block=last, hash=block['hash'], timestamp=int(block['timestamp'], 16))
        save(CHECKPOINT, state)
    save(output, state)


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
