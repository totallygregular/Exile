import asyncio
import json
import os
import sys

import httpx
import pytest
from fastapi.testclient import TestClient
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from exile import importer as imp
from exile import store as s
from exile import sync, web
from exile.fixtures import doc

RAW = "Item Class: Jewels\nRarity: Rare\nCold Heart\nSapphire\n--------\nQuality: +20%\nSockets: R R\n--------\nRequirements:\nLevel: 12\n--------\n+8 to maximum Mana\n--------\nCorrupted"


@pytest.fixture(autouse=True)
def isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "HOME", tmp_path)
    monkeypatch.setattr(s, "DB", tmp_path / "account.sqlite3")
    monkeypatch.setenv("EXILE_HOME", str(tmp_path))
    monkeypatch.delenv("EXILE_URL", raising=False)


def imported(d):
    key, data = imp.snapshot(d)
    return s.save("snapshot", key, data, source="pob")


def test_campaign_journal_revisions():
    imported(doc())
    key = "test-Vaelith"
    first = s.save("note", key, {"notes": "Keep this", "goals": ["Test"]})
    before = first["data"]
    s.save("note", key, {**before, "campaign": ["1-beira"]}, expected=1)
    with pytest.raises(ValueError):
        s.save("note", key, before, expected=1)
    assert s.latest("note")[key]["data"] == {**before, "campaign": ["1-beira"]}
    with pytest.raises(ValueError):
        s.save("note", "unknown", {"campaign": ["1-beira"]})


def test_passive_tracker_reimport_and_journal(tmp_path):
    f = tmp_path / "response"
    watch = sync.Watcher(f)
    key = "test-Vaelith"
    f.write_text(json.dumps(doc()))
    watch.check()
    snap = s.events("snapshot")[0]
    track = {"snapshot": snap["id"], "toggled": [4, 11578]}
    journal = {"goals": ["Keep goal"], "notes": "Keep text", "campaign": ["1-beira"]}
    note = s.save("note", key, {**journal, "passiveTracker": track})
    watch.check(True)
    assert s.latest("note")[key]["data"]["passiveTracker"] == track
    assert s.events("snapshot") == [snap]
    with pytest.raises(ValueError):
        s.save(
            "note",
            key,
            {"passiveTracker": {"snapshot": snap["id"], "toggled": [False]}},
            expected=1,
        )
    # Make the PoB response newer than the clicks, while keeping its contents identical.
    newer = f.stat().st_mtime + 60
    os.utime(f, (newer, newer))
    watch.check()
    latest = s.latest("note")[key]
    assert latest["version"] == note["version"] + 1
    assert latest["data"] == {**journal, "passiveTracker": None}
    assert s.events("snapshot") == [snap]
    watch.check(True)
    assert len(s.events("note")) == 2


def test_private():
    if not imp.RESPONSE.exists():
        pytest.skip("Private PoB2 not on this machine")
    result, at = imp.read_file(imp.RESPONSE)
    if not result:
        pytest.skip("Latest response is a list")
    key, data = result
    assert data["raw"] == json.loads(imp.RESPONSE.read_bytes())
    assert s.save("snapshot", key, data, source="pob", at=at)
    assert not imported(data["raw"])
    assert len(s.events()) == 1


def test_partial(tmp_path):
    f = tmp_path / "response"
    watch = sync.Watcher(f)
    for bad in [
        "",
        "{",
        "[]",
        '{"characters":[{}]}',
        '{"character":{}}',
        json.dumps(doc(level=0)),
    ]:
        f.write_text(bad)
        watch.check()
    assert s.events() == []
    f.write_text(json.dumps(doc()))
    watch.check()
    watch.check(True)
    assert len(s.events()) == 1
    s.save("item", "", {"raw": RAW, "league": "Standard"})
    f.write_text(json.dumps(doc(level=96)))
    watch.check()
    assert len(s.events("snapshot")) == 2
    assert s.events("item")[0]["data"]["raw"] == RAW
    assert s.status()["lastImport"]


