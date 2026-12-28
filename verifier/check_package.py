"""Offline package preflight. Uses the Python 3.12 standard library only."""
import argparse
import ast
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import struct
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT/"offline"))
from setup_deps import artifacts


def require(condition, message):
    if not condition:
        raise ValueError(str(message))


def text(path):
    require(path.is_file() and path.stat().st_size, f"Missing or empty {path}")
    return path.read_text(encoding="utf-8")


def scripts(base, paths):
    for rel in paths.split():
        file = base / rel
        content = text(file)
        if file.suffix == ".py":
            ast.parse(content, str(file))
        if file.suffix == ".sh":
            require(file.read_bytes().startswith(b"#!/bin/sh\n") and "exec " in content, rel)


def node(base, expected):
    package = json.loads(text(base/"package.json"))
    lock = json.loads(text(base/"package-lock.json"))
    require(lock["lockfileVersion"] == 3, base)
    installed = lock["packages"]
    for group in ("dependencies","devDependencies"):
        require(package.get(group) == installed[""].get(group), "Lock and manifest differ")
    for name, version in expected.items():
        require(installed["node_modules/"+name]["version"] == version, name)
        require((package.get("dependencies",{}) | package.get("devDependencies",{}))[name] == version, name)
    for system in ["linux","win32"]:
        require(list(artifacts(base,system)), "Missing offline npm dependencies")


def python(base, expected):
    pins = {}
    for line in text(base/"requirements.lock").splitlines():
        if line.startswith("-r "):
            require((base/line[3:]).is_file(), line)
            continue
        name, version = line.split("==")
        pins[name] = version
        files = list((ROOT/"offline/wheels").glob(f"{name.replace('-','_')}-{version}-*.whl"))
        require(files, f"Missing wheel {line}")
        if name=="pydantic_core":
            for arch in ["win_amd64","manylinux"]:
                require(any(arch in f.name and "cp312" in f.name for f in files),arch)
        for f in files:
            with zipfile.ZipFile(f) as z:
                require(z.testzip() is None, f.name)
    require(expected.items() <= pins.items(), "Python version pins")


def dataset(base):
    seed = text(base/"backend/seed.json")
    data = json.loads(seed)
    require(len(data)==90, "Expected 90 synthetic work orders")
    require({o["id"] for o in data} == set(range(1,91)), "Duplicate or missing id")
    required = {"title","station","zone","priority","status","region","asset","assignee",
                "due","checklist","description","history"}
    for o in data:
        require(all(o[k] for k in required) and o["archived"]==0 and o["note"]=="", o["id"])
    db = sqlite3.connect(":memory:")
    try:
        db.execute("CREATE TABLE seed(id INTEGER PRIMARY KEY, data TEXT NOT NULL)")
        db.execute("INSERT INTO seed SELECT json_extract(value,'$.id'), value FROM json_each(?)",(seed,))
        count = db.execute("SELECT count(*),count(DISTINCT json_extract(data,'$.station')) FROM seed").fetchone()
        require(count==(90,10), "Expected 10 substations")
    finally:
        db.close()
    return data


def source_check(base):
    manifest = [base/"frontend/index.html", *list((base/"frontend/src").glob("*")),
                *list((base/"backend").glob("*.py")),base/"backend/seed.json"]
    for file in manifest:
        content = text(file)
        require(not re.search(r'https?://[a-z0-9]|(?:src|href)\s*=\s*["\x27]//',content,re.I),file)
        require(not re.search(r'-----BEGIN [\w ]*PRIVATE KEY|(?:api_key|password|secret)\s*=\s*["\x27]\S+',content,re.I),file)


def check_evidence(dest):
    outcomes = {"matrix/initial":"FAIL","matrix/clipped":"FAIL",".":"PASS","matrix/alternative-B":"PASS"}
    require(text(dest/"selftest-log.txt").strip().endswith("MATRIX PASS"), "Matrix")
    for location, verdict in outcomes.items():
        folder = dest/location
        report = json.loads(text(folder/"report.json"))
        require(report["status"]==verdict and report["total"]==len(report["checks"])==26, location)
        passed = sum(check["passed"] for check in report["checks"])
        require(passed==report["passed"] and (passed==26)==(verdict=="PASS"), location)
        require(report["started_in_seconds"]<15,location)
        for image in report["screenshots"]:
            require((folder/image).is_file(),image)
        for name, dims in {"desktop":(1440,900),"tablet":(768,1024),"portrait":(390,844),"landscape":(844,390)}.items():
            png=(folder/"screenshots"/(name+".png")).read_bytes()
            require(png.startswith(b"\x89PNG\r\n\x1a\n") and struct.unpack(">II",png[16:24])==dims,name)
    print("PASS matrix reports, screenshots and readiness")


