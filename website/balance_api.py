"""Serve address balances from the indexer's reconciled block snapshot."""
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

snapshot = Path(os.environ.get("TID_SITE_ROOT", "/var/lib/tid73/public")) / "state.json"


class BalanceHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        match = re.fullmatch(r"/api/balance/(0x[0-9a-fA-F]{40})", self.path)
        if not match:
            self.send_error(400, "Expected a full Ethereum address")
            return
        address = match[1].lower()
        try:
            state = json.loads(snapshot.read_bytes())
            balance = next((v for a, v in state["holders"] if a.lower() == address), "0")
            body = json.dumps(dict(address=address, balance=balance, symbol="TIDE",
                                   token=state["token"], block=state["block"])).encode()
        except (OSError, ValueError, KeyError):
            self.send_error(503, "Snapshot unavailable")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 18731), BalanceHandler).serve_forever()
