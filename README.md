# TID-73 | Ethereum Tide Protocol

Mine TIDE with a local GPU and submit claims to Ethereum mainnet. A separate local test network includes the web demo.

The [official website](https://tid73.xyz) shows mainnet issuance, recent claims, TIDE balances and the market. The [holders directory](https://tid73.xyz/#holders) lists redeemed balances and claim senders separately.

## Ethereum mainnet

| Contract | Current official address |
| --- | --- |
| Official issuance registry (0.01 ETH per launch) | [0x2aBa65ce5616d979E336C2b910617c4c74692db9](https://etherscan.io/address/0x2aBa65ce5616d979E336C2b910617c4c74692db9) |
| Numeric ticker issuance registry | [0x6f27c16cfa98C44Dc825335a60bf7B0d18977a5E](https://etherscan.io/address/0x6f27c16cfa98C44Dc825335a60bf7B0d18977a5E) |
| 73 asset | [0xCf711863Ef197900C38F0aCd12404D45f40d21Bf](https://etherscan.io/address/0xCf711863Ef197900C38F0aCd12404D45f40d21Bf) |
| Original TIDE registry | [0xf80cC5c414c690EAe6D78822bBBD6bda4f7990B2](https://etherscan.io/address/0xf80cC5c414c690EAe6D78822bBBD6bda4f7990B2) |
| TIDE asset and marketplace | [0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f](https://etherscan.io/address/0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f) |

The [deployment transaction](https://etherscan.io/tx/0x0b5d221a049d98a071b989701d36a9413839bdd433f159576f976c0fdf8190ec) created both contracts at block 26584211. Work per stage starts at 2^36 and increases by 2^28 per slot. The mainnet CLI below targets this deployment.

### Previous deployments

The earlier low-difficulty [registry](https://etherscan.io/address/0x333Adc7F0C8381CD53F4d91BFD1194796429f092) and [TIDE asset](https://etherscan.io/address/0x55717937133bae351d2b8FfD632c0b2C3eeEa548) remain on Ethereum. The current addresses above were deployed by 0x730A8862Af643A63948cD7b39c5d0E0A94DE687f.

The [original registry](https://etherscan.io/address/0xf8299a9F51F2BfC2BA18a171fdF1D52AF562275B) and [original TIDE](https://etherscan.io/address/0x9A18B5DfCA3053180a58DEe05Eb1aDd0Ced3D1AD) remain accessible. Balances, lot keys and listings are specific to each deployment. There is no automatic migration.

## Launch an asset

Open [Launchpad](https://tid73.xyz/#launchpad) and review the ticker, reward per lot and ETH claim price. Choose the current registry schedule to issue on Ethereum mainnet. The issuing wallet pays the displayed launch amount plus network gas. The selected registry enforces the launch payment and deploys the asset in the same transaction. Custom schedules are available for planning only. Once the confirmed issuance has been indexed, the asset appears in Market.

Numeric tickers use 2–8 digits. To mine 73, run `npm run mainnet -- mine --asset 73` after completing miner setup. Each lot redeems for 1,000 units.

The CLI uses TIDE by default. Use **Copy mining command** in the Launchpad directory for the selected ticker. For example, `npm run mainnet -- mine --asset TIDE` selects TIDE on Windows, macOS and Linux. The `TID_SYMBOL` environment variable is also supported. For a paid claim, set `TID_MAX_CLAIM_ETH` to the maximum ETH claim price you accept. Network gas is additional. Run `npm run mainnet -- status` to check the contract and price.

### Standard mining with issuer-funded liquidity

The [standard registry](https://etherscan.io/address/0xdd46B5667547c275Fd509Da89C0A27125BD58f32) accepts exactly 7.3 ETH at issuance. At issuance, 1.314 ETH (18%) adds permanent TIDE/WETH liquidity in the same transaction. The asset contract holds 5.84 ETH (80%) for its own WETH liquidity position. The remaining 0.146 ETH enters the standard registry's official reserve, shared across standard launches. Claims have zero mint price. The standard schedule opens 128 lots per 15 minutes. Use `npm run mainnet -- mine --standard-asset TICKER`.

The 9,344th successful claim adds the earmarked liquidity through the existing permanent position locker in the same transaction. An unsuccessful settlement leaves the final slot available for retry. Until sellout the 5.84 ETH stays locked, including if mining stops. The submitter fronts gas; the standard reserve reimburses measured pool-call gas at at most base fee plus 1 gwei. The treasury can withdraw only its official reserve. Neither the issuer nor treasury can withdraw the LP or redirect the asset's earmarked liquidity. No additional 0.01 ETH issuance fee applies to standard launches.

### Paid mining with locked liquidity

The paid registry and position locker use Solidity 0.8.30 with the Shanghai EVM target, via-IR compilation and 200 optimizer runs.

Select a 5-minute or 15-minute paid mining schedule to unlock 128 lots per interval. Each successful claim costs 0.00073 ETH plus gas. The 0.01 ETH issuance fee is separate. Claims are nonrefundable. The asset stores 80% until all 9,344 lots are claimed, and contributes 18% to a TIDE/WETH bid for every 128 successful claims. The 2% official share is deposited into one shared ETH reserve on every claim. The reserve remains available across assets and across completed launches. Its current balance can be read on the [paid registry](https://etherscan.io/address/0xCd1c084239e177CC1c821Bda5468A74E2D7EE7fD). Anyone can top it up using `fundGas()`. Only the fixed treasury can withdraw official funds to itself.

The 128th claimant fronts transaction gas. The reserve reimburses gas measured around the Uniswap liquidity calls, priced at the lower of the transaction gas price and base fee plus 1 gwei. Normal mining gas remains payable by the claimant. A failed payout is credited for withdrawal. If the reserve cannot cover a batch, the claim and liquidity operations revert together and can be retried after funding. Withdrawing the official share reduces the available budget.

The [locked position contract](https://etherscan.io/address/0x3C1B955d422293B825602e9C87f85BA9e3c281a5) holds Uniswap V3 position NFTs with no withdrawal, approval, transfer or upgrade function. Positions use WETH only at entry. The TIDE bid reference is 0.006 ETH per 1,000 TIDE; the new asset uses a one-time USD 1 reference per lot at settlement, converted using the ETH/USD feed. Tick rounding, market price, depth and fees affect actual execution. Unused WETH rounding dust is carried for that token. If mining never completes, the 80% remains in the project contract.

The directory supplies `npm run mainnet -- mine --paid-asset TICKER` for this mode. The flag selects the paid registry and authorizes its 0.00073 ETH claim fee. Legacy tickers use `--asset`.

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

After you unlock the mining wallet, `mine` checks its saved proof directory before starting new GPU work. For an available slot with a valid four-stage proof, it claims the lot and redeems it to that wallet. If the claim already succeeded, it resumes redemption. Redeemed and occupied slots are skipped. To process saved work and scan confirmed claims for recoverable lots without starting new GPU work, run `npm run mainnet -- recover`. Standard Ethereum gas applies to each transaction. Back up the wallet and its proof directory (`~/.tid73/work/1/<asset>/<wallet>/`). If you lose the proof directory but know the slot of a confirmed claim, use `redeem SLOT` with the original CLI wallet. A wallet address alone cannot recover an unsubmitted proof.

Keep the terminal open. One run mines four stages, submits the claim, waits for confirmation, then automatically redeems 1,000 TIDE to the same wallet. The CLI verifies the mint event before reporting completion. Both transactions cost Ethereum mainnet gas. An unopened tide also needs an opening transaction. Before mining the client budgets for 150,000 gas for the claim, 1,150,000 gas for redemption, and any opening cost at the current maximum fee. Actual fees vary.

Record the printed slot number. If a claim is confirmed but redemption is interrupted or the gas balance is low, fund the same wallet and run `npm run mainnet -- redeem SLOT`. Running `npm run mainnet -- mine SLOT` on your existing claim also resumes redemption. No repeat mining or website visit is needed. These commands use the lot key derived by this CLI from the original mining wallet. A new run without a slot selects another available slot. Earlier clients keep their original behavior until updated.

## Export a mining wallet

Open a private terminal on the machine holding your encrypted keystore. Run one command for the secret you need:

    npm run mainnet -- export private-key
    npm run mainnet -- export mnemonic

Enter the keystore password at the hidden prompt. Export runs offline, uses the same `TID_KEYSTORE` setting as mining, and displays the selected secret in the terminal. Anyone with that secret can control the wallet. Keep terminal recordings and screen sharing off; store the backup privately. Close the terminal after recording it.

The mnemonic command also shows the derivation path for restoring the same account. Wallets created with the official `wallet` command include encrypted mnemonic data. Imported private-key-only keystores support private key export only. The original phrase cannot be reconstructed from a private key.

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

