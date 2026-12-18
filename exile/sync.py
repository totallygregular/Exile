import os
import re
import threading
import time
from datetime import datetime

import httpx

from . import credentials, importer
from . import store as s


def reset_identical_download(key, character_id, at):
    """A later download can confirm the same build without a new snapshot.

    An unchanged file on startup or a manual sync retry must leave clicks alone.
    Restrict the reset to the latest snapshot and its original journal revision.
    """
    note = s.latest("note").get(character_id)
    track = note and note["data"].get("passiveTracker")
    if not track or datetime.fromisoformat(at) <= datetime.fromisoformat(note["at"]):
        return False
    latest = next(
        (
            e
            for e in reversed(s.events("snapshot"))
            if e["data"]["raw"]["character"]["id"] == character_id
        ),
        None,
    )
    if not latest or latest["subject"] != key or latest["id"] != track["snapshot"]:
        return False
    try:
        s.save(
            "note",
            character_id,
            {**note["data"], "passiveTracker": None},
            expected=note["version"],
            source="pob",
        )
    except ValueError:
        # An intervening journal edit wins. Do not replace it with an old copy.
        return False
    return True


class Watcher:
    def __init__(self, path=importer.RESPONSE):
        self.path = path
        self.last = None

    def check(self, force=False):
        ok = False
        try:
            stat = self.path.stat()
            mark = (stat.st_size, stat.st_mtime_ns)
            if mark == self.last and not force:
                return
            result, at = importer.read_file(self.path)
            message = "Roster skipped · download one character"
            if result:
                key, data = result
                added = s.save("snapshot", key, data, source="pob", at=at)
                message = "Character imported" if added else "Already up to date"
                if not added and reset_identical_download(
                    key, data["raw"]["character"]["id"], at
                ):
                    message = "Passive tracking reset to import"
                ok = True
            self.last = mark
        except FileNotFoundError:
            message = "Waiting for a PoB2 download"
        except (OSError, ValueError, AttributeError, RecursionError, TypeError):
            message = "Unreadable or incomplete response · retrying"
        with s.connect() as db:
            if s.setting(db, "watcher") != message or force or ok:
                s.put(db, "watcher", message)
                s.put(db, "checked", s.now())
                if ok:
                    s.put(db, "imported", at)


def receive(db, e):
    """A remote winner displaces a competing local branch into a recoverable log."""
    old = db.execute(
        "select * from events where kind=? and subject=? and version=?",
        (e["kind"], e["subject"], e["version"]),
    ).fetchone()
    if old and old["id"] == e["id"]:
        db.execute("update events set sent=1 where id=?", (e["id"],))
        return
    if old:
        params = (e["kind"], e["subject"], e["version"])
        for r in db.execute(
            "select * from events where kind=? and subject=? and version>=?", params
        ):
            if e["kind"] != "snapshot":
                db.execute(
                    "insert or ignore into conflicts values(?,?)",
                    (r["id"], s.canonical(s.decode(r))),
                )
        db.execute(
            "delete from events where kind=? and subject=? and version>=?", params
        )
    s.insert(db, e, 1)


class Cloud:
    def __init__(self):
        self.url = os.environ["EXILE_URL"].rstrip("/")
        if not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", self.url):
            raise ValueError("Use the dedicated project URL")
        self.owner = os.environ["EXILE_OWNER"]
        self.client = httpx.Client(
            base_url=self.url, headers={"apikey": os.environ["EXILE_KEY"]}, timeout=15
        )
        self.expires = 0

    def login(self):
        if time.time() < self.expires:
            return
        auth = (
            self.client.post(
                "/auth/v1/token?grant_type=password",
                json={
                    "email": os.environ["EXILE_EMAIL"],
                    "password": credentials.password(
                        self.url, os.environ["EXILE_EMAIL"]
                    ),
                },
            )
            .raise_for_status()
            .json()
        )
        if auth["user"]["id"] != self.owner:
            raise ValueError("Owner mismatch")
        self.client.headers["Authorization"] = "Bearer " + auth["access_token"]
        self.expires = time.time() + auth["expires_in"] - 120

    def sync(self):
        self.login()
        owners = (
            self.client.get("/rest/v1/exile_owner?select=user_id")
            .raise_for_status()
            .json()
        )
        if owners != [{"user_id": self.owner}]:
            raise ValueError("Owner is not enabled")
        with s.connect() as db:
            identity = self.url + "/" + self.owner
            if s.setting(db, "identity", identity) != identity:
                raise ValueError("Account mismatch")
            s.put(db, "identity", identity)
            cursor = int(s.setting(db, "cursor", "0"))
        while True:
            rows = (
                self.client.get(
                    "/rest/v1/events",
                    params={"seq": f"gt.{cursor}", "order": "seq.asc", "limit": 40},
                )
                .raise_for_status()
                .json()
            )
            if not rows:
                break
            with s.connect() as db:
                db.execute("begin immediate")
                for row in rows:
                    if row.pop("owner_id") != self.owner:
                        raise ValueError("Unexpected owner")
                    cursor = row.pop("seq")
                    receive(db, row)
                s.put(db, "cursor", cursor)
        with s.connect() as db:
            pending = [
                s.decode(x)
                for x in db.execute("select * from events where sent=0 order by rowid")
            ]
        for e in pending:
            resp = self.client.post("/rest/v1/events", json=e)
            if resp.status_code == 409:
                # A concurrent append will be reconciled on the next pull.
                raise ValueError("Concurrent edit")
            resp.raise_for_status()
            with s.connect() as db:
                db.execute("update events set sent=1 where id=?", (e["id"],))
        with s.connect() as db:
            s.put(db, "cloud", "Connected")
            s.put(db, "synced", s.now())


def cloud_loop(retry, stop):
    client = None
    delay = 5
    while not stop.is_set():
        try:
            client = client or Cloud()
            client.sync()
            delay = 15
        except Exception as exc:
            if (
                isinstance(exc, httpx.HTTPStatusError)
                and exc.response.status_code == 401
            ):
                client.expires = 0
            with s.connect() as db:
                s.put(db, "cloud", "Sync paused · check network and owner settings")
            delay = min(delay * 2, 300)
        retry.wait(delay)
        retry.clear()


def start(watcher):
    stop = threading.Event()
    retry = threading.Event()

    def watch():
        while not stop.wait(1):
            watcher.check()

    watcher.check(True)
    threading.Thread(target=watch, daemon=True).start()
    if os.getenv("EXILE_URL"):
        threading.Thread(target=cloud_loop, args=(retry, stop), daemon=True).start()
    return stop, retry
