"""One inspection order from desktop exports to touch actions and persisted archive."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
from run_verifier import HERE, ROOT, OFFLINE, stack


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, default=ROOT/"reference_solution")
    parser.add_argument("--evidence", type=Path, default=ROOT/"runs/path")
    options = parser.parse_args()
    dest = options.evidence.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="fp-path-") as d:
        temp = Path(d)
        pw = temp/"pw"
        pw.mkdir()
        shutil.copyfile(HERE/"package-lock.json", pw/"package-lock.json")
        subprocess.run([sys.executable, OFFLINE/"setup_deps.py", pw], check=True)
        with stack(options.workspace.resolve(), temp) as (api, web, _):
            subprocess.run(["node", HERE/"path.cjs", web, api, dest],
                           env=dict(os.environ, NODE_PATH=str(pw/"node_modules")),
                           check=True, timeout=65)


if __name__ == "__main__":
    main()

