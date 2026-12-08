# TID-73 operator guide

Start the local service with npm start after installing the Node and Python dependencies. Open http://127.0.0.1:18732. Home is the mining console. Choose up to four unlocked slots and select Start local GPU miner. Confirming launches the native OpenCL worker on this computer. The local CLI pays test gas. Keep the service running while you browse the market. The browser never receives a private key.

## Sell a newly mined lot
Once a successful claim is indexed, Market → Mined lots shows the slot if its key is present on this machine. Enter a total ETH price and select List lot. Listing uses the local one-time key and rotates it. The payout address is the local CLI seller account. Other participants can buy the full redemption right; the local demonstration uses a second CLI account for purchases and stores its new key on the same machine. Listings expire after one day. Cancel a live listing in Mined lots. Run node client.mjs withdraw to withdraw proceeds credited to the local CLI seller. A connected browser wallet can withdraw only its own credit. Listing is optional.

## Transfer or sell redeemed tokens
Use node client.mjs redeem SLOT ADDRESS to redeem a whole lot to an Ethereum wallet. Connect that wallet to local chain 31337, RPC http://127.0.0.1:18546. Transfer an integer number of TIDE or post up to 100 groups. Each price is the total ETH per group. The contract escrows the tokens. A buyer can sweep up to 100 groups by ascending price per token. A stale selected order reverts the entire sweep. Buyers pay network gas, including for reverted transactions.

## Terminal commands
    node client.mjs mine 0,1
    node client.mjs sell SLOT ETH
    node client.mjs cancel SLOT
    node client.mjs buy SLOT ETH
    node client.mjs redeem SLOT ADDRESS
    node client.mjs transfer ADDRESS AMOUNT
    node client.mjs post AMOUNT ETH
    node client.mjs unlist ORDER
    node client.mjs fill ORDER ETH
    node client.mjs withdraw

Run python test_transfer.py in the GPU-enabled Python environment to test transfers, grouped sales, cancellations, sweeps and ETH withdrawals on an isolated EVM.
Home detects local OpenCL GPUs. With automatic selection enabled, starting the miner keeps it running across batches until Stop is pressed. Closing the tab does not stop the local service. Reopen Home to stop it. Use manual selection for a single batch.
The buyer pays a 2% fee on top of the listed price and pays network gas separately. At a price of 0.015 ETH, the buyer sends 0.0153 ETH, the seller can withdraw 0.0147 ETH and the treasury can withdraw 0.0006 ETH. A sweep uses the same calculation for each filled order.
