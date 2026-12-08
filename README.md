# TID-73 | Ethereum Tide Protocol

Mine locally, trade an unredeemed lot, or redeem it into TIDE. This repository runs a local Ethereum test network.

## Quick start
Install Node 22+, Python 3.11, a vendor OpenCL driver and an OpenCL GPU. Create and activate a Python virtual environment in the repository.

    python -m venv .venv
    # Windows PowerShell: .\.venv\Scripts\Activate.ps1
    # Linux: source .venv/bin/activate
    python -m pip install -r requirements.txt
    npm install
    python miner.py devices
    npm start

Open http://127.0.0.1:18732 and launch the local miner from Home. The Market tab supports direct lot sales from the moment a successful claim is indexed, as well as wallet transfers and grouped ERC-20 orders. See [Operator guide](TRANSFERS.md) and [Protocol specification](TID73.md).

## Verification
Run npm test, node contention.mjs, python test_transfer.py and node supply.mjs. With npm start running, npm run load exercises the local read endpoint. SYNDREL_PYTHON selects the Python interpreter for CLI mining. This test network binds to loopback. Keep the .lab directory private.
