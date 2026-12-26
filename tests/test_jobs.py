import json
import subprocess
import threading
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from exile import jobs, simulations, web
from exile import store as s


@pytest.fixture(autouse=True)
def isolate(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "HOME", tmp_path)
    monkeypatch.setattr(s, "DB", tmp_path / "account.sqlite3")
    monkeypatch.delenv("EXILE_URL", raising=False)
    monkeypatch.setattr(jobs, "_active", None)


def entry():
    return jobs.Submission(character_id="test", league="A", spec={"version": 1})


def test_local_queue_is_durable_scoped_and_does_not_modify_account():
    q = jobs.Offline()
    uid = q.submit(entry())
    assert not q.history("test", "B")
    assert not q.history("new", "A")
    assert "archive" not in q.history("test", "A")[0]
    assert not q.remove(uid)
    job = jobs.Offline().claim()
    assert job["id"] == uid
    assert not q.claim()
    assert q.cancel(uid)
    assert not q.finish(
        job, {"status": "complete", "archive": "XARCH1:stale", "tried": 1}
    )
    assert q.result(uid) is None
    assert q.remove(uid)
    assert not q.history("test", "A")
    assert not s.events()


def test_lease_recovery_and_limit():
    q = jobs.Offline()
    uid = q.submit(entry())
    first = q.claim()
    for attempt in (2, 3, 4):
        with q.db() as db:
            db.execute("update jobs set updated_at='2000-01-01' where id=?", (uid,))
        job = q.claim()
        if attempt < 4:
            assert job["attempt"] == attempt
            assert not q.finish(first, {"status": "failed", "failure": "late"})
        else:
            assert job is None
            assert q.history("test", "A")[0]["status"] == "failed"
    for _ in range(10):
        q.submit(entry())
    with pytest.raises(ValueError):
        q.submit(entry())


def test_worker_uses_only_local_paths_and_no_secrets(monkeypatch, tmp_path):
    q = jobs.Offline()
    uid = q.submit(entry())
    calls = []
    monkeypatch.setenv("EXILE_PASSWORD", "private")
    monkeypatch.setenv("NODE_OPTIONS", "private")
    monkeypatch.setattr(simulations.shutil, "which", lambda _: "node")

    def execute(args, **kw):
        assert "EXILE_PASSWORD" not in kw["env"] and "NODE_OPTIONS" not in kw["env"]
        assert kw["timeout"] <= 420
        calls.append(args)
        if len(calls) == 1:
            assert json.loads(kw["input"]) == entry().spec
            return SimpleNamespace(returncode=0, stdout=b'{"tried":2,"recipe":"local"}')
        assert args[-1] == tmp_path
        path = args[3]
        assert path.read_text() == "local"
        path.with_suffix(".xarch").write_text("XARCH1:result")
        return SimpleNamespace(returncode=0)

    monkeypatch.setattr(subprocess, "run", execute)
    simulations.process(q, q.claim(), tmp_path, threading.Event())
    assert q.result(uid) == "XARCH1:result"
    assert not calls[1][3].exists()
    assert q.history("test", "A")[0]["tried"] == 2


def test_api_guard_rejects_cross_origin_and_malformed(monkeypatch):
    monkeypatch.setattr(web.app.state, "demo", True)
    with TestClient(web.app) as client:
        path = "http://localhost/api/jobs"
        assert client.get(path).status_code == 403
        client.headers["x-exile"] = "1"
        assert (
            client.post(
                path,
                headers={"origin": "https://other.example"},
                json=entry().model_dump(),
            ).status_code
            == 403
        )
        assert (
            client.post(path, json=entry().model_dump() | {"engine": "bad"}).status_code
            == 422
        )
        uid = client.post(path, json=entry().model_dump()).json()
        assert client.get(path + "?character_id=test&league=A").json()[0]["id"] == uid
        assert client.post(path + "/" + uid + "/cancel").json()
        assert client.post(path + "/" + uid + "/remove").json()


def test_linked_worker_checks_identity_and_uses_attempt_condition(monkeypatch):
    url = "https://fixture.supabase.co"
    monkeypatch.setenv("EXILE_URL", url)
    monkeypatch.setenv("EXILE_OWNER", "owner")
    monkeypatch.setenv("EXILE_KEY", "fixture")
    q = jobs.queue()
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(200, json=[{"id": "test", "attempt": 2, "spec": {}}])

    monkeypatch.setattr(q.cloud, "login", lambda: None)
    monkeypatch.setattr(
        q.cloud,
        "client",
        httpx.Client(base_url=url, transport=httpx.MockTransport(handler)),
    )
    with pytest.raises(ValueError):
        q.claim()
    assert not requests
    with s.connect() as db:
        s.put(db, "identity", url + "/owner")
    job = q.claim()
    assert requests[0].url.path == "/rest/v1/rpc/claim_architect_job"
    assert q.finish(job, {"status": "failed", "failure": "Test"})
    last = requests[-1]
    assert last.method == "PATCH"
    assert dict(last.url.params) == {
        "id": "eq.test",
        "attempt": "eq.2",
        "status": "eq.running",
        "select": "id",
    }
