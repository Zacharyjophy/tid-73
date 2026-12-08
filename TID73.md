# TID-73 protocol specification

TID-73 is an issuance protocol on Ethereum. TIDE is the first asset in each registry. A series has 73 tides of 128 slots. The next tide opens every 900 seconds; the last opens at 64,800 seconds. A TIDE claim yields a one-time-key-controlled right to 1,000 tokens. Maximum supply is 9,344,000 whole tokens. ERC-20 totalSupply grows only on redemption. The contract prevents reuse of a redeemed slot.

## Work
The first challenge binds the chain ID, deployed asset, tide anchor, slot, ownership commitment and submitting account. Call challenge from the account that will send the claim. Devices working for that account may share a challenge. Each of four ordered nonces must produce an eligible LMS-format leaf hash. Each next challenge is the preceding digest. Expected work grows linearly with slot index; the local profile lowers difficulty for testing. The GPU searches locally and the contract recomputes the proof. Eligibility depends on the four work checks, the submitting account and the slot state. Any device can compute work for that account. The protocol collects no hardware reports.

### Proposed production difficulty

For slot s (0 through 9343), the target work per stage is 2^36 + s × 2^28. Four sequential stages are required per claim. Each stage accepts a 64-bit hash prefix strictly below floor(2^64 / targetWork). At the measured 3.777 GH/s, expected times for a single unopposed device are about 73 seconds at slot 0, 109 seconds at slot 128 and 45.5 minutes at slot 9343. Actual discovery times vary. Slots still unlock in groups of 128 at 15-minute intervals, with the last group opening after 18 hours. The existing deployed registry and its assets keep their original parameters.

## Ownership and trading
Lamport one-time signatures authorize lot listings, cancellations and redemption. Listing or cancellation rotates the key. Never sign two messages with one key; preserve the local signing journal. An open lot offer binds the payout address, price and expiry. Purchase checks the sequence and exact price, updates ownership and credits the seller. Once redeemed, tokens use ERC-20 transfers and ordinary wallet security. Escrowed group sales and sweeps settle atomically. Local development keys are stored on disk and are unsuitable for real assets.

## Registry and fees
Anyone can register an unused three-to-eight-letter uppercase ticker. The issuer sets units per lot and an optional mint price. For paid mints, the treasury receives floor(priceWei/20); the issuer receives the remainder. Network gas is separate. TIDE has zero mint price. A local deployment has no shared mainnet season.

Reference: https://www.rfc-editor.org/rfc/rfc8554.html
Both lot purchases and redeemed-token sales charge each party 2% of the posted ETH price. Let f = floor(priceWei / 50). The buyer sends priceWei + f, the seller receives priceWei - f, and the treasury receives 2 × f. Sweeps apply this rule per order. The registry sets the treasury at deployment.
