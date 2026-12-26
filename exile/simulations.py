"""Opt-in, single-job companion worker. Executables and paths are chosen locally."""

import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

import httpx

from . import jobs
from . import store as s

ROOT = Path(__file__).resolve().parents[1]
WORKER_ERRORS = (
    OSError,
    ValueError,
    KeyError,
    TypeError,
    httpx.HTTPError,
    sqlite3.Error,
    subprocess.SubprocessError,
    RecursionError,
)
ERRORS = {
    "empty": "No matching candidates. Try fewer requirements or a different main skill.",
    "budget": "No completely priced build fits the budget. Review your estimates.",
    "revision": "Catalogue mismatch. Update the companion and reload the site.",
    "invalid": "Unsupported brief. Check the selected class, skill and point limits.",
}


class SimulationError(Exception):
    pass


def configured():
    if os.getenv("EXILE_POB_ENGINE"):
        return Path(os.environ["EXILE_POB_ENGINE"])
    cfg = s.HOME / "simulation-engine.txt"
    if cfg.is_file():
        return Path(cfg.read_text(encoding="utf8").strip())


def engine_ready(path):
    return (
        path
        and path.is_absolute()
        and all(
            (path / name).is_file()
            for name in (
                "HeadlessWrapper.lua",
                "Launch.lua",
                "lua51.dll",
                "changelog.txt",
            )
        )
    )


def execute(args, timeout, data=None):
    # Do not pass account credentials, shell configuration or the parent's stdin.
    env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {
            "SYSTEMROOT",
            "WINDIR",
            "TEMP",
            "TMP",
            "USERPROFILE",
            "HOME",
            "APPDATA",
            "LOCALAPPDATA",
            "PATH",
            "PROGRAMFILES",
            "PROGRAMFILES(X86)",
            "SYSTEMDRIVE",
        }
    }
    return subprocess.run(
        args,
        check=False,
        input=data if data is not None else b"",
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE if data is not None else subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=timeout,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def simulate(spec, engine):
    raw = s.canonical(spec).encode()
    if len(raw) > 32000:
        raise SimulationError(ERRORS["invalid"])
    node = shutil.which("node")
    if not node:
        raise SimulationError("Install Node 22.18+ on the companion and restart Exile.")
    draft = execute(
        [node, "--experimental-strip-types", ROOT / "scripts/generate-job.ts"], 45, raw
    )
    if draft.returncode:
        raise SimulationError(
            "Generator unavailable. Check Node 22.18+ and run npm.cmd ci in Exile."
        )
    batch = json.loads(draft.stdout)
    if "error" in batch:
        raise SimulationError(ERRORS[batch["error"]])
    # Only the trusted, locally generated recipe reaches PoB. Isolate native crashes.
    with tempfile.TemporaryDirectory(prefix="architect-") as temp:
        recipe = Path(temp) / "local.xsearch"
        recipe.write_text(batch["recipe"], encoding="utf8")
        python = Path(sys.executable)
        if python.name.lower() == "pythonw.exe":
            python = python.with_name("python.exe")
        run = execute(
            [python, "-I", ROOT / "scripts/architect.py", recipe, "--engine", engine],
            420,
        )
        if run.returncode:
            raise SimulationError(
                "PoB2 returned no usable batch. Check the local engine version or try another skill."
            )
        archive = recipe.with_suffix(".xarch").read_text(encoding="ascii")
        if not archive.startswith("XARCH1:") or len(archive) > 1500000:
            raise SimulationError("Invalid PoB2 result. Check the companion.")
        return {"status": "complete", "tried": batch["tried"], "archive": archive}


def process(queue, job, engine, stop):
    try:
        values = simulate(job["spec"], engine)
    except SimulationError as exc:
        values = {"status": "failed", "failure": str(exc)}
    except subprocess.TimeoutExpired:
        values = {
            "status": "failed",
            "failure": "Calculation timed out. Check PoB2 or narrow the brief.",
        }
    except WORKER_ERRORS:
        values = {
            "status": "failed",
            "failure": "Calculation interrupted. Check the local companion setup.",
        }
    for delay in (0, 5, 15, 30, 45):
        if stop.wait(delay):
            return
        try:
            queue.finish(job, values)
            return
        except WORKER_ERRORS:
            # Keep results in memory across brief outages. Longer outages release the lease.
            if stop.is_set():
                return


def run(stop):
    queue = None
    while not stop.is_set():
        try:
            engine = configured()
            if engine_ready(engine) and os.name == "nt":
                queue = queue or jobs.queue()
                job = queue.claim()
                if job:
                    process(queue, job, engine, stop)
                    continue
        except WORKER_ERRORS:
            # The account watcher and sync thread remain independent.
            stop.wait(30)
        stop.wait(15)


def start(stop):
    threading.Thread(target=run, args=(stop,), daemon=True, name="Architect").start()


def enable(engine):
    if os.name != "nt":
        raise SystemExit("Automatic PoB2 calculations require Windows.")
    if not engine:
        try:
            import tkinter as tk
            from tkinter.filedialog import askdirectory
        except ImportError:
            raise SystemExit(
                "Run enable-simulations again with the trusted PoB2 folder as the last argument."
            ) from None
        root = tk.Tk()
        root.withdraw()
        folder = askdirectory(
            title="Select your trusted PoB2 engine folder containing HeadlessWrapper.lua and lua51.dll"
        )
        root.destroy()
        if not folder:
            raise SystemExit("Setup cancelled. No changes made.")
        engine = Path(folder)
    engine = engine.resolve()
    if not engine_ready(engine):
        raise SystemExit(
            "Choose the trusted folder containing HeadlessWrapper.lua, Launch.lua, lua51.dll and changelog.txt."
        )
    if os.getenv("EXILE_POB_ENGINE") and configured() != engine:
        raise SystemExit(
            "EXILE_POB_ENGINE overrides the saved folder. Update that setting first."
        )
    print("Testing a synthetic level 85 build locally. This can take a minute.")
    revision = json.loads((ROOT / "public/architect-1_0.json").read_bytes())["revision"]
    try:
        simulate(
            {
                "version": 1,
                "revision": revision,
                "base": "Sorceress",
                "asc": "Stormweaver",
                "main": "Spark",
                "include": "",
                "exclude": "",
                "links": 4,
                "points": 108,
                "ascPoints": 8,
                "loadout": "Kit",
                "focus": "Balanced",
                "unit": "Divine Orb",
                "budget": "",
                "prices": {},
            },
            engine,
        )
    except SimulationError as exc:
        raise SystemExit(str(exc)) from None
    except WORKER_ERRORS:
        raise SystemExit(
            "Test failed. Check your trusted PoB2 installation and Node 22.18+."
        ) from None
    s.HOME.mkdir(parents=True, exist_ok=True)
    (s.HOME / "simulation-engine.txt").write_text(str(engine), encoding="utf8")
    print("PoB2 test passed. Simulations enabled for the updated Exile companion.")
