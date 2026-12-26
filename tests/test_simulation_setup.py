import socket
import sys
import threading
from types import SimpleNamespace

import pytest

from exile import __main__ as cli
from exile import simulations
from exile import store as s
from scripts import architect


def test_retail_install_uses_packaged_pair_without_touching_engine(tmp_path):
    for name in ("Launch.lua", "lua51.dll", "changelog.txt"):
        (tmp_path / name).touch()
    assert simulations.engine_ready(tmp_path)
    wrapper, graphic = architect.headless_sources(tmp_path)
    assert b'dofile("_SimpleGraphic.def.lua")' in wrapper
    assert b"function SetMainObject(" in graphic
    assert not (tmp_path / "HeadlessWrapper.lua").exists()
    assert not (tmp_path / "_SimpleGraphic.def.lua").exists()

    (tmp_path / "HeadlessWrapper.lua").write_bytes(b"source wrapper")
    assert architect.headless_sources(tmp_path) == (wrapper, graphic)
    (tmp_path / "_SimpleGraphic.def.lua").write_bytes(b"source graphics")
    assert architect.headless_sources(tmp_path) == (
        b"source wrapper",
        b"source graphics",
    )
    (tmp_path / "first.run").touch()
    assert not simulations.engine_ready(tmp_path)
    (tmp_path / "first.run").unlink()
    (tmp_path / "lua51.dll").unlink()
    assert not simulations.engine_ready(tmp_path)


def test_busy_port_precedes_server_startup_and_keeps_pid(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "HOME", tmp_path)
    pid = tmp_path / "watcher.pid"
    pid.write_text("1234")
    monkeypatch.setattr(cli.uvicorn, "Server", lambda *_: pytest.fail("server started"))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        with pytest.raises(SystemExit, match="No second companion"):
            cli.serve(None, listener.getsockname()[1])
    assert pid.read_text() == "1234"


def test_worker_only_follows_successful_setup(monkeypatch, tmp_path):
    calls = []
    monkeypatch.setattr(
        sys, "argv", ["exile", "enable-simulations", str(tmp_path), "--worker"]
    )
    monkeypatch.setattr(simulations, "enable", lambda folder: calls.append(folder))
    monkeypatch.setattr(simulations, "foreground", lambda: calls.append("worker"))
    monkeypatch.setattr(cli, "serve", lambda *_: pytest.fail("should not bind a port"))
    cli.main()
    assert calls == [tmp_path, "worker"]

    def failure(_):
        raise SystemExit("setup failed")

    monkeypatch.setattr(simulations, "enable", failure)
    with pytest.raises(SystemExit, match="setup failed"):
        cli.main()
    assert calls == [tmp_path, "worker"]


def test_worker_slot_released_on_exit(tmp_path, monkeypatch):
    held = set()

    def lock(fd, mode, count):
        assert count == 1
        if mode == 1:
            if held:
                raise OSError("busy")
            held.add(fd)
        else:
            held.remove(fd)

    monkeypatch.setattr(s, "HOME", tmp_path)
    monkeypatch.setitem(
        sys.modules, "msvcrt", SimpleNamespace(LK_NBLCK=1, LK_UNLCK=0, locking=lock)
    )
    with simulations.worker_slot() as slot:
        assert slot
        with simulations.worker_slot() as second:
            assert not second
    assert not held


def test_foreground_reports_local_only_after_checking_queue(tmp_path, monkeypatch):
    for name in simulations.REQUIRED:
        (tmp_path / name).touch()
    monkeypatch.setattr(simulations, "configured", lambda: tmp_path)
    stop = threading.Event()
    messages = []

    def claim():
        stop.set()

    monkeypatch.setattr(simulations.jobs, "queue", lambda: SimpleNamespace(claim=claim))
    simulations.poll(stop, messages.append)
    assert len(messages) == 1 and "Local queue only" in messages[0]
