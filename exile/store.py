"""Append-only event store shared by web, watcher and MCP."""

import json
import os
import sqlite3
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4

from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from .importer import canonical, parse_item, snapshot

HOME = Path(
    os.environ.get(
        "EXILE_HOME", Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Exile"
    )
)
load_dotenv(HOME / ".env")
DB = HOME / "account.sqlite3"
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)
]
Text = Annotated[str, StringConstraints(max_length=100000)]
Amount = Annotated[int, Field(ge=0, le=9_000_000_000_000)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Currency(Strict):
    league: Name
    name: Name
    amount: Amount
    reason: Name


class Item(Strict):
    league: Name
    raw: Text
    state: Literal["Available", "Reserved", "Equipped"] = "Available"
    target: str = Field(default="", max_length=180)
    location: str = Field(default="", max_length=300)

    @model_validator(mode="after")
    def valid_item(self):
        parse_item(self.raw)
        if (self.state == "Available") == bool(self.target.strip()):
            raise ValueError("Check assignment")
        return self


class Purchase(Strict):
    name: Name
    cost: Amount = 0
    owned: bool = False
    link: str = Field(
        default="",
        max_length=2000,
        pattern=r"^($|https://(www\.)?pathofexile\.com/trade2?/.*$)",
    )


class Plan(Strict):
    league: Name
    name: Name
    character: str = Field(default="", max_length=180)
    stage: Literal["Concept", "Active", "Complete"] = "Concept"
    budget: Amount = 0
    unit: Name = "Exalted Orb"
    shopping: list[Purchase] = Field(default_factory=list, max_length=200)
    interactions: Text = ""
    guide: Text = ""
    research: Text = ""
    attachment: str = Field(default="", max_length=1500000)
    filename: str = Field(default="", max_length=240)


class PassiveTracker(Strict):
    snapshot: Name
    toggled: list[Annotated[int, Field(ge=0, le=2147483647)]] = Field(max_length=6000)


Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=350)
]
Seconds = Annotated[int, Field(ge=1, le=86400)]


class FieldRun(Strict):
    id: Name
    league: Name
    snapshot: Name
    at: Name
    setup: Label
    skill: Label
    encounter: Label
    course: Name
    mapSeconds: Seconds | None
    bossSeconds: Seconds | None
    deaths: int = Field(ge=0, le=999)
    enjoyment: int = Field(ge=1, le=5)
    dps: Annotated[float, Field(gt=0, allow_inf_nan=False)] | None
    hit: Annotated[float, Field(ge=0, allow_inf_nan=False)] | None
    traits: list[
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)
        ]
    ] = Field(max_length=20)
    comment: str = Field(max_length=400)

    @model_validator(mode="after")
    def valid_run(self):
        if str(UUID(self.id)) != self.id or not self.at.endswith("Z"):
            raise ValueError("Invalid run identifier or UTC timestamp")
        datetime.fromisoformat(self.at)
        if self.mapSeconds is None and self.bossSeconds is None:
            raise ValueError("Enter a map or boss time")
        return self


class Note(Strict):
    fieldRuns: list[FieldRun] = Field(
        default_factory=list, max_length=200, exclude_if=lambda rows: not rows
    )
    notes: Text = ""
    goals: list[Name] = Field(default_factory=list, max_length=100)
    campaign: list[Name] = Field(default_factory=list, max_length=512)
    passiveTracker: PassiveTracker | None = None


MODELS = {"item": Item, "currency": Currency, "plan": Plan, "note": Note}


def now():
    return datetime.now(UTC).isoformat()


def uid():
    return str(uuid4())


def currency_key(league, name):
    return canonical([league, name])


@contextmanager
def connect(path=None):
    HOME.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path or DB, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.executescript("""
   create table if not exists events (id text primary key,kind text,subject text,version integer,at text,source text,data text,sent integer default 0,unique(kind,subject,version));
   create table if not exists settings (key text primary key,value text);
   create table if not exists conflicts (id text primary key,event text);
   """)
            yield db
    finally:
        db.close()


def setting(db, key, default=""):
    row = db.execute("select value from settings where key=?", (key,)).fetchone()
    return row[0] if row else default


def put(db, key, value):
    db.execute("insert or replace into settings values(?,?)", (key, str(value)))


def decode(row):
    e = dict(row)
    e.pop("sent", None)
    e["data"] = json.loads(e["data"])
    return e


