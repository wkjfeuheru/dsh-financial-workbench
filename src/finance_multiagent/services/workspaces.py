from finance_multiagent.services.access import workspace_scope
import logging
import os
import shutil
from decimal import Decimal, InvalidOperation
from pathlib import Path

from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from finance_multiagent.api.present import workspace_body
from finance_multiagent.db.models import Artifact, File, Plan, TaskRun, Thread, Turn, User, Workspace
from finance_multiagent.db.workspace_names import is_workspace_name_conflict
from finance_multiagent.domain import DomainError
from finance_multiagent.ids import new_uuid
from finance_multiagent.services.access import can_change_root, counts, current_user, occupied_roots, owned_workspace
from finance_multiagent.services.audit import record
from finance_multiagent.services.clock import now
from finance_multiagent.services.paging import decode_cursor, pinned_activity_keyset, slice_page, typed
from finance_multiagent.services.workspace_roots import RootPolicy, default_volume_path, validate_bind_root

LOG = logging.getLogger(__name__)

# FK-safe order: children with RESTRICT first, then parents. High-write tables have no FK
# but are keyed by workspace_id and must go with the workspace.
WORKSPACE_ROW_DELETES = (
    "DELETE FROM approvals WHERE workspace_id = :id",
    "DELETE FROM artifacts WHERE workspace_id = :id",
    "DELETE FROM files WHERE workspace_id = :id",
    "DELETE FROM model_budget_reservations WHERE scope IN (SELECT CAST(id AS text) FROM jobs WHERE workspace_id = :id)",
    "DELETE FROM jobs WHERE workspace_id = :id",
    """DELETE FROM model_budget_reservations
       WHERE task_run_id IN (SELECT id FROM task_runs WHERE workspace_id = :id)
          OR scope IN (SELECT CAST(id AS text) FROM turns WHERE workspace_id = :id)
          OR scope IN (SELECT CAST(id AS text) FROM plans WHERE workspace_id = :id)""",
    "DELETE FROM task_runs WHERE workspace_id = :id",
    "DELETE FROM task_dependencies WHERE plan_id IN (SELECT id FROM plans WHERE workspace_id = :id)",
    "DELETE FROM tasks WHERE workspace_id = :id",
    "DELETE FROM turns WHERE workspace_id = :id",
    "DELETE FROM turn_events WHERE workspace_id = :id",
    "DELETE FROM plan_events WHERE workspace_id = :id",
    "DELETE FROM plans WHERE workspace_id = :id",
    "DELETE FROM threads WHERE workspace_id = :id",
    "DELETE FROM provenance_records WHERE workspace_id = :id",
    "DELETE FROM cost_ledger WHERE workspace_id = :id",
)


def policy_from_env():
    roots = tuple(item.strip() for item in os.getenv("WORKSPACE_BIND_ROOTS", "").split(",") if item.strip())
    return RootPolicy(os.getenv("WORKSPACE_DATA_ROOT", "/workspaces"), roots)


def _limit(raw):
    try:
        value = int(50 if raw is None else raw)
    except (TypeError, ValueError):
        raise DomainError("invalid_argument", "分页参数无效") from None
    if value < 1 or value > 200:
        raise DomainError("invalid_argument", "分页参数无效")
    return value


def _touch(row):
    stamp = now()
    row.last_activity_at = stamp
    row.updated_at = stamp
    row.version += 1
    return stamp


def raise_name_conflict(error):
    if is_workspace_name_conflict(error):
        raise DomainError("conflict", "已存在同名工作区") from error
    raise error


def _commit(session):
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        raise_name_conflict(error)


def _unique_name(session, name, skip=None):
    stmt = select(Workspace.id).where(Workspace.name == name)
    if skip is not None:
        stmt = stmt.where(Workspace.id != skip)
    if session.scalar(stmt):
        raise DomainError("conflict", "已存在同名工作区")


def _bind(session, path, policy, skip=None):
    # Ancestors and descendants can conflict even when their strings differ.
    # Hold one root-claim lock through commit; scan the latest committed claims after acquiring it.
    session.execute(text("SELECT pg_advisory_xact_lock(782512002)"))
    return validate_bind_root(path, policy=policy, occupied=occupied_roots(session, policy, skip=skip))


def present(session, row, owner):
    if owner.id != row.owner_id:
        owner = session.get(User, row.owner_id)
    totals = counts(session, row.id)
    return workspace_body(row, owner, totals, not (totals["threads"] or totals["artifacts"]))


