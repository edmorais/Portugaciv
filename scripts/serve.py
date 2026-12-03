"""Local dev server that tells the browser to revalidate every file.

Plain `python -m http.server` lets browsers cache the JavaScript modules, so an
edited file may not show up until a hard reload.

    python scripts/serve.py [port]
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class NoCache(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(NoCache, directory=str(ROOT)))
    print(f"Portugaciv at http://localhost:{port}")
    server.serve_forever()
