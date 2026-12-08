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

Keep the terminal open. One run selects one unlocked slot, opens its tide if needed, searches four work stages and submits the claim. GPU computation is off-chain. Opening a tide and claiming cost mainnet ETH. Before mining, the CLI checks a budget of 150,000 gas for a claim plus any required tide-opening transaction at the current maximum fee. Actual charges depend on gas used. Completed proofs are saved before submission. If funding or RPC submission fails, top up and rerun the printed command for the same slot and wallet. The slot must still be available. A confirmed claim gives a lot; the separate redemption transaction mints the tokens and also costs gas. Another miner can win the slot first. Record the slot number. Run again to mine another slot, or use `npm run mainnet -- mine SLOT` to select a slot yourself.

To redeem a confirmed lot for 1,000 TIDE, run `npm run mainnet -- redeem SLOT` with its slot number. Redemption uses gas. This CLI derives lot keys from the mining wallet and redeems to that same account. Its original encrypted keystore and password are sufficient to recover these lot keys.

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