def events(kind=None):
    with connect() as db:
        return [
            decode(r)
            for r in db.execute(
                "select * from events where ? is null or kind=? order by at,id",
                (kind, kind),
            )
        ]


def latest(kind):
    out = {}
    for e in events(kind):
        if e["version"] > out.get(e["subject"], {}).get("version", 0):
            out[e["subject"]] = e
    return out


def insert(db, e, sent=0):
    db.execute(
        "insert into events values(:id,:kind,:subject,:version,:at,:source,:data,:sent)",
        {**e, "data": canonical(e["data"]), "sent": sent},
    )


def save(kind, subject, data, expected=0, source="mcp", at=None):
    if kind == "snapshot":
        if source != "pob":
            raise ValueError("Snapshot writes are importer-only")
    else:
        data = MODELS[kind].model_validate(data).model_dump()
        if kind == "currency":
            subject = currency_key(data["league"], data["name"])
        elif kind == "note":
            if not any(
                e["data"]["raw"]["character"]["id"] == subject
                for e in events("snapshot")
            ):
                raise ValueError("Unknown character")
        else:
            subject = str(UUID(subject)) if subject else uid()
    e = dict(
        id=uid(),
        kind=kind,
        subject=subject,
        version=expected + 1,
        at=at or now(),
        source=source,
        data=data,
    )
    if len(canonical(e).encode()) > 8 * 1024 * 1024:
        raise ValueError("Entry too large")
    with connect() as db:
        db.execute("begin immediate")
        current = (
            db.execute(
                "select max(version) from events where kind=? and subject=?",
                (kind, subject),
            ).fetchone()[0]
            or 0
        )
        if current != expected:
            if kind == "snapshot":
                return None
            raise ValueError("Revision changed. Refresh before editing.")
        insert(db, e)
    return e


def status():
    with connect() as db:
        cloud = bool(os.getenv("EXILE_URL"))
        return dict(
            watcher=setting(db, "watcher", "Waiting for watcher"),
            checked=setting(db, "checked"),
            lastImport=setting(db, "imported"),
            cloud=setting(db, "cloud", "Pending") if cloud else "Local only",
            pending=db.execute("select count(*) from events where sent=0").fetchone()[0]
            if cloud
            else 0,
            conflicts=db.execute("select count(*) from conflicts").fetchone()[0],
            synced=setting(db, "synced"),
        )


def _copy_new(src, path):
    # Reserve a new filename. A sqlite context commits but does not close the handle.
    try:
        path.touch(exist_ok=False)
    except FileExistsError as exc:
        raise ValueError("Choose a new backup filename") from exc
    try:
        with closing(sqlite3.connect(path)) as dest:
            src.backup(dest)
    except Exception:
        path.unlink(missing_ok=True)
        raise


def backup(path):
    with connect() as db:
        _copy_new(db, path)


def restore(path):
    if not path.is_file() or DB.exists():
        raise ValueError("Stop Exile and move the existing database aside first")
    HOME.mkdir(parents=True, exist_ok=True)
    if path.suffix.lower() == ".json":
        export = json.loads(path.read_bytes())
        rows = export["events"]
        if not isinstance(rows, list):
            raise ValueError("Expected exported events")
        for e in rows:
            UUID(e["id"])
            datetime.fromisoformat(e["at"])
            if (
                not e["subject"]
                or type(e["version"]) is not int
                or e["version"] < 1
                or e["source"] not in ("pob", "web", "mcp")
            ):
                raise ValueError("Invalid event")
            if e["kind"] == "snapshot":
                result = snapshot(e["data"]["raw"])
                if not result or e["subject"] != result[0]:
                    raise ValueError("Invalid snapshot digest")
            else:
                MODELS[e["kind"]].model_validate(e["data"])
        with connect(":memory:") as db:
            for e in sorted(rows, key=lambda e: e["version"]):
                insert(db, e)
            for conflict in export.get("conflicts", []):
                db.execute(
                    "insert into conflicts values(?,?)",
                    (conflict["id"], canonical(conflict)),
                )
            db.commit()
            _copy_new(db, DB)
        return
    with closing(sqlite3.connect(path)) as src:
        if src.execute("pragma integrity_check").fetchone()[0] != "ok":
            raise ValueError("Corrupt backup")
        src.execute("select id,kind,subject,version,at,data from events limit 1")
        _copy_new(src, DB)
