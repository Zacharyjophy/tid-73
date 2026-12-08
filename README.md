# TID-73 | Ethereum Tide Protocol

Mine TIDE with a local GPU and submit claims to Ethereum mainnet. A separate local test network includes the web demo.

The [official website](https://tid73.xyz) shows mainnet issuance, recent claims, TIDE balances and the market. The [holders directory](https://tid73.xyz/#holders) lists redeemed balances and claim senders separately.

## Ethereum mainnet

| Contract | Current official address |
| --- | --- |
| TID-73 registry | [0xf80cC5c414c690EAe6D78822bBBD6bda4f7990B2](https://etherscan.io/address/0xf80cC5c414c690EAe6D78822bBBD6bda4f7990B2) |
| TIDE asset and marketplace | [0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f](https://etherscan.io/address/0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f) |

The [deployment transaction](https://etherscan.io/tx/0x0b5d221a049d98a071b989701d36a9413839bdd433f159576f976c0fdf8190ec) created both contracts at block 26584211. Work per stage starts at 2^36 and increases by 2^28 per slot. The mainnet CLI below targets this deployment.

### Previous deployments

The earlier low-difficulty [registry](https://etherscan.io/address/0x333Adc7F0C8381CD53F4d91BFD1194796429f092) and [TIDE asset](https://etherscan.io/address/0x55717937133bae351d2b8FfD632c0b2C3eeEa548) remain on Ethereum. The current addresses above were deployed by 0x730A8862Af643A63948cD7b39c5d0E0A94DE687f.

The [original registry](https://etherscan.io/address/0xf8299a9F51F2BfC2BA18a171fdF1D52AF562275B) and [original TIDE](https://etherscan.io/address/0x9A18B5DfCA3053180a58DEe05Eb1aDd0Ced3D1AD) remain accessible. Balances, lot keys and listings are specific to each deployment. There is no automatic migration.

## Claim windows

The official TIDE client checks confirmed claims before GPU work and again before submission. It allows two per sender in each 15-minute window measured from asset launch. All slot numbers share the same quota. Redemption remains available after the quota is reached. Use one submitting process per wallet. The original TIDE contract does not enforce this client rule; simultaneous submissions, older clients and direct transactions can exceed it.

[LimitedLaunch.sol](LimitedLaunch.sol) is the registry for future capped launches, pending deployment. Before mining a new asset, call the registry's `activationQuote()` and send native ETH to `activate(asset)` from the mining wallet. The entry fee is one USD per wallet per asset at the Ethereum mainnet Chainlink ETH/USD price. The registry pays the existing treasury, refunds excess ETH in the same transaction, and rejects insufficient payment or a quote older than 65 minutes. Network gas and any issuer-set claim price are additional. A second activation for the same wallet and asset reverts. The miner reads `challenge(slot,root)` from the asset using the activated address. The activation seed is part of the work checked during claim. Multiple GPUs can share a wallet.

Every asset it issues enforces the two-claim window in the claim transaction itself, including when multiple transactions land in one block. Failed claims roll back the count. Quotas are per asset and submitting address; separate addresses have separate quotas. The final unlock does not stop the quota clock.

## Repository guide

| Component | Source |
| --- | --- |
| Registry, TIDE, redemption and token market | [TID73.sol](TID73.sol) |
| Proof of work, lot ownership and ETH settlement | [Syndrel.sol](Syndrel.sol) |
| GPU miner and kernel | [miner.py](miner.py), [leaf.cl](leaf.cl) |
| CLI and signing | [client.mjs](client.mjs), [protocol.mjs](protocol.mjs) |
| Local node and web interface | [lab.mjs](lab.mjs), [index.html](index.html), [desk.js](desk.js), [terminal.css](terminal.css) |

## Mainnet quick start

Install Git, Node.js 22 or later, Python 3.11 and a compatible OpenCL GPU driver. Clone the repository and enter it:

    git clone https://github.com/Zacharyjophy/tid-73.git
    cd tid-73
    python -m venv .venv

Activate the environment with `.\.venv\Scripts\Activate.ps1` on Windows PowerShell or `source .venv/bin/activate` on Linux. Install the dependencies and check the device and network:

    python -m pip install -r requirements.txt
    npm ci
    python miner.py check
    npm run mainnet -- status
    npm run mainnet -- wallet

Back up the encrypted wallet file and password. Fund the printed address with ETH on Ethereum mainnet for gas. To use an existing Ethereum V3 keystore, set TID_KEYSTORE to its path and skip wallet creation. TID_RPC_URL can point to your own Ethereum mainnet RPC.

    npm run mainnet -- mine

Keep the terminal open. One run mines four stages, submits the claim, waits for confirmation, then automatically redeems 1,000 TIDE to the same wallet. The CLI verifies the mint event before reporting completion. Both transactions cost Ethereum mainnet gas. An unopened tide also needs an opening transaction. Before mining the client budgets for 150,000 gas for the claim, 1,150,000 gas for redemption, and any opening cost at the current maximum fee. Actual fees vary.

Record the printed slot number. If a claim is confirmed but redemption is interrupted or the gas balance is low, fund the same wallet and run `npm run mainnet -- redeem SLOT`. Running `npm run mainnet -- mine SLOT` on your existing claim also resumes redemption. No repeat mining or website visit is needed. These commands use the lot key derived by this CLI from the original mining wallet. A new run without a slot selects another available slot. Earlier clients keep their original behavior until updated.

## Local demo quick start
Install Node 22+, Python 3.11, a vendor OpenCL driver and an OpenCL GPU. Create and activate a Python virtual environment in the repository.

    python -m venv .venv
    # Windows PowerShell: .\.venv\Scripts\Activate.ps1
    # Linux: source .venv/bin/activate
    python -m pip install -r requirements.txt
    npm ci
    python miner.py check
    python miner.py devices
    npm start

Open http://127.0.0.1:18732 and launch the local miner from Home. The Market tab supports direct lot sales from the moment a successful claim is indexed, as well as wallet transfers and grouped ERC-20 orders. See [Operator guide](TRANSFERS.md) and [Protocol specification](TID73.md).

## Verification
On first start the local service deploys the registry and TIDE. Mine a slot from Home, then open Market to list the lot or redeem it with the CLI. SYNDREL_PYTHON selects the Python interpreter for CLI mining. This test network binds to loopback. Keep the .lab directory private.

## GPU compatibility

The miner selects OpenCL GPUs by capability, without a model allowlist. On every device it compiles the mining kernel and compares GPU output against SHA-256 reference results before scheduling jobs. Run `python miner.py check` to see each detected GPU, driver, and result. A mixed machine can mine on the devices that pass. The GeForce RTX 4070 SUPER has been tested locally. Other GeForce, RTX workstation, and data-center models need the same test on their actual driver. CPU OpenCL devices are excluded.

GPU detection is local. Claims require four valid work nonces bound to the submitting Ethereum account. The contract accepts valid work regardless of hardware and requires no device certificate. Multiple devices can mine for one wallet.