def test_item_backup(tmp_path, monkeypatch):
    item = imp.parse_item(RAW)
    assert (
        item["base"] == "Sapphire"
        and item["corrupted"]
        and item["properties"]["Level"] == "12"
    )
    assert item["properties"]["Sockets"] == "R R" and item["modifiers"] == [
        "+8 to maximum Mana"
    ]
    with pytest.raises(ValueError):
        imp.parse_item("bare")
    e = s.save("item", "", {"raw": RAW, "league": "A"})
    with pytest.raises(ValueError):
        s.save("item", e["subject"], e["data"], 0)
    archive = tmp_path / "backup"
    s.backup(archive)
    with pytest.raises(ValueError):
        s.restore(archive)
    monkeypatch.setattr(s, "DB", tmp_path / "restored")
    s.restore(archive)
    assert s.events() == [e]
    archive.unlink()
    s.DB.unlink()


def test_web(monkeypatch):
    monkeypatch.setitem(web.app.state._state, "demo", True)
    with TestClient(web.app, base_url="http://localhost") as client:
        assert client.get("/api/account").status_code == 403
        client.headers["x-exile"] = "1"
        assert (
            client.get("/api/account", headers={"host": "example.org"}).status_code
            == 400
        )
        assert (
            client.get(
                "/api/account", headers={"origin": "https://example.org"}
            ).status_code
            == 403
        )
        assert client.get("/api/account").json()["events"] == []
        edit = {
            "kind": "currency",
            "expected": 0,
            "data": {"name": "Orb", "league": "A", "amount": 3, "reason": "trade"},
        }
        assert client.post("/api/save", json=edit).status_code == 200
        assert client.post("/api/save", json=edit).status_code == 409
        assert (
            client.post("/api/save", json={**edit, "kind": "snapshot"}).status_code
            == 422
        )


def test_web_export(tmp_path, monkeypatch):
    imported(doc())
    s.save("item", "", dict(league="A", raw=RAW))
    archive = tmp_path / "account.json"
    export = web.account()
    assert "events" not in web.account(export["marker"])
    archive.write_text(json.dumps(export))
    monkeypatch.setattr(s, "DB", tmp_path / "restored")
    broken = tmp_path / "duplicate.json"
    broken.write_text(json.dumps({"events": export["events"] * 2}))
    with pytest.raises(s.sqlite3.IntegrityError):
        s.restore(broken)
    assert not s.DB.exists()
    s.restore(archive)
    assert s.events() == export["events"]


def test_cloud_offline_and_competing_edit(monkeypatch):
    for k, v in dict(
        URL="https://test.supabase.co",
        OWNER="one",
        KEY="sb_publishable_example",
        EMAIL="test",
        PASSWORD="fixture",
    ).items():
        monkeypatch.setenv("EXILE_" + k, v)
    f = sync.Cloud()
    remote = []
    online = False

    def server(r):
        if not online:
            raise httpx.ConnectError("offline")
        if r.url.path.startswith("/auth"):
            return httpx.Response(
                200,
                json={
                    "user": {"id": "one"},
                    "access_token": "fixture",
                    "expires_in": 3600,
                },
            )
        if r.url.path.endswith("exile_owner"):
            return httpx.Response(200, json=[{"user_id": "one"}])
        assert r.headers["Authorization"] == "Bearer fixture"
        if r.method == "POST":
            remote.append(
                dict(json.loads(r.content), seq=len(remote) + 1, owner_id="one")
            )
            return httpx.Response(201)
        return httpx.Response(
            200, json=remote[int(r.url.params["seq"].split(".")[1]) :]
        )

    f.client = httpx.Client(base_url=f.url, transport=httpx.MockTransport(server))
    imported(doc())
    with pytest.raises(httpx.ConnectError):
        f.sync()
    assert s.status()["pending"] == 1
    online = True
    f.sync()
    f.sync()
    assert len(remote) == 1 and s.status()["pending"] == 0
    item = s.save("item", "", dict(raw=RAW, league="A"))
    remote.append(
        {
            **item,
            "id": s.uid(),
            "owner_id": "one",
            "seq": 2,
            "data": {**item["data"], "location": "elsewhere"},
        }
    )
    f.sync()
    assert (
        s.status()["conflicts"] == 1
        and s.events("item")[0]["data"]["location"] == "elsewhere"
    )


