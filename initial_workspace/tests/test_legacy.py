"""Regression tests shared by the desktop starting point and both solutions."""
from fastapi.testclient import TestClient
import pytest

from backend import main


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DB", tmp_path / "test.sqlite3")
    with TestClient(main.app) as client:
        yield client


def test_page_sort_and_search(client):
    first = client.get("/api/work-orders?page_size=3&sort=due&direction=asc").json()
    assert first["total"] == sum(first["counts"].values()) == 90
    assert [row["id"] for row in first["items"]] == [90, 89, 88]
    found = client.get("/api/work-orders", params={"q":"fp-0090", "region":"北区"}).json()
    assert found["items"] == first["items"][:1]


def test_atomic_updates_and_archives(client):
    url = "/api/work-orders"
    original = client.get(url+"/90").json()
    response = client.patch(url, json={"ids":[90,999],"note":"不能部分写入"})
    assert response.status_code == 404 and client.get(url+"/90").json() == original
    assert client.patch(url,json={"ids":[90,89],"assignee":"方禾","status":"已完成"}).json() == {"updated":2}
    response = client.patch(url, json={"ids":[90,89],"archived":True})
    assert response.json()["updated"] == 2
    assert client.get(url).json()["total"] == 88
    assert client.get(url+"/89").json()["assignee"] == "方禾"


def test_notes_persist_across_restarts(client):
    url = "/api/work-orders"
    assert client.patch(url,json={"ids":[1],"note":"待交班核对"}).status_code == 200
    with TestClient(main.app) as restarted:
        assert restarted.get(url+"/1").json()["note"] == "待交班核对"
        assert restarted.get("/api/health").json()["count"] == 90
