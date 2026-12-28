"""Negative controls must fail specific assertions, never infrastructure setup."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CSS = """
/* Counterexample: suppress scrollbars but clip fixed-width content and remove useful controls. */
@media (max-width:1023px) {
  html,body { overflow-x:hidden }
  .stream { overflow:clip }
  .cards { width:1260px }
  .cards [data-testid="zone"] { display:none }
}
.batch [data-testid="batch-status"] { display:none }
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence",type=Path,default=ROOT/"evidence")
    args = parser.parse_args()
    dest = args.evidence.resolve()
    dest.mkdir(parents=True,exist_ok=True)
    success = True
    with tempfile.TemporaryDirectory(prefix="fp-control-") as temp, \
            (dest/"selftest-log.txt").open("w", encoding="utf-8", newline="\n") as log:
        bad = Path(temp)/"clipped"
        valid = ROOT/"reference_solution"
        ignore = shutil.ignore_patterns(".local","node_modules","dist","__pycache__",".venv")
        shutil.copytree(valid,bad,ignore=ignore)
        with (bad/"frontend/src/responsive.css").open("a",encoding="utf-8") as css:
            css.write(CSS)
        cases = [
            ("initial",ROOT/"initial_workspace","css",{"width.portrait","width.tablet","touch.portrait"}),
            ("clipped",bad,"css",{"geometry.portrait","desktop.batch-status"}),
            ("reference-A",valid,"css",set()),
            ("alternative-B",valid,"adaptive",set()),
        ]
        for name,project,variant,expected in cases:
            target = dest if name=="reference-A" else dest/"matrix"/name
            capture = Path(temp)/("evidence-"+name)
            print("Running",name,flush=True)
            run = subprocess.run([sys.executable,HERE/"run_verifier.py","--workspace",project,
                                  "--evidence",capture,"--layout",variant],
                                 env={**os.environ,"PYTHONUTF8":"1","PYTHONDONTWRITEBYTECODE":"1"},
                                 capture_output=True,text=True,encoding="utf-8",errors="replace")
            if not (capture/"report.json").is_file():
                print(run.stdout,run.stderr)
                print(name,"unexpected exit",run.returncode,file=log)
                success = False
                continue
            shutil.copytree(capture,target,dirs_exist_ok=True)
            report=json.loads((capture/"report.json").read_text(encoding="utf-8"))
            failed={x["name"] for x in report["checks"] if not x["passed"]}
            matches=(expected <= failed if expected else not failed) and len(report["checks"])==26
            matches = matches and run.returncode == int(bool(expected))
            if name=="initial":
                matches = matches and not any(k.startswith("desktop.") or k in
                    {"width.desktop","geometry.desktop","api.seed_and_legacy_api"} for k in failed)
            if name=="clipped":
                matches = matches and "width.portrait" not in failed
            success &= matches
            summary=(f"{name} {report['status']} {report['passed']}/26 | process={run.returncode} "
                     f"| ready={report['started_in_seconds']}s | expected={matches}")
            print(summary,flush=True)
            print(summary,file=log)
            print(f"  {report['utc']} Chromium {report['engine']} Node {report['node']} Python {report['python']}",file=log)
            for item in report["checks"]:
                details = json.dumps(item["detail"],ensure_ascii=False)
                print("  ", "PASS" if item["passed"] else "FAIL",item["name"],details,file=log)
            log.flush()
        print("MATRIX", "PASS" if success else "FAIL",file=log)
    return 0 if success else 1


if __name__=="__main__":
    sys.exit(main())