def test_mcp(tmp_path, monkeypatch):
    bridge = tmp_path / "upstream"
    bridge.mkdir()
    (bridge / "client.py").write_text("""
class PoBClient:
    @classmethod
    def find_bridge(cls, timeout):
        return cls()

    def _send_command(self, command):
        assert command == "context"
        return {"name": "Test Tree", "file": "private.xml"}

    def get_output(self, fields):
        assert "Life" in fields
        return {"Life": 1300}
""")
    monkeypatch.setenv("EXILE_POB_BRIDGE", str(tmp_path))
    a = imported(doc(level=90))
    b = imported(doc())
    s.save("note", "test-Vaelith", dict(goals=["Better wand"]))

    async def run():
        params = StdioServerParameters(
            command=sys.executable,
            args=["-m", "exile.mcp_server"],
            env={**os.environ, "EXILE_HOME": str(s.HOME)},
        )
        async with stdio_client(params) as streams, ClientSession(*streams) as client:
            info = await client.initialize()
            assert info.serverInfo.name == "exile-account"
            tools = {t.name for t in (await client.list_tools()).tools}
            called = set()

            async def call(tool, fail=False, **args):
                called.add(tool)
                reply = await client.call_tool(tool, args)
                assert reply.isError == fail, (tool, reply.content)
                if not fail:
                    v = reply.structuredContent
                    return v.get("result", v)

            assert len(await call("list_characters")) == 1
            for name in (
                "get_character",
                "get_character_equipment",
                "get_character_skills",
                "get_character_passives",
                "get_character_history",
                "get_build_goals",
            ):
                assert await call(name, character="Vaelith")
            assert (
                await call(
                    "compare_snapshots",
                    character="Vaelith",
                    before=a["id"],
                    after=b["id"],
                )
            )["level"] == [90, 92]
            args = dict(
                league="A", name="Orb", reason="trade", amount=9, expected_version=0
            )
            await call("update_currency", **args)
            await call("update_currency", True, **args)
            await call(
                "update_currency", True, **{**args, "amount": -2, "expected_version": 1}
            )
            assert (await call("get_currency"))[0]["amount"] == 9
            id = (await call("add_stash_item", league="A", raw=RAW))["id"]
            await call("reserve_item", item_id=id, target="Vaelith", expected_version=1)
            await call(
                "update_stash_item", item_id=id, location="A1", expected_version=2
            )
            assert (await call("get_item", item_id=id))["state"] == "Reserved"
            assert (await call("search_stash", query="cold"))[0]["location"] == "A1"
            pid = (
                await call(
                    "save_build_plan",
                    plan={"league": "A", "name": "Spark"},
                    expected_version=0,
                )
            )["id"]
            assert (await call("get_build_plan", plan_id=pid))["name"] == "Spark"
            assert len(await call("list_build_plans")) == 1
            await call("get_sync_status")
            simulation = await call("get_pob_simulation")
            assert simulation["context"] == {"name": "Test Tree"}
            assert simulation["output"] == {"Life": 1300}
            assert tools == called

    asyncio.run(run())


def test_field_journal_validation_and_restore(tmp_path, monkeypatch):
    imported(doc())
    key = "test-Vaelith"
    run = dict(
        id="31dc0492-2086-45a1-b8a7-75c732623e7f",
        league="Dawn of Ash",
        snapshot="fixture",
        at="2026-01-01T12:00:00.000Z",
        setup="One",
        skill="Spark",
        encounter="Boss",
        course="First",
        mapSeconds=None,
        bossSeconds=30,
        deaths=0,
        enjoyment=4,
        dps=123.4,
        hit=None,
        traits=["Movement"],
        comment="Test",
    )
    for edit in (
        {"bossSeconds": None},
        {"deaths": -1},
        {"enjoyment": 0},
        {"hit": float("nan")},
    ):
        with pytest.raises(ValueError):
            s.save("note", key, {"fieldRuns": [{**run, **edit}]})
    saved = s.save("note", key, dict(fieldRuns=[run], notes="Keep", campaign=["step"]))
    with pytest.raises(ValueError):
        s.save("note", key, dict(fieldRuns=[]), expected=0)
    archive = tmp_path / "runs.json"
    archive.write_text(json.dumps(web.account()))
    monkeypatch.setattr(s, "DB", tmp_path / "restored")
    s.restore(archive)
    assert s.latest("note")[key] == saved