def list_workspaces(session: Session, *, status, q, pinned, cursor, limit):
    user = current_user(session)
    status = status or "active"
    if status not in {"active", "archived"}:
        raise DomainError("invalid_argument", "status 仅支持 active 或 archived")
    limit = _limit(limit)
    stmt = select(Workspace).where(workspace_scope(user), Workspace.status == status)
    if pinned is True:
        stmt = stmt.where(Workspace.pinned.is_(True))
    if q:
        if len(q) < 2:
            raise DomainError("invalid_argument", "搜索词至少 2 个字符")
        stmt = stmt.where(Workspace.name.ilike(f"%{q}%"))
    if cursor:
        parts = decode_cursor(cursor, 3)
        pin, activity, ident = typed(parts[0], "bool"), typed(parts[1], "dt"), typed(parts[2], "uuid")
        stmt = stmt.where(pinned_activity_keyset(pin, activity, ident))
    counters = {}
    for key, model in (("threads", Thread), ("plans", Plan), ("artifacts", Artifact), ("files", File)):
        counter = select(func.count()).select_from(model).where(model.workspace_id == Workspace.id)
        if model is File:
            counter = counter.where(File.removed_at.is_(None))
        counters[key] = counter.correlate(Workspace).scalar_subquery().label(key)
    stmt = stmt.join(User, User.id == Workspace.owner_id).add_columns(User, *counters.values())
    found = session.execute(stmt.order_by(Workspace.pinned.desc(), Workspace.last_activity_at.desc(),
                                           Workspace.id.desc()).limit(limit + 1)).all()
    _, next_cursor = slice_page([r[0] for r in found], limit, ("pinned", "last_activity_at", "id"))
    items = []
    for workspace, owner, *values in found[:limit]:
        totals = dict(zip(counters, values, strict=True))
        items.append(workspace_body(workspace, owner, totals, not (totals["threads"] or totals["artifacts"])))
    return items, next_cursor


def create_workspace(session: Session, payload, request_id):
    user = current_user(session)
    name = (payload.get("name") or "").strip()
    if not name or len(name) > 80:
        raise DomainError("invalid_argument", "工作区名称须为 1–80 个字符")
    _unique_name(session, name)
    policy = policy_from_env()
    ident = new_uuid()
    root_path = payload.get("root_path")
    if root_path:
        root_path = _bind(session, root_path, policy)
    else:
        Path(default_volume_path(policy, ident)).mkdir(parents=True, exist_ok=True)
        root_path = None
    stamp = now()
    row = Workspace(
        id=ident, name=name, goal=(payload.get("goal") or None), tickers=[],
        owner_id=user.id, status="active", pinned=False, last_activity_at=stamp,
        created_at=stamp, updated_at=stamp, version=1, root_path=root_path,
    )
    session.add(row)
    record(session, workspace_id=ident, actor=user, action="workspace.create", target_type="workspace",
           target_id=ident, detail={"name": name, "root_status": "bound" if root_path else "unbound"},
           request_id=request_id)
    _commit(session)
    session.refresh(row)
    return present(session, row, user)


def get_workspace(session: Session, public_id):
    user = current_user(session)
    return present(session, owned_workspace(session, user, public_id), user)


def patch_workspace(session: Session, public_id, payload, match, request_id):
    user = current_user(session)
    row = owned_workspace(session, user, public_id, for_update=True)
    _require_match(row, match)
    if "name" in payload:
        name = (payload.get("name") or "").strip()
        if not name or len(name) > 80:
            raise DomainError("invalid_argument", "工作区名称须为 1–80 个字符")
        _unique_name(session, name, skip=row.id)
        row.name = name
    if "goal" in payload:
        row.goal = payload.get("goal")
    if "pinned" in payload:
        if not isinstance(payload.get("pinned"), bool):
            raise DomainError("validation_failed", "pinned 须为布尔值")
        row.pinned = payload["pinned"]
    warn, limit = row.turn_warn_cny, row.turn_limit_cny
    if "turn_warn_cny" in payload:
        warn = _money(payload["turn_warn_cny"])
    if "turn_limit_cny" in payload:
        limit = _money(payload["turn_limit_cny"])
    if "turn_warn_cny" in payload or "turn_limit_cny" in payload:
        if warn < 0 or limit <= 0 or warn > limit:
            raise DomainError("validation_failed", "须满足 0 ≤ 告警阈值 ≤ 硬停阈值，且硬停大于 0")
        row.turn_warn_cny, row.turn_limit_cny = warn, limit
    _touch(row)
    record(session, workspace_id=row.id, actor=user, action="workspace.update", target_type="workspace",
           target_id=row.id, detail={"fields": sorted(payload)}, request_id=request_id)
    _commit(session)
    session.refresh(row)
    return present(session, row, user)


