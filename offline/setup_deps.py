"""Restore the two flat package-lock v3 trees without network or npm lifecycle scripts."""
import base64
import hashlib
import json
from pathlib import Path
import sys
import tarfile

BUNDLE = Path(__file__).resolve().parent


def artifacts(root, platform):
    lock = json.loads((root / "package-lock.json").read_text(encoding="utf-8"))
    for folder, dep in lock["packages"].items():
        if not folder or platform not in dep.get("os", [platform]) or "x64" not in dep.get("cpu", ["x64"]):
            continue
        if "musl" in folder:
            continue
        path = BUNDLE / "npm" / dep["resolved"].split("/")[-1]
        digest = "sha512-" + base64.b64encode(hashlib.sha512(path.read_bytes()).digest()).decode()
        if digest != dep["integrity"]:
            raise ValueError(f"Invalid package integrity: {path.name}")
        yield folder, path


def restore(root):
    platform = {"win32":"win32", "linux":"linux"}[sys.platform]
    for folder, path in artifacts(root, platform):
        dest = (root / folder).resolve()
        if not dest.is_relative_to(root.resolve() / "node_modules"):
            raise ValueError(folder)
        with tarfile.open(path) as archive:
            for entry in archive:
                if not entry.isfile():
                    continue
                # npm normally packs under package/, @types/estree under estree/.
                prefix, _, entry.name = entry.name.partition("/")
                if prefix not in {"package","estree"} or not entry.name:
                    raise ValueError(path.name)
                archive.extract(entry, dest, filter="data")
        if not (dest/"package.json").is_file():
            raise ValueError(f"Incomplete dependency: {folder}")
    print("Restored", root.name, "from offline/npm", flush=True)


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        restore(Path(arg))