def hashes():
    lines = text(ROOT/"SHA256SUMS.txt").splitlines()
    for line in lines:
        want, name = line.split("  ",1)
        path = (ROOT/name).resolve()
        require(path.is_relative_to(ROOT) and path.is_file(), name)
        require(hashlib.sha256(path.read_bytes()).hexdigest()==want, "Hash mismatch: "+name)
    print("PASS SHA-256",len(lines),"files")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence",action="store_true")
    parser.add_argument("--hashes",action="store_true")
    opt = parser.parse_args()
    scripts(ROOT, "README.md TASK.md PROVENANCE_AND_LICENSE.md offline/setup_deps.py reference_solution/solution.patch")
    doc = text(ROOT/"PROVENANCE_AND_LICENSE.md")
    for keyword in ["AI 模型训练","评测","修改","改写","MIT","BSD","Apache-2.0"]:
        require(keyword in doc,keyword)
    baseline = None
    for name in ["initial_workspace","reference_solution"]:
        folder = ROOT/name
        scripts(folder,"backend/main.py backend/make_seed.py backend/__init__.py tests/test_legacy.py "
                       "frontend/index.html frontend/src/main.jsx frontend/src/ui.jsx frontend/src/api.js "
                       "frontend/src/base.css Dockerfile docker-compose.yml scripts/run_stack.py scripts/start_all.sh")
        require("healthcheck:" in text(folder/"docker-compose.yml"),name)
        python(folder,{"fastapi":"0.115.6","uvicorn":"0.34.0","pydantic":"2.10.3"})
        node(folder/"frontend",{"react":"18.3.1","react-dom":"18.3.1","vite":"5.4.11"})
        seed=dataset(folder)
        require(baseline is None or seed==baseline, "Different initial and reference seed")
        baseline=seed
        source_check(folder)
        print("PASS",name,"90 rows, 10 stations, launchers, lockfiles, offline dependencies")
    verifier = ROOT/"verifier"
    scripts(verifier,"check_package.py run_verifier.py run_verifier.sh selftest_matrix.py selftest_matrix.sh "
                     "blackbox.py browser.cjs run_path.py path.cjs")
    python(verifier,{"pytest":"8.3.4","httpx":"0.28.1"})
    node(verifier,{"playwright":"1.62.1"})
    print("PASS verifier, license declarations and static source checks")
    if opt.evidence:
        dest = ROOT/"evidence"
        check_evidence(dest)
        check_evidence(dest/"recheck")
    
        path_report = json.loads(text(dest/"path/path.json"))
        require(path_report["status"]=="PASS", "Interaction path")
        events = path_report["events"]
        record = {e["event"]:e for e in events}
        source = record["desktop-and-http"]["detail"]
        require(source==record["json-export"]["item"], "JSON row")
        require(record["csv-export"]["line"].startswith('"'+str(source["id"])+'","'+source["title"]+'",'), "CSV row")
        require(record["removed-from-active-list"]["id"]==source["id"]==path_report["id"], "archived order")
        taps = [e for e in events if e["event"]=="center-tap"]
        require([e["label"] for e in taps]==["assign","assignee","escalate","open","close","archive"], "tap sequence")
        require(all(e["hit"] and min(e["width"],e["height"])>=44 for e in taps), "touch targets")
        require([(e["key"],e["value"]) for e in events if e["event"]=="readback"]==
                [("assignee","林舟"),("priority","紧急"),("archived",1)], "persisted actions")
        for key,dims in [("desktop",(1440,900)),("touch",(844,390))]:
            png=(dest/"path"/(key+".png")).read_bytes()
            require(struct.unpack(">II",png[16:24])==dims,key)
        print("PASS same order on screen, HTTP, CSV, JSON and touch writebacks")
    if opt.hashes:
        hashes()


if __name__=="__main__":
    main()
