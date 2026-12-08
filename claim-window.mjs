// Found events on the original asset omit the sender. Resolve it from the transaction.
export async function checkClaimWindow(provider, asset, address, start) {
    const head = await provider.getBlock('latest');
    const windowStart = head.timestamp - (head.timestamp - Number(start)) % 900;
    // Ethereum mainnet has at most one block per 12-second slot.
    const earliest = Math.max(0, head.number - 75);
    const logs = await asset.queryFilter(asset.filters.Found(), earliest, head.number);
    const blocks = new Map();
    let count = 0;
    for (const log of logs) {
        if (!blocks.has(log.blockHash)) {
            blocks.set(log.blockHash, (await provider.getBlock(log.blockHash)).timestamp);
        }
        if (blocks.get(log.blockHash) < windowStart) continue;
        const tx = await provider.getTransaction(log.transactionHash);
        if (!tx) throw Error('Claim history unavailable. Retry before submitting work.');
        if (tx.from.toLowerCase() === address.toLowerCase() && ++count >= 2) {
            throw Error('Two claims confirmed in this window. Retry at ' +
                new Date((windowStart + 900) * 1000).toISOString());
        }
    }
}
