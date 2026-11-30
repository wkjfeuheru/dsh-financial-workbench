from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest

from finance_multiagent.domain import DomainError
from finance_multiagent.ids import encode_id
from finance_multiagent.services import workspaces
from finance_multiagent.services.workspace_roots import RootPolicy


def _archived(tmp_path=None, bound=False):
    ident = uuid4()
    root = None
    if bound and tmp_path is not None:
        root = str(tmp_path / "bound")
        Path(root).mkdir()
    return SimpleNamespace(
        id=ident, name="旧研究", status="archived", root_path=root, owner_id=uuid4(),
    )


def test_delete_route_is_registered():
    from finance_multiagent.api.workspaces import router

    found = [
        route for route in router.routes
        if getattr(route, "path", None) == "/api/v1/workspaces/{ws_id}"
        and "DELETE" in getattr(route, "methods", set())
    ]
    assert found, "archived workspaces need DELETE /api/v1/workspaces/{ws_id}"


def test_delete_rejects_active_workspace(monkeypatch):
    session = Mock()
    row = SimpleNamespace(id=uuid4(), status="active", name="在研", root_path=None)
    monkeypatch.setattr(workspaces, "current_user", lambda _: SimpleNamespace(id=uuid4(), role="member"))
    monkeypatch.setattr(workspaces, "owned_workspace", lambda *args, **kwargs: row)
    with pytest.raises(DomainError) as caught:
        workspaces.delete_workspace(session, encode_id("ws", row.id), "req")
    assert caught.value.code == "conflict"
    session.delete.assert_not_called()
    session.commit.assert_not_called()


def test_delete_archived_clears_rows_then_storage(monkeypatch, tmp_path):
    session = Mock()
    row = _archived()
    actor = SimpleNamespace(id=uuid4(), role="member")
    snapshot = {
        "file_uris": [str(tmp_path / "blob")],
        "artifact_uris": ["s3://bucket/artifacts/x.json"],
        "thread_ids": [uuid4()],
        "turn_ids": [uuid4()],
        "plan_ids": [uuid4()],
        "run_ids": [uuid4()],
    }
    purged = {}
    monkeypatch.setattr(workspaces, "current_user", lambda _: actor)
    monkeypatch.setattr(workspaces, "owned_workspace", lambda *args, **kwargs: row)
    monkeypatch.setattr(workspaces, "collect_workspace_purge", lambda *_: snapshot)
    monkeypatch.setattr(workspaces, "record", lambda *args, **kwargs: None)
    monkeypatch.setattr(
        workspaces, "purge_workspace_storage",
        lambda workspace, collected, **kwargs: purged.update(workspace=workspace, collected=collected),
    )

    workspaces.delete_workspace(session, encode_id("ws", row.id), "req-1")

    session.execute.assert_called()
    session.delete.assert_called_once_with(row)
    session.commit.assert_called_once()
    assert purged["workspace"] is row
    assert purged["collected"] == snapshot
    sql = " ".join(str(call.args[0]) for call in session.execute.call_args_list)
    for table in (
        "approvals", "artifacts", "files", "jobs", "task_runs", "task_dependencies",
        "tasks", "turns", "turn_events", "plan_events", "plans", "threads",
        "provenance_records", "cost_ledger",
    ):
        assert table in sql


def test_purge_storage_removes_isolation_volume_and_blobs(tmp_path):
    ident = uuid4()
    policy = RootPolicy(str(tmp_path / "workspaces"), ())
    volume = Path(policy.data_root) / str(ident)
    (volume / "threads" / "th_demo").mkdir(parents=True)
    (volume / "memory.md").write_text("偏好", encoding="utf-8")
    blob = volume / "memos" / ".store" / "file-1"
    blob.parent.mkdir(parents=True)
    blob.write_bytes(b"note")
    leftover = tmp_path / "other-workspace" / "keep.txt"
    leftover.parent.mkdir()
    leftover.write_text("keep", encoding="utf-8")
    row = SimpleNamespace(id=ident, root_path=None)
    workspaces.purge_workspace_storage(
        row,
        {"file_uris": [str(blob)], "artifact_uris": []},
        policy=policy,
        objects=lambda *args, **kwargs: None,
        checkpoints=lambda *args, **kwargs: None,
    )
    assert not volume.exists()
    assert leftover.read_text(encoding="utf-8") == "keep"


def test_purge_storage_bound_root_keeps_user_files(tmp_path):
    ident = uuid4()
    bound = tmp_path / "research-folder"
    store = bound / "memos" / ".store"
    store.mkdir(parents=True)
    blob = store / "file-1"
    blob.write_bytes(b"copied")
    (bound / "threads" / "th_demo").mkdir(parents=True)
    (bound / "threads" / "th_demo" / "scratchpad.md").write_text("会话草稿", encoding="utf-8")
    (bound / "memory.md").write_text("工作区记忆", encoding="utf-8")
    original = bound / "年报.pdf"
    original.write_bytes(b"%PDF")
    row = SimpleNamespace(id=ident, root_path=str(bound))
    workspaces.purge_workspace_storage(
        row,
        {"file_uris": [str(blob)], "artifact_uris": []},
        policy=RootPolicy(str(tmp_path / "workspaces"), ()),
        objects=lambda *args, **kwargs: None,
        checkpoints=lambda *args, **kwargs: None,
    )
    assert original.read_bytes() == b"%PDF"
    assert not blob.exists()
    assert not (bound / "threads").exists()
    assert not (bound / "memory.md").exists()
    assert not store.exists()


def test_purge_object_store_removes_workspace_prefixes():
    ident = uuid4()
    removed = []

    class Store:
        def list_objects(self, bucket, prefix=None, recursive=False, include_version=False):
            assert include_version
            name = prefix if prefix and not prefix.endswith("/") else (prefix or "") + "a.json"
            return [SimpleNamespace(object_name=name, version_id="v1")]

        def remove_object(self, bucket, name, version_id=None):
            removed.append((name, version_id))

    workspaces.purge_object_store(ident, ["s3://finance-artifacts/extra/one.json"], store=Store(), bucket="finance-artifacts")
    names = {name for name, _ in removed}
    assert any(name.startswith(f"artifacts/{ident.hex}/") for name in names)
    assert any(name.startswith(f"report-renders/{ident.hex}/") for name in names)
    assert any(name.startswith(f"provenance/{ident.hex}/") for name in names)
    assert ("extra/one.json", "v1") in removed or "extra/one.json" in names
