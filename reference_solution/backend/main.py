"""SQLite-backed inspection console. Seed only once, on first startup."""
from contextlib import asynccontextmanager, closing, contextmanager
import json
import os
from pathlib import Path
import sqlite3
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

HERE = Path(__file__).parent
DB = Path(os.getenv("FIELDPULSE_DB", HERE.parent / ".local" / "orders.db"))
Status = Literal["待处理", "进行中", "已完成"]
Priority = Literal["常规", "重要", "紧急"]
Region = Literal["东区", "南区", "西区", "北区"]
SORT = {"id":"id", "due":"due", "station":"station", "title":"title",
        "assignee":"assignee", "status":"status",
        "priority":"CASE priority WHEN '紧急' THEN 3 WHEN '重要' THEN 2 ELSE 1 END"}


class NewOrder(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=240)
    station: str = Field(min_length=1, max_length=40)
    zone: str = Field(min_length=1, max_length=40)
    priority: Priority
    status: Status
    region: Region
    assignee: str = Field(min_length=1, max_length=20)
    due: str = Field(pattern=r"^\d{4}-\d\d-\d\dT\d\d:\d\d$")
    asset: str = Field(default="待核对", max_length=80)
    description: str = Field(default="核查现场并填写巡检记录。", max_length=1000)


class Change(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ids: list[int] = Field(min_length=1, max_length=1000)
    status: Status | None = None
    priority: Priority | None = None
    assignee: str | None = Field(None, min_length=1, max_length=20)
    archived: bool | None = None
    note: str | None = Field(None, max_length=2000)


@contextmanager
def connection():
    with closing(sqlite3.connect(DB, timeout=6)) as db:
        db.row_factory = sqlite3.Row
        with db:
            yield db


def insert(db, fields):
    for key in ("checklist", "history"):
        fields[key] = json.dumps(fields.get(key, []), ensure_ascii=False)
    keys = ",".join(fields)
    params = ",".join("?" for _ in fields)
    return db.execute(f"INSERT INTO orders ({keys}) VALUES ({params})", tuple(fields.values())).lastrowid


def decode(row):
    item = dict(row)
    for key in ("checklist", "history"):
        if key in item:
            item[key] = json.loads(item[key])
    return item


@asynccontextmanager
async def lifespan(app):
    DB.parent.mkdir(parents=True, exist_ok=True)
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS orders(
            id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, station TEXT, zone TEXT,
            region TEXT, priority TEXT, status TEXT, assignee TEXT, due TEXT, asset TEXT,
            description TEXT, checklist TEXT, history TEXT, note TEXT DEFAULT '',
            archived INTEGER DEFAULT 0)""")
        if not db.execute("SELECT 1 FROM orders LIMIT 1").fetchone():
            for order in json.loads((HERE/"seed.json").read_text(encoding="utf-8")):
                insert(db, order)
    yield


app = FastAPI(title="FieldPulse", lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origin_regex=r"http://(127\.0\.0\.1|localhost)(:\d+)?",
                   allow_methods=["GET", "POST", "PATCH"], allow_headers=["Content-Type"])


@app.get("/api/health")
def health():
    with connection() as db:
        return {"ok": True, "count": db.execute("SELECT count(*) FROM orders").fetchone()[0]}


@app.get("/api/work-orders")
def orders(q: str = "", status: Status | None = None, priority: Priority | None = None,
           region: Region | None = None, page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=100),
           sort: str = "id", direction: Literal["asc","desc"] = "desc",
           view: Literal["full", "compact"] = "full", limit: int = Query(8, ge=1, le=30),
           cursor: int = Query(0, ge=0, le=2_147_483_647)):
    if sort not in SORT:
        raise HTTPException(422, "Unknown sort")
    where = ["archived=0"]
    values = []
    for key, value in (("status",status), ("priority",priority), ("region",region)):
        if value:
            where.append(f"{key}=?")
            values.append(value)
    if q.strip():
        where.append("instr(lower(title||station||zone||assignee||printf('FP-%04d',id)), lower(?)) > 0")
        values.append(q.strip())
    criteria = " FROM orders WHERE " + " AND ".join(where)
    ordering = f" ORDER BY {SORT[sort]} {direction}, id DESC LIMIT ? OFFSET ?"
    with connection() as db:
        db.execute("BEGIN")
        counts = dict(db.execute("SELECT status,count(*)"+criteria+" GROUP BY status", values))
        total = sum(counts.values())
        # Offset cursors index the filtered, deterministically ordered result. Always
        # project in SQL: compact requests never read large notes or JSON histories.
        if view == "compact":
            fields = "id,title,station,zone,region,priority,status,assignee,due"
            rows = db.execute("SELECT "+fields+criteria+ordering, [*values,limit,cursor])
            return {"items":[dict(row) for row in rows], "total":total, "counts":counts,
                    "next_cursor":cursor+limit if cursor+limit < total else None}
        rows = db.execute("SELECT *"+criteria+ordering, [*values,page_size,(page-1)*page_size])
        return {"items":[decode(row) for row in rows], "total":total, "counts":counts, "page":page}


@app.get("/api/work-orders/{number}")
def detail(number: int):
    with connection() as db:
        row = db.execute("SELECT * FROM orders WHERE id=?", (number,)).fetchone()
        if not row:
            raise HTTPException(404, "No such order")
        return decode(row)


@app.post("/api/work-orders", status_code=201)
def create(order: NewOrder):
    with connection() as db:
        number = insert(db, order.model_dump())
    return detail(number)


@app.patch("/api/work-orders")
def batch(change: Change):
    updates = change.model_dump(exclude_none=True, exclude={"ids"})
    if not updates:
        raise HTTPException(422, "Empty change")
    ids = set(change.ids)
    setters = ",".join(f"{key}=?" for key in updates)
    marks = ",".join("?" for _ in ids)
    with connection() as db:
        result = db.execute(f"UPDATE orders SET {setters} WHERE id IN ({marks})", [*updates.values(),*ids])
        if result.rowcount != len(ids):
            raise HTTPException(404, "No such order; batch rolled back")
    return {"updated": len(ids)}
