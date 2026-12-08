# TID-73 protocol specification

TID-73 is an issuance protocol on Ethereum. TIDE is the first asset in each registry. A series has 73 tides of 128 slots. The next tide opens every 900 seconds; the last opens at 64,800 seconds. A TIDE claim yields a one-time-key-controlled right to 1,000 tokens. Maximum supply is 9,344,000 whole tokens. ERC-20 totalSupply grows only on redemption. The contract prevents reuse of a redeemed slot.

## Work
The first challenge binds the chain ID, deployed asset, tide anchor, slot, ownership commitment and submitting account. Call challenge from the account that will send the claim. Devices working for that account may share a challenge. Each of four ordered nonces must produce an eligible LMS-format leaf hash. Each next challenge is the preceding digest. Expected work grows linearly with slot index; the local profile lowers difficulty for testing. The GPU searches locally and the contract recomputes the proof. Result validation alone cannot establish physical hardware provenance. A production device attestation verifier is still required.

## Ownership and trading
Lamport one-time signatures authorize lot listings, cancellations and redemption. Listing or cancellation rotates the key. Never sign two messages with one key; preserve the local signing journal. An open lot offer binds the payout address, price and expiry. Purchase checks the sequence and exact price, updates ownership and credits the seller. Once redeemed, tokens use ERC-20 transfers and ordinary wallet security. Escrowed group sales and sweeps settle atomically. Local development keys are stored on disk and are unsuitable for real assets.

## Registry and fees
Anyone can register an unused three-to-eight-letter uppercase ticker. The issuer sets units per lot and an optional mint price. For paid mints, the treasury receives floor(priceWei/20); the issuer receives the remainder. Network gas is separate. TIDE has zero mint price. A local deployment has no shared mainnet season.

Reference: https://www.rfc-editor.org/rfc/rfc8554.html
Both lot purchases and redeemed-token sales charge each party 2% of the posted ETH price. Let f = floor(priceWei / 50). The buyer sends priceWei + f, the seller receives priceWei - f, and the treasury receives 2 × f. Sweeps apply this rule per order. The registry sets the treasury at deployment.

## Automata TDX receipt adapter (pre-release)

[AutomataTdxGate.sol](AutomataTdxGate.sol) targets the deployed verifyAndAttestOnChain(bytes) ABI and its packed legacy output at [Automata revision 5962363](https://github.com/automata-network/automata-dcap-attestation/tree/5962363a6cce70fa6da70bb412e0a9ababe97d95). This component authenticates TDX receipts. GPU execution depends on a measured guest that owns the report interface, verifies its confidential GPU connection and runs the approved kernel itself.

1. Deploy the adapter with the verified Automata endpoint and the Keccak-256 digest of the approved TD10 body prefix (all 520 bytes before REPORTDATA). Obtain the digest from a reproducibly measured, reviewed configuration. Pass the adapter as the registry gate.
2. The measured miner must derive the final work leaf itself. It calls receiptFor(asset, leaf, expiry) or reproduces the digest locally, and places that digest followed by 32 zero bytes in REPORTDATA. It must never accept externally supplied results or arbitrary report data for signing.
3. Register the raw V4 TDX quote using register(asset, leaf, expiry, quote), supplying any Automata verification fee separately from the mint. The gate requires TCB OK, a matching configuration and a deadline within 15 minutes. Registration can be relayed.
4. Submit the claim before expiry with evidence equal to abi.encode(uint64(expiry)). The asset checks the same final work leaf and the gate scopes the registered receipt to that asset. The local OpenCL miner alone cannot issue a TDX receipt.

Integration status: adapter policy exercised with synthetic outputs. A production measured miner, a validated GPU execution path, an approved hardware measurement and an end-to-end job quote remain pending. No production configuration digest or Ethereum mainnet address is published.

The Ethereum mainnet integration uses [AutomataDcapAttestationFee](https://etherscan.io/address/0x0387aB2eDAB2A138a43437e36AF63689Bb7030f4#code). At block 26584085, read-only calls with the upstream ata-tdx-v4 and ata-tdx-v4-extracted fixtures returned success and a 595-byte TD10 output with TCB status OK. The upstream rust-crates/samples/quotev4.hex fixture returned success with status 4 and advisory data; the adapter rejects that policy result. These public fixtures exercise the verifier interface only. Their measurements must not be used to initialize the TID-73 gate.