def archive_workspace(session: Session, public_id, request_id):
    user = current_user(session)
    row = owned_workspace(session, user, public_id, for_update=True)
    if row.status == "archived":
        raise DomainError("conflict", "工作区已归档")
    stamp = _touch(row)
    row.status = "archived"
    row.archived_at = stamp
    record(session, workspace_id=row.id, actor=user, action="workspace.archive", target_type="workspace",
           target_id=row.id, detail={"name": row.name}, request_id=request_id)
    session.commit()
    session.refresh(row)
    return present(session, row, user)


def restore_workspace(session: Session, public_id, request_id):
    user = current_user(session)
    row = owned_workspace(session, user, public_id, for_update=True)
    if row.status != "archived":
        return present(session, row, user)
    _touch(row)
    row.status = "active"
    row.archived_at = None
    record(session, workspace_id=row.id, actor=user, action="workspace.restore", target_type="workspace",
           target_id=row.id, detail={"name": row.name}, request_id=request_id)
    session.commit()
    session.refresh(row)
    return present(session, row, user)


def collect_workspace_purge(session: Session, workspace_id):
    def column(model, attr):
        return list(session.scalars(select(getattr(model, attr)).where(model.workspace_id == workspace_id)).all())

    return {
        "file_uris": [uri for uri in column(File, "storage_uri") if uri],
        "artifact_uris": [uri for uri in column(Artifact, "storage_uri") if uri],
        "thread_ids": column(Thread, "id"),
        "turn_ids": column(Turn, "id"),
        "plan_ids": column(Plan, "id"),
        "run_ids": column(TaskRun, "id"),
    }


def purge_workspace_rows(session: Session, workspace_id):
    for statement in WORKSPACE_ROW_DELETES:
        session.execute(text(statement), {"id": workspace_id})


def _object_key(uri, bucket):
    prefix = "s3://" + bucket + "/"
    text_uri = str(uri)
    if text_uri.startswith(prefix):
        return text_uri[len(prefix):]
    return None


def purge_object_store(workspace_id, uris=(), *, store=None, bucket=None):
    if store is None:
        if not os.getenv("OBJECT_BUCKET"):
            return
        try:
            from finance_multiagent.infrastructure import bucket_name, object_store
            store = object_store()
            bucket = bucket or bucket_name()
        except Exception:
            LOG.warning("object store unavailable during workspace purge", exc_info=True)
            return
    prefixes = [
        f"artifacts/{workspace_id.hex}/",
        f"report-renders/{workspace_id.hex}/",
        f"provenance/{workspace_id.hex}/",
    ]
    for uri in uris:
        key = _object_key(uri, bucket)
        if key:
            prefixes.append(key)
    seen = set()
    for prefix in prefixes:
        if prefix in seen:
            continue
        seen.add(prefix)
        try:
            items = store.list_objects(bucket, prefix=prefix, recursive=True, include_version=True)
        except TypeError:
            items = store.list_objects(bucket, prefix=prefix, recursive=True)
        except Exception:
            LOG.warning("object listing failed for %s", prefix, exc_info=True)
            continue
        for obj in items:
            kwargs = {}
            version = getattr(obj, "version_id", None)
            if version:
                kwargs["version_id"] = version
            try:
                store.remove_object(bucket, obj.object_name, **kwargs)
            except Exception:
                LOG.warning("object remove failed for %s", obj.object_name, exc_info=True)


