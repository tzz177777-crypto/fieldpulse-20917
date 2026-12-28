"""One process owns both HTTP listeners, including when the verifier stops it."""
import argparse
from functools import partial
import http.server
from importlib import invalidate_caches
from importlib.metadata import PackageNotFoundError, version
import os
from pathlib import Path
import subprocess
import sys
import threading

APP = Path(__file__).resolve().parents[1]
UI = APP / "frontend"
OFFLINE = Path(os.getenv("FIELDPULSE_OFFLINE", APP.parent / "offline"))
sys.path.insert(0, str(APP))


def packages_ready():
    for pin in (APP / "requirements.lock").read_text().splitlines():
        name, wanted = pin.split("==")
        try:
            if version(name) != wanted:
                return False
        except PackageNotFoundError:
            return False
    return True


def prepare(port):
    vendor = APP / ".local" / "python"
    sys.path.insert(0, str(vendor))
    if not packages_ready():
        subprocess.run([sys.executable, "-m", "pip", "install", "--no-index", "--no-cache-dir",
                        "--find-links", OFFLINE / "wheels", "--target", vendor, "--upgrade",
                        "-r", APP / "requirements.lock"], check=True)
        invalidate_caches()
    vite = UI / "node_modules/vite/bin/vite.js"
    if not vite.exists():
        subprocess.run([sys.executable, OFFLINE / "setup_deps.py", UI], check=True)
    subprocess.run(["node", vite, "build", "--logLevel", "warn"], cwd=UI, check=True,
                   env={**os.environ, "VITE_API_PORT":str(port)})


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--api-port", type=int, default=8000)
    parser.add_argument("--web-port", type=int, default=4173)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--built", action="store_true", help="Use a prebuilt Vite bundle and installed libraries")
    args = parser.parse_args()
    if not args.built:
        prepare(args.api_port)
    import uvicorn
    from backend.main import app
    handler = partial(Static, directory=str(UI / "dist"))
    with http.server.ThreadingHTTPServer((args.host,args.web_port), handler) as web:
        threading.Thread(target=web.serve_forever, daemon=True).start()
        print(f"FieldPulse http://127.0.0.1:{args.web_port}", flush=True)
        try:
            uvicorn.run(app, host=args.host, port=args.api_port, access_log=False)
        finally:
            web.shutdown()


if __name__ == "__main__":
    main()
