"""Private simulation queue. Linked companions use the same queue as the website."""

import json
import os
import threading
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import Field

from . import store as s
from .sync import Cloud

router = APIRouter(prefix="/api/jobs")
FIELDS = "id,created_at,updated_at,status,attempt,spec,failure,tried"
TABLE = "/rest/v1/architect_jobs"
INTERRUPTED = "Worker interrupted three times. Check your companion and retry."


class Submission(s.Strict):
    character_id: str = Field(min_length=1, max_length=512)
    league: s.Name
    spec: dict


class Remote:
    def __init__(self):
        self.cloud = Cloud()
        self.lock = threading.Lock()

    def call(self, method, params=None, data=None, path=TABLE):
        with self.lock:
            c = self.cloud
            with s.connect() as db:
                if s.setting(db, "identity") != c.url + "/" + c.owner:
                    raise ValueError("Wait for initial account sync")
            c.login()
            r = c.client.request(
                method,
                path,
                params=params,
                json=data,
                headers={"Prefer": "return=representation"},
            )
            if r.status_code == 401:
                c.expires = 0
            r.raise_for_status()
            return r.json()

    def submit(self, entry):
        return self.call("POST", data=entry.model_dump())[0]["id"]

    def history(self, character_id, league):
        return self.call(
            "GET",
            {
                "select": FIELDS,
                "character_id": "eq." + character_id,
                "league": "eq." + league,
                "order": "created_at.desc",
                "limit": 30,
            },
        )

    def result(self, uid):
        rows = self.call(
            "GET", {"id": "eq." + uid, "select": "archive", "status": "eq.complete"}
        )
        return rows[0]["archive"] if rows else None

    def cancel(self, uid):
        return bool(
            self.call(
                "PATCH",
                {"id": "eq." + uid, "status": "in.(queued,running)"},
                {"status": "cancelled"},
            )
        )

    def remove(self, uid):
        return bool(
            self.call(
                "DELETE",
                {
                    "id": "eq." + uid,
                    "status": "in.(cancelled,failed,complete)",
                    "select": "id",
                },
            )
        )

    def claim(self):
        rows = self.call("POST", data={}, path="/rest/v1/rpc/claim_architect_job")
        return rows[0] if rows else None

    def finish(self, job, values):
        return bool(
            self.call(
                "PATCH",
                {
                    "id": "eq." + job["id"],
                    "attempt": "eq." + str(job["attempt"]),
                    "status": "eq.running",
                    "select": "id",
                },
                values,
            )
        )


class Offline:
    """Unlinked installations keep a separate local queue. Never upload it on link."""

    @contextmanager
    def db(self):
        with s.connect(s.HOME / "architect.sqlite3") as db:
            db.execute("""create table if not exists jobs(
            id text primary key,character_id text,league text,spec text,
            created_at text,updated_at text,status text,attempt integer default 0,
            failure text,archive text,tried integer)""")
            db.execute("begin immediate")
            yield db

    def submit(self, entry):
        with self.db() as db:
            if (
                db.execute(
                    "select count(*) from jobs where status in ('queued','running')"
                ).fetchone()[0]
                >= 10
            ):
                raise ValueError("Queue full")
            uid = s.uid()
            now = s.now()
            db.execute(
                "insert into jobs(id,character_id,league,spec,created_at,updated_at,status) values(?,?,?,?,?,?,'queued')",
                (
                    uid,
                    entry.character_id,
                    entry.league,
                    s.canonical(entry.spec),
                    now,
                    now,
                ),
            )
            return uid

    def history(self, character_id, league):
        with self.db() as db:
            return [
                dict(r, spec=json.loads(r["spec"]))
                for r in db.execute(
                    "select "
                    + FIELDS
                    + " from jobs where character_id=? and league=? order by created_at desc limit 30",
                    (character_id, league),
                )
            ]

    def result(self, uid):
        with self.db() as db:
            row = db.execute(
                "select archive from jobs where id=? and status='complete'", (uid,)
            ).fetchone()
            return row[0] if row else None

    def cancel(self, uid):
        with self.db() as db:
            return bool(
                db.execute(
                    "update jobs set status='cancelled',updated_at=? where id=? and status in ('queued','running')",
                    (s.now(), uid),
                ).rowcount
            )

    def remove(self, uid):
        with self.db() as db:
            return bool(
                db.execute(
                    "delete from jobs where id=? and status not in ('queued','running')",
                    (uid,),
                ).rowcount
            )

    def claim(self):
        with self.db() as db:
            stale = (datetime.now(UTC) - timedelta(minutes=10)).isoformat()
            db.execute(
                "update jobs set status='failed',failure=?,updated_at=? where status='running' and attempt>=3 and updated_at<?",
                (INTERRUPTED, s.now(), stale),
            )
            row = db.execute(
                """update jobs set status='running',attempt=attempt+1,updated_at=?
            where id=(select id from jobs where status='queued' or (status='running' and updated_at<?)
            order by created_at limit 1) returning id,attempt,spec""",
                (s.now(), stale),
            ).fetchone()
            if row:
                return dict(row, spec=json.loads(row["spec"]))

    def finish(self, job, values):
        with self.db() as db:
            return bool(
                db.execute(
                    """update jobs set status=?,updated_at=?,archive=?,tried=?,failure=?
            where id=? and status='running' and attempt=?""",
                    (
                        values["status"],
                        s.now(),
                        values.get("archive"),
                        values.get("tried"),
                        values.get("failure"),
                        job["id"],
                        job["attempt"],
                    ),
                ).rowcount
            )


def queue():
    return Remote() if os.getenv("EXILE_URL") else Offline()


# Lazy initialisation means an incomplete cloud setup can't prevent server startup.
_active = None


def call(method, *args):
    global _active
    try:
        if _active is None:
            _active = queue()
        return getattr(_active, method)(*args)
    except (httpx.HTTPError, KeyError, OSError, ValueError, IndexError) as exc:
        raise HTTPException(
            503,
            "Queue unavailable. Check account sync or cancel older requests if ten are active.",
        ) from exc


@router.get("")
def history(character_id: str, league: str):
    return call("history", character_id, league)


@router.post("")
def submit(entry: Submission):
    if entry.spec.get("version") != 1 or len(s.canonical(entry.spec).encode()) > 32000:
        raise HTTPException(400, "Check brief version and size.")
    return call("submit", entry)


@router.get("/{uid}")
def result(uid: UUID):
    return call("result", str(uid))


@router.post("/{uid}/cancel")
def cancel(uid: UUID):
    return call("cancel", str(uid))


@router.post("/{uid}/remove")
def remove(uid: UUID):
    return call("remove", str(uid))
