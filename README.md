# TID-73 | Ethereum Tide Protocol

Mine locally, trade an unredeemed lot, or redeem it into TIDE. This repository runs a local Ethereum test network.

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

This check tests computation locally. Hardware-enforced mining additionally requires authenticated evidence from an approved execution environment. A gated deployment requires a nonempty hex `evidence` field per submitted proof. The OpenCL miner alone cannot produce it. There is no production attestation verifier in this release.
