import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import bridge, jobs, simulations, sync
from . import store as s


@asynccontextmanager
async def lifespan(app):
    if not app.state.demo:
        app.state.watcher = sync.Watcher()
        stop, app.state.retry = sync.start(app.state.watcher)
        simulations.start(stop)
        (s.HOME / "watcher.pid").write_text(str(os.getpid()))
    yield
    if not app.state.demo:
        stop.set()
        app.state.retry.set()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.state.demo = False
app.include_router(jobs.router)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        if request.headers.get("x-exile") != "1" or request.headers.get(
            "origin", str(request.base_url).rstrip("/")
        ) != str(request.base_url).rstrip("/"):
            return JSONResponse({}, 403)
    response = await call_next(request)
    response.headers.update(
        {
            "cache-control": "no-store",
            "x-frame-options": "DENY",
            "x-content-type-options": "nosniff",
            "referrer-policy": "no-referrer",
        }
    )
    return response


class Edit(s.Strict):
    kind: Literal["currency", "note", "plan", "item"]
    subject: str = ""
    expected: int = Field(ge=0)
    data: dict


@app.get("/api/account")
def account(known: str = ""):
    with s.connect() as db:
        db.execute("begin")
        last = db.execute(
            "select id from events order by rowid desc limit 1"
        ).fetchone()
        marker = (
            (last[0] if last else "empty")
            + "-"
            + str(db.execute("select count(*) from conflicts").fetchone()[0])
        )
        if known == marker:
            return {"marker": marker, "status": s.status()}
        conflicts = [
            json.loads(r[0]) for r in db.execute("select event from conflicts")
        ]
        events = [
            s.decode(r) for r in db.execute("select * from events order by rowid")
        ]
    return dict(
        events=events,
        marker=marker,
        status=s.status(),
        demo=app.state.demo,
        conflicts=conflicts,
    )


@app.post("/api/save")
def save(edit: Edit):
    try:
        return s.save(edit.kind, edit.subject, edit.data, edit.expected, "web")
    except ValueError as exc:
        raise HTTPException(
            409, "Invalid entry or stale revision. Check your fields and refresh."
        ) from exc


@app.post("/api/retry")
def retry():
    if not app.state.demo:
        app.state.watcher.check(True)
        app.state.retry.set()
    return s.status()


@app.get("/api/simulation")
def simulation():
    try:
        return bridge.calculations()
    except Exception as exc:
        raise HTTPException(
            503, "Open Path of Building 2 with the local bridge enabled."
        ) from exc


app.mount(
    "/",
    StaticFiles(
        directory=Path(__file__).resolve().parents[1] / "dist",
        html=True,
        check_dir=False,
    ),
)
