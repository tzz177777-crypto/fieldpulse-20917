"""Observable HTTP, browser, download and interaction contracts only."""
import json
import os
from pathlib import Path
import subprocess

import httpx
import pytest

names = [
    "width.desktop", "width.tablet", "width.portrait", "width.landscape", "mobile.render",
    "geometry.desktop", "geometry.tablet", "geometry.portrait", "geometry.landscape",
    "tablet.inspector", "touch.portrait", "touch.landscape", "touch.filter", "touch.cursor",
    "resize.state", "desktop.sort", "desktop.csv", "desktop.json", "desktop.note",
    "desktop.batch-status", "desktop.batch-assignee", "desktop.batch-archive", "mobile.offline-draft"
]


@pytest.fixture(scope="module")
def client():
    with httpx.Client(base_url=os.environ["FP_API"]+"/api/", trust_env=False) as session:
        yield session


def test_seed_and_legacy_api(client, record_property):
    health = client.get("health").raise_for_status().json()
    assert health == {"ok":True, "count":90}
    result = client.get("work-orders?page_size=100").raise_for_status().json()
    rows = result["items"]
    assert len(rows) == result["total"] == sum(result["counts"].values()) == 90
    assert [o["id"] for o in rows] == list(range(90,0,-1))
    assert all({"history", "checklist", "note", "asset", "description"} <= row.keys() for row in rows)
    assert client.get("work-orders?page=2&page_size=7").json()["items"] == rows[7:14]
    assert client.get("work-orders/90").json() == rows[0]
    record_property("detail", {"seed_count":len(rows), "page_size":7})


def test_projection(client, record_property):
    full = client.get("work-orders?page_size=8").raise_for_status()
    lite = client.get("work-orders?view=compact&limit=8&cursor=0").raise_for_status()
    keys = {"id","title","station","zone","region","priority","status","assignee","due"}
    expected = [{k:o[k] for k in keys} for o in full.json()["items"]]
    assert lite.json()["items"] == expected, "List must be projected with exactly nine fields"
    assert lite.json()["total"] == 90 and lite.json()["counts"] == full.json()["counts"]
    assert len(lite.content) < len(full.content)*0.65
    record_property("detail", {"compact_bytes":len(lite.content),"full_bytes":len(full.content)})


def test_cursor_and_validation(client, record_property):
    filters = {"region":"东区","sort":"due","direction":"asc"}
    expected = client.get("work-orders",params={**filters,"page_size":100}).json()["items"]
    assert len(expected)>7 and all(o["region"]=="东区" for o in expected)
    seen, cursor = [], 0
    while cursor is not None:
        result = client.get("work-orders", params={**filters,"view":"compact",
                            "limit":7,"cursor":cursor}).raise_for_status().json()
        assert 0 < len(result["items"]) <= 7 and result["total"] == len(expected)
        seen.extend(o["id"] for o in result["items"])
        assert len(seen) <= len(expected)
        cursor = result["next_cursor"]
        assert cursor is None or cursor == len(seen)
    assert seen == [o["id"] for o in expected]
    for invalid in ("limit=0","limit=31","cursor=-1","cursor=abc","view=bad","sort=unknown"):
        assert client.get("work-orders?"+invalid).status_code == 422
    record_property("detail", {"filtered_rows":len(seen),"invalid_requests":6})


@pytest.fixture(scope="module")
def browser():
    evidence = Path(os.environ["FP_EVIDENCE"])
    subprocess.run(["node", Path(__file__).with_name("browser.cjs"),os.environ["FP_WEB"],
                    os.environ["FP_API"],evidence], check=True, timeout=170)
    payload = json.loads((evidence / "browser.json").read_text(encoding="utf-8"))
    assert [item["name"] for item in payload["checks"]] == names
    return {item["name"]:item for item in payload["checks"]}


@pytest.mark.parametrize("case",names,ids=names)
def test_interaction(browser,case,record_property):
    item = browser[case]
    record_property("detail", item["detail"])
    assert item["passed"], item["detail"]
