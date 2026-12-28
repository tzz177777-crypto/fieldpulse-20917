"""Build and evaluate an unmodified candidate copy on two ephemeral localhost ports."""
from argparse import ArgumentParser
from contextlib import contextmanager
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import shutil
import socket
import subprocess
import sys
import tempfile
import time

import httpx
import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OFFLINE = ROOT / "offline"
IGNORED = shutil.ignore_patterns(".git",".venv","__pycache__","node_modules",".local","dist",".pytest_cache")


def ports():
    with socket.socket() as first, socket.socket() as second:
        first.bind(("127.0.0.1",0))
        second.bind(("127.0.0.1",0))
        return first.getsockname()[1], second.getsockname()[1]


@contextmanager
def stack(candidate, temp):
    api_port, web_port = ports()
    api = f"http://127.0.0.1:{api_port}"
    web = f"http://127.0.0.1:{web_port}/"
    folder = temp / "work"
    shutil.copytree(candidate,folder,ignore=IGNORED)
    env = {**os.environ,"FIELDPULSE_DB":str(temp/"orders.db"),"FIELDPULSE_OFFLINE":str(OFFLINE),
           "PYTHONDONTWRITEBYTECODE":"1","PYTHONUTF8":"1"}
    started = time.monotonic()
    process = subprocess.Popen([sys.executable,folder/"scripts/run_stack.py","--api-port",str(api_port),
                                "--web-port",str(web_port)],cwd=folder,env=env)
    try:
        with httpx.Client(timeout=1,trust_env=False) as http:
            while time.monotonic()-started<15:
                if process.poll() is not None:
                    raise RuntimeError("Stack exited before readiness")
                try:
                    if http.get(api+"/api/health").status_code == http.get(web).status_code == 200:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(.07)
            else:
                raise TimeoutError("Stack was not ready in 15 seconds")
        yield api, web, round(time.monotonic()-started,3)
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


class Outcomes:
    def __init__(self):
        self.checks = []

    def pytest_runtest_logreport(self, report):
        if report.when != "call":
            return
        name = report.nodeid.split("::")[-1]
        if "[" in name:
            name = name.split("[")[-1].rstrip("]")
        else:
            name = "api."+name.removeprefix("test_")
        detail = dict(report.user_properties).get("detail")
        if detail is None and not report.passed:
            detail = str(report.longrepr).splitlines()[-3:]
        self.checks.append({"name":name, "passed":report.passed, "detail":detail})


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path,default=ROOT/"reference_solution")
    parser.add_argument("--layout",choices=["css","adaptive"],default="css")
    parser.add_argument("--evidence", type=Path, default=ROOT/"evidence")
    args = parser.parse_args()
    candidate, dest = args.workspace.resolve(), args.evidence.resolve()
    (dest/"screenshots").mkdir(parents=True,exist_ok=True)
    outcome = Outcomes()
    with tempfile.TemporaryDirectory(prefix="fp-") as folder:
        temp = Path(folder)
        pw = temp / "pw"
        pw.mkdir()
        shutil.copyfile(HERE/"package-lock.json",pw/"package-lock.json")
        subprocess.run([sys.executable,OFFLINE/"setup_deps.py",pw],check=True)
        run = temp/"capture"
        (run/"screenshots").mkdir(parents=True)
        with stack(candidate,temp) as (api,web,elapsed):
            os.environ.update(FP_API=api,FP_WEB=web+("?layout=adaptive" if args.layout=="adaptive" else ""),
                              FP_EVIDENCE=str(run),NODE_PATH=str(pw/"node_modules"),PYTEST_DISABLE_PLUGIN_AUTOLOAD="1")
            status = pytest.main([str(HERE/"blackbox.py"),"-q","-p","no:cacheprovider",
                                  "--tb=short","--disable-warnings"],plugins=[outcome])
        if len(outcome.checks)!=26 or status not in (0,1):
            raise RuntimeError("Incomplete browser or pytest run; check the environment above")
        payload = json.loads((run/"browser.json").read_text(encoding="utf-8"))
        pictures = sorted(p.name for p in (run/"screenshots").glob("*.png"))
        for name in pictures:
            shutil.copyfile(run/"screenshots"/name,dest/"screenshots"/name)
    count = sum(item["passed"] for item in outcome.checks)
    verdict = "PASS" if status==0 and count==26 else "FAIL"
    report = {"workspace":candidate.name,"layout":args.layout,"status":verdict,"passed":count,
              "total":26,"started_in_seconds":elapsed,"utc":datetime.now(timezone.utc).isoformat(),
              "engine":payload["engine"],"node":payload["node"],"python":platform.python_version(),
              "screenshots":["screenshots/"+p for p in pictures],"checks":outcome.checks}
    (dest/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    for result in outcome.checks:
        if not result["passed"]:
            print("FAIL",result["name"],result["detail"])
    print(f"{candidate.name} ({args.layout}) {verdict} {count}/26; ready {elapsed}s")
    return int(verdict!="PASS")


if __name__ == "__main__":
    sys.exit(main())
