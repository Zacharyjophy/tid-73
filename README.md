# TID-73 | Ethereum Tide Protocol

Mine locally, trade an unredeemed lot, or redeem it into TIDE. This repository runs a local Ethereum test network.

## Difficulty revision (candidate)

This branch proposes a new deployment with 1/16 of the original work at each slot. The addresses below run the original difficulty.

## Existing Ethereum mainnet deployment

| Contract | Address |
| --- | --- |
| TID-73 registry | [0xf8299a9F51F2BfC2BA18a171fdF1D52AF562275B](https://etherscan.io/address/0xf8299a9F51F2BfC2BA18a171fdF1D52AF562275B) |
| TIDE asset and marketplace | [0x9A18B5DfCA3053180a58DEe05Eb1aDd0Ced3D1AD](https://etherscan.io/address/0x9A18B5DfCA3053180a58DEe05Eb1aDd0Ced3D1AD) |

The [deployment transaction](https://etherscan.io/tx/0x1b2691c0ea6813fd2712792914660a0a4025d23f1c7603d9745339ca52b42915) created both contracts in Ethereum block 26584107. The quick start below launches a separate local network using test ETH. Its CLI and web interface currently target that local network.

## Repository guide

| Component | Source |
| --- | --- |
| Registry, TIDE, redemption and token market | [TID73.sol](TID73.sol) |
| Proof of work, lot ownership and ETH settlement | [Syndrel.sol](Syndrel.sol) |
| GPU miner and kernel | [miner.py](miner.py), [leaf.cl](leaf.cl) |
| CLI and signing | [client.mjs](client.mjs), [protocol.mjs](protocol.mjs) |
| Local node and web interface | [lab.mjs](lab.mjs), [index.html](index.html), [desk.js](desk.js), [terminal.css](terminal.css) |

## Quick start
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