def purge_checkpoints(thread_ids, run_ids):
    if not os.getenv("POSTGRES_USER"):
        return
    keys = [f"chat:{item}" for item in thread_ids] + [f"task:{item}" for item in run_ids]
    if not keys:
        return
    try:
        import psycopg
        from finance_multiagent.data.secrets import postgres_dsn
        dsn = postgres_dsn()
        separator = "&" if "?" in dsn else "?"
        with psycopg.connect(dsn + separator + "connect_timeout=2", autocommit=True) as connection:
            for table in ("checkpoint_writes", "checkpoint_blobs", "checkpoints"):
                connection.execute(
                    f"DELETE FROM langgraph.{table} WHERE thread_id = ANY(%s) OR thread_id LIKE ANY(%s)",
                    (list(map(str, keys)), [f"chat:{item}:%" for item in thread_ids]),
                )
    except Exception:
        LOG.warning("langgraph checkpoint purge failed", exc_info=True)


def _clear_bound_root(root):
    bound = Path(root)
    store_dir = bound / "memos" / ".store"
    if store_dir.is_dir():
        shutil.rmtree(store_dir, ignore_errors=True)
    threads_dir = bound / "threads"
    if threads_dir.is_dir():
        shutil.rmtree(threads_dir, ignore_errors=True)
    for name in ("memory.md", "agent.md"):
        (bound / name).unlink(missing_ok=True)
        Path(str(bound / name) + ".lock").unlink(missing_ok=True)


def _clear_isolation_volume(policy, workspace_id):
    expected = Path(default_volume_path(policy, workspace_id))
    try:
        resolved = expected.resolve()
        resolved.relative_to(Path(policy.data_root).resolve())
    except (ValueError, OSError):
        return
    if resolved == expected.resolve() and resolved.exists():
        shutil.rmtree(resolved, ignore_errors=True)


def purge_workspace_storage(row, snapshot, *, policy=None, objects=None, checkpoints=None):
    policy = policy or policy_from_env()
    for uri in snapshot.get("file_uris") or ():
        if uri and not str(uri).startswith("s3://"):
            Path(uri).unlink(missing_ok=True)
    if row.root_path:
        _clear_bound_root(row.root_path)
    else:
        _clear_isolation_volume(policy, row.id)
    (objects or purge_object_store)(row.id, snapshot.get("artifact_uris") or ())
    (checkpoints or purge_checkpoints)(snapshot.get("thread_ids") or (), snapshot.get("run_ids") or ())


def delete_workspace(session: Session, public_id, request_id):
    user = current_user(session)
    row = owned_workspace(session, user, public_id, for_update=True)
    if row.status != "archived":
        raise DomainError("conflict", "仅已归档工作区可以删除")
    snapshot = collect_workspace_purge(session, row.id)
    purge_workspace_rows(session, row.id)
    record(
        session, workspace_id=row.id, actor=user, action="workspace.delete",
        target_type="workspace", target_id=row.id,
        detail={
            "name": row.name,
            "threads": len(snapshot["thread_ids"]),
            "plans": len(snapshot["plan_ids"]),
            "files": len(snapshot["file_uris"]),
            "artifacts": len(snapshot["artifact_uris"]),
        },
        request_id=request_id,
    )
    session.delete(row)
    session.commit()
    try:
        purge_workspace_storage(row, snapshot)
    except Exception:
        LOG.exception("workspace storage purge failed: %s", row.id)


def bind_root(session: Session, public_id, root_path, request_id):
    user = current_user(session)
    row = owned_workspace(session, user, public_id, for_update=True)
    if not can_change_root(session, row.id):
        raise DomainError("workspace_root_locked", "已产生会话或产物，不能更换根目录")
    if not root_path:
        raise DomainError("invalid_argument", "root_path 必填")
    row.root_path = _bind(session, root_path, policy_from_env(), skip=row.id)
    _touch(row)
    record(session, workspace_id=row.id, actor=user, action="workspace.root.bind", target_type="workspace",
           target_id=row.id, detail={"root_path": row.root_path}, request_id=request_id)
    session.commit()
    session.refresh(row)
    return present(session, row, user)


def _require_match(row, match):
    if match is None:
        raise DomainError("invalid_argument", "写操作必须携带 If-Match")
    token = str(match).strip().strip('"')
    try:
        version = int(token)
    except ValueError:
        raise DomainError("invalid_argument", "If-Match 必须是版本号") from None
    if version != row.version:
        raise DomainError("stale_version", "资源已被更新，请刷新后重试", {"current_version": row.version})


def _money(raw):
    try:
        value = Decimal(str(raw))
    except (InvalidOperation, TypeError):
        raise DomainError("validation_failed", "金额格式无效") from None
    if not value.is_finite():
        raise DomainError("validation_failed", "金额格式无效")
    return value
