from finance_multiagent.services.access import network_admin, workspace_scope
import asyncio
from datetime import timedelta
import json

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session
from finance_multiagent.api.deps import db_session, request_id
from finance_multiagent.api.present import iso, money, page
from finance_multiagent.api.provenance import listing as sources
from finance_multiagent.db.models import ApiIdempotency, Artifact, CostLedger, Plan, Task, TaskRun, Workspace
from finance_multiagent.db.orchestration import Bundle, PlanEvent, Skill
from finance_multiagent.db.session import session_factory
from finance_multiagent.domain import DomainError
from finance_multiagent.ids import encode_id, new_uuid
from finance_multiagent.services import plans, skills
from finance_multiagent.services.artifact_content import read_artifact
from finance_multiagent.services.access import current_user, owned_workspace, parse_id
from finance_multiagent.services.audit import record
from finance_multiagent.services.clock import now
from finance_multiagent.services.paging import decode_cursor, encode_cursor
from finance_multiagent.services.task_graph import digest, require
from finance_multiagent.services.workspaces import _limit

router = APIRouter(prefix="/api/v1")
DB = Depends(db_session)


def owned(session, plan_id, lock=False):
    ident = parse_id("pl", plan_id)
    p = plans.locked(session, ident) if lock else session.get(Plan, ident)
    require(p, "not_found", "计划不存在")
    owned_workspace(session, current_user(session), encode_id("ws", p.workspace_id))
    return p


def task_view(s, t, history=False):
    view = {
        "id": encode_id("tk", t.id),
        "plan_id": encode_id("pl", t.plan_id),
        "task_key": t.task_key,
        "kind": t.kind,
        "profile": t.profile,
        "status": t.status,
        "waiting_reason": t.waiting_reason,
        "attempts": t.attempts,
        "max_attempts": t.max_attempts,
        "revision_count": t.revision_count,
        "last_error": t.last_error,
        "current_task_run_id": encode_id("tr", t.current_task_run_id) if t.current_task_run_id else None,
        "skill_binding": t.skill_binding,
        "input_ports": list(t.input_bindings),
        "output_ports": list(t.outputs_spec),
        "brief": t.brief,
        "input_bindings": t.input_bindings,
        "outputs_spec": t.outputs_spec,
    }
    if history:
        view["task_runs"] = [
            {
                "id": encode_id("tr", r.id),
                "task_id": view["id"],
                "attempt": r.attempt,
                "status": r.status,
                "resolved_inputs": r.resolved_inputs,
                "input_fingerprint": r.input_fingerprint,
                "skill_binding": r.skill_binding,
                "output_ports": r.output_ports,
                "usage": r.usage_json,
                "tool_surface_hash": r.tool_surface_hash,
                "error": r.error,
                "superseded_by": encode_id("tr", r.superseded_by) if r.superseded_by else None,
                "started_at": iso(r.started_at),
                "ended_at": iso(r.ended_at),
            }
            for r in s.scalars(select(TaskRun).where(TaskRun.task_id == t.id).order_by(TaskRun.attempt.desc()))
        ]
    return view


def plan_view(s, p, detail=False):
    rows = plans.task_rows(s, p)
    summary = {
        k: 0 for k in ("pending", "ready", "running", "retrying", "succeeded", "failed", "waiting", "cancelled")
    }
    for t in rows:
        summary[t.status.lower()] += 1
    cost, tokens = s.execute(
        select(
            func.sum(CostLedger.cost_cny), func.sum(CostLedger.prompt_tokens + CostLedger.completion_tokens)
        ).where(CostLedger.plan_id == p.id)
    ).one()
    view = {
        "id": encode_id("pl", p.id),
        "workspace_id": encode_id("ws", p.workspace_id),
        "source": p.source,
        "origin_thread_id": encode_id("th", p.origin_thread_id) if p.origin_thread_id else None,
        "mode_rationale": p.mode_rationale,
        "status": p.status,
        "waiting_reason": p.waiting_reason,
        "title": p.title,
        "pause_requested": p.pause_requested,
        "ticker": p.inputs.get("ticker"),
        "posture": p.posture,
        "posture_reason": p.posture_reason,
        "inputs": p.inputs,
        "plan_version": p.plan_version,
        "completion_policy": p.completion_policy,
        "completion_verdict": p.completion_verdict,
        "task_summary": {"total": len(rows), **summary},
        "cost_cny": money(cost or 0),
        "tokens": tokens or 0,
        "created_by": p.created_by,
        "started_at": iso(p.started_at),
        "ended_at": iso(p.ended_at),
        "created_at": iso(p.created_at),
        "updated_at": iso(p.updated_at),
    }
    if detail:
        from .approvals import brief
        from ..db.approvals import Approval

        approvals = [
            brief(approval, hash_value)
            for approval, hash_value in s.execute(
                select(Approval, Artifact.sha256).join(Artifact, Artifact.id == Approval.artifact_id)
                .where(Approval.plan_id == p.id, Approval.superseded_by.is_(None))
                .order_by(Approval.created_at.desc(), Approval.id.desc())
            )
        ]
        view.update(
            tasks=[task_view(s, t) for t in rows],
            dependencies=[
                {"from_task_id": encode_id("tk", e.from_task_id), "to_task_id": encode_id("tk", e.to_task_id)}
                for e in plans.edges(s, p)
            ],
            evaluator_task_id=encode_id("tk", p.evaluator_task_id) if p.evaluator_task_id else None,
            template=p.template_name,
            template_snapshot_hash=p.template_snapshot_hash,
            activated_optional_task_keys=p.activated_optional_task_keys,
            approvals=approvals,
            pending_approvals=[a for a in approvals if a["status"] == "pending" and not a["overdue"]],
        )
    return view


def paginate(s, query, key, cursor, limit, view, descending=False):
    limit = _limit(limit)
    if cursor:
        val = decode_cursor(cursor, 1)[0]
        if key.key == "id":
            from uuid import UUID

            try:
                val = UUID(val)
            except ValueError as exc:
                raise DomainError("invalid_argument", "无效分页游标") from exc
        elif key.key == "version":
            try:
                val = int(val)
            except ValueError as exc:
                raise DomainError("invalid_argument", "无效版本游标") from exc
        query = query.where(key < val if descending else key > val)
    rows = list(s.scalars(query.order_by(key.desc() if descending else key).limit(limit + 1)))
    return page(
        [view(x) for x in rows[:limit]],
        encode_cursor([getattr(rows[limit - 1], key.key)]) if len(rows) > limit else None,
    )


@router.post("/plans", status_code=201)
def create(
    request: Request, body: dict, key: str | None = Header(None, alias="Idempotency-Key"), s: Session = DB
):
    actor = encode_id("us", current_user(s).id)
    if key:
        s.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"), {"key": actor + "/plans/" + key}
        )
        old = s.scalar(
            select(ApiIdempotency).where(
                ApiIdempotency.path == "/plans", ApiIdempotency.actor_id == actor, ApiIdempotency.key == key
            )
        )
        if old:
            require(
                old.request_hash == digest(body).removeprefix("sha256:"),
                "idempotency_conflict",
                "幂等键对应不同请求",
            )
            return old.response_json
    p = plans.create(s, body)
    result = plan_view(s, p)
    if key:
        s.add(
            ApiIdempotency(
                id=new_uuid(),
                actor_id=actor,
                path="/plans",
                key=key,
                request_hash=digest(body).removeprefix("sha256:"),
                response_status=201,
                response_json=result,
                expires_at=now() + timedelta(hours=24),
            )
        )
    audit(s, p, "create", request)
    s.commit()
    return result


def audit(s, p, action, request, detail=None):
    record(
        s,
        workspace_id=p.workspace_id,
        actor=current_user(s),
        action="plan." + action,
        target_type="plan",
        target_id=p.id,
        detail=detail or {},
        request_id=request_id(request),
    )


@router.get("/plans")
@router.get("/workspaces/{workspace_id}/plans")
def listing(
    workspace_id: str | None = None,
    status: str | None = None,
    source: str | None = None,
    ticker: str | None = None,
    q: str | None = None,
    waiting_reason: str | None = None,
    cursor: str | None = None,
    limit: int = 50,
    s: Session = DB,
):
    user = current_user(s)
    query = select(Plan).join(Workspace, Workspace.id == Plan.workspace_id).where(workspace_scope(user))
    if workspace_id:
        query = query.where(Plan.workspace_id == owned_workspace(s, user, workspace_id).id)
    if status:
        query = query.where(Plan.status.in_(status.split(",")))
    if source:
        query = query.where(Plan.source == source)
    if ticker:
        query = query.where(Plan.inputs["ticker"].astext == ticker)
    if waiting_reason:
        query = query.where(Plan.waiting_reason == waiting_reason)
    if q:
        conditions = [Plan.title.ilike("%" + q + "%"), Plan.inputs["ticker"].astext.ilike("%" + q + "%")]
        if q.startswith("pl_"):
            try:
                conditions.append(Plan.id == parse_id("pl", q))
            except DomainError:
                pass
        query = query.where(or_(*conditions))
    return paginate(s, query, Plan.id, cursor, limit, lambda p: plan_view(s, p), True)


@router.get("/plans/{plan_id}")
def detail(plan_id: str, s: Session = DB):
    return plan_view(s, owned(s, plan_id), True)


@router.get("/tasks/{task_id}")
def task(task_id: str, s: Session = DB):
    t = s.get(Task, parse_id("tk", task_id))
    require(t, "not_found", "任务不存在")
    owned(s, encode_id("pl", t.plan_id))
    return task_view(s, t, True)


@router.get("/plans/{plan_id}/events")
def events(plan_id: str, request: Request, last: str = Header("0", alias="Last-Event-ID"), s: Session = DB):
    ident = owned(s, plan_id).id
    try:
        start = int(last)
    except ValueError as exc:
        raise DomainError("invalid_argument", "无效事件游标") from exc
    s.rollback()

    def batch(cursor):
        with session_factory()() as db:
            return list(
                db.scalars(
                    select(PlanEvent)
                    .where(PlanEvent.plan_id == ident, PlanEvent.seq > cursor)
                    .order_by(PlanEvent.seq)
                    .limit(200)
                )
            )

    async def stream():
        cursor = start
        import time

        heartbeat = time.monotonic()
        while not await request.is_disconnected():
            for row in await asyncio.to_thread(batch, cursor):
                cursor = row.seq
                yield (
                    f"id: {cursor}\nevent: {row.type}\ndata: "
                    + json.dumps({**row.payload, "seq": cursor}, ensure_ascii=False)
                    + "\n\n"
                )
            if time.monotonic() - heartbeat >= 15:
                yield ": heartbeat\n\n"
                heartbeat = time.monotonic()
            await asyncio.sleep(0.4)

    from ..services.auth import session_stream
    return StreamingResponse(
        session_stream(request, stream()),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
    )


@router.post("/plans/{plan_id}/pause", status_code=202)
def pause(plan_id: str, request: Request, s: Session = DB):
    p = owned(s, plan_id, True)
    require(
        p.status in {"planned", "running"} or p.waiting_reason == "paused",
        "plan_state_invalid",
        "计划当前不可暂停",
    )
    p.pause_requested = True
    if not any(t.status == "RUNNING" for t in plans.task_rows(s, p)):
        p.status, p.waiting_reason = "waiting", "paused"
    plans.event(s, p, "plan.pause_requested")
    audit(s, p, "pause", request)
    s.commit()
    return plan_view(s, p)


@router.post("/plans/{plan_id}/resume", status_code=202)
def resume(plan_id: str, request: Request, s: Session = DB):
    p = owned(s, plan_id, True)
    require(p.pause_requested and p.status in {"waiting", "running"}, "plan_not_paused", "计划没有暂停")
    p.pause_requested, p.status, p.waiting_reason = False, "planned", None
    plans.event(s, p, "plan.resumed")
    audit(s, p, "resume", request)
    s.commit()
    return plan_view(s, p)


@router.post("/plans/{plan_id}/cancel")
def cancel(plan_id: str, request: Request, body: dict | None = None, s: Session = DB):
    p = owned(s, plan_id, True)
    reason = (body or {}).get("reason")
    plans.cancel(s, p, reason)
    audit(s, p, "cancel", request, {"reason": reason})
    s.commit()
    return plan_view(s, p)


@router.post("/plans/{plan_id}/append-research", status_code=202)
def append(plan_id: str, request: Request, body: dict, s: Session = DB):
    p = owned(s, plan_id, True)
    plans.append_research(s, p, body)
    audit(s, p, "append", request)
    s.commit()
    return plan_view(s, p, True)


def member(s, p, task_id):
    t = s.get(Task, parse_id("tk", task_id))
    require(t and t.plan_id == p.id, "not_found", "任务不属于该计划")
    return t


@router.post("/plans/{plan_id}/tasks/{task_id}/retry", status_code=202)
def retry(plan_id: str, task_id: str, request: Request, s: Session = DB):
    p = owned(s, plan_id, True)
    t = member(s, p, task_id)
    require(p.status != "cancelled" and t.status == "FAILED", "task_not_failed", "仅失败任务可重试")
    require(t.attempts < t.max_attempts, "attempt_limit_reached", "已达尝试上限")
    t.status, t.last_error, t.ended_at = "READY", None, None
    p.status, p.waiting_reason, p.ended_at = "planned", None, None
    plans.event(s, p, "task.retry_requested", {"task_id": task_id})
    audit(s, p, "retry", request)
    s.commit()
    return task_view(s, t, True)


@router.post("/plans/{plan_id}/tasks/{task_id}/revise", status_code=202)
def revise(plan_id: str, task_id: str, request: Request, body: dict, s: Session = DB):
    p = owned(s, plan_id, True)
    result = plans.revise(s, p, member(s, p, task_id), body)
    audit(s, p, "revise", request, result)
    s.commit()
    return result


@router.post("/plans/{plan_id}/tasks/{task_id}/degrade", status_code=202)
def degrade(plan_id: str, task_id: str, request: Request, body: dict | None=None, s: Session=DB):
    from ..services.auth import account_mode
    from ..services.access import network_admin
    require(account_mode() and network_admin(current_user(s)), "forbidden", "仅已认证管理员可降级")
    plan = owned(s,plan_id,True)
    task = member(s,plan,task_id)
    reason=(body or {}).get("reason")
    require(isinstance(reason,str) and reason.strip(),"invalid_argument","需要降级理由")
    run=s.get(TaskRun,task.current_task_run_id) if task.current_task_run_id else None
    require(plan.status=="waiting" and plan.template_name=="report_comment" and "review" in plan.activated_optional_task_keys
            and task.task_key=="review" and task.status=="WAITING" and task.last_error=="review_runtime_failed"
            and task.attempts>=task.max_attempts and run and run.status=="failed" and not run.output_ports,
            "optional_task_degrade_denied","仅技术失败且耗尽重试的可选审核可降级")
    task.status,task.last_error,task.waiting_reason="CANCELLED","optional_task_degrade",None
    plan.status,plan.waiting_reason="running",None
    fields={"task_id":task_id,"reason":reason.strip()}
    record(s,workspace_id=plan.workspace_id,actor=current_user(s),action="optional_task_degrade",
           target_type="task",target_id=task.id,detail=fields,request_id=request_id(request))
    plans.event(s,plan,"task.cancelled",fields)
    s.commit()
    return plan_view(s,plan,True)


@router.get("/plans/{plan_id}/provenance")
def plan_sources(
    plan_id: str,
    task_run_id: str | None = None,
    source: str | None = None,
    cursor: str | None = None,
    limit: int = 50,
    s: Session = DB,
):
    owned(s, plan_id)
    return sources(
        session=s, plan_id=plan_id, task_run_id=task_run_id, source=source, cursor=cursor, limit=limit
    )


def report_fields(s, row):
    from ..db.approvals import Approval
    from ..services.reports import FINAL
    from ..services.report_workflow import report_metadata

    if row.kind not in {"draft", "report_json", *FINAL}:
        return {}
    run = s.get(TaskRun, row.task_run_id)
    ports = ((run.resolved_inputs or {}).get("ports") or {}) if run else {}
    sub = ((run.output_ports or {}).get("submitted") if run else None) or ports.get("submitted")
    if not (
        isinstance(sub, dict)
        and isinstance(sub.get("draft"), dict)
        and isinstance(sub.get("report_json"), dict)
    ):
        return {"exportable": False}
    draft_id = parse_id("art", sub["draft"]["artifact_id"])
    a = s.scalar(
        select(Approval).where(Approval.artifact_id == draft_id).order_by(Approval.created_at.desc()).limit(1)
    )
    render = s.scalar(select(Task).where(Task.plan_id == row.plan_id, Task.task_key == "render"))
    rendered = None
    if a and a.status == "approved" and not a.superseded_by and render and render.status == "SUCCEEDED":
        rr = s.get(TaskRun, render.current_task_run_id)
        rr_ports = ((rr.resolved_inputs or {}).get("ports") or {}) if rr else {}
        if rr and rr.status == "succeeded" and rr_ports.get("submitted") == sub:
            rendered = rr.output_ports
    plan = s.get(Plan, row.plan_id)
    metadata = report_metadata(s, plan, sub) if plan is not None else {
        "title": None, "ticker": None, "as_of": None,
    }
    return {
        **metadata,
        "approval_id": encode_id("apr", a.id) if a else None,
        "approval_status": a.status if a else None,
        "compiled_artifact_id": sub["report_json"]["artifact_id"],
        "exportable": bool(rendered and row.is_current),
        "final_artifacts": rendered or {},
    }


def assert_exportable(s, row, download):
    from ..services.reports import FINAL

    if row.kind in FINAL or (download and row.kind in {"draft", "report_json"}):
        require(report_fields(s, row).get("exportable"), "artifact_not_exportable", "此版本尚未获批并完成渲染")


def audit_export(s, row, request):
    record(
        s,
        workspace_id=row.workspace_id,
        actor=current_user(s),
        action="artifact.export",
        target_type="artifact",
        target_id=row.id,
        detail={"version": row.version, "sha256": row.sha256},
        request_id=request_id(request),
    )


def artifact_view(row):
    return {
        "id": encode_id("art", row.id),
        "workspace_id": encode_id("ws", row.workspace_id),
        "plan_id": encode_id("pl", row.plan_id) if row.plan_id else None,
        "task_id": encode_id("tk", row.task_id) if row.task_id else None,
        "logical_id": row.logical_id,
        "kind": row.kind,
        "version": row.version,
        "is_current": row.is_current,
        "mime": row.mime,
        "size_bytes": row.size_bytes,
        "sha256": row.sha256,
        "created_at": iso(row.created_at),
    }


@router.get("/plans/{plan_id}/artifacts")
@router.get("/workspaces/{workspace_id}/artifacts")
@router.get("/artifacts")
def artifacts(
    is_current: bool | None = None,
    plan_id: str | None = None,
    workspace_id: str | None = None,
    kind: str | None = None,
    cursor: str | None = None,
    limit: int = 50,
    s: Session = DB,
):
    query = (
        select(Artifact)
        .join(Workspace, Workspace.id == Artifact.workspace_id)
        .where(workspace_scope(current_user(s)))
    )
    if plan_id:
        query = query.where(Artifact.plan_id == owned(s, plan_id).id)
    if workspace_id:
        query = query.where(Artifact.workspace_id == owned_workspace(s, current_user(s), workspace_id).id)
    if kind:
        query = query.where(Artifact.kind == kind)
    if is_current is not None:
        query = query.where(Artifact.is_current == is_current)
    return paginate(
        s, query, Artifact.id, cursor, limit, lambda a: {**artifact_view(a), **report_fields(s, a)}, True
    )


def owned_artifact(s, public):
    row = s.get(Artifact, parse_id("art", public))
    require(row, "not_found", "产物不存在")
    user = current_user(s)
    if row.kind in {"draft","report_json"}:
        from ..db.approvals import Approval
        assigned = select(Approval.id).join(Artifact,Artifact.id==Approval.artifact_id).where(
            Approval.assignee_id==user.id,Artifact.task_run_id==row.task_run_id,Artifact.plan_id==row.plan_id)
        if s.scalar(assigned.limit(1)):
            return row
    owned_workspace(s,user,encode_id("ws",row.workspace_id))
    return row


@router.get("/artifacts/{artifact_id}")
def artifact(artifact_id: str, s: Session = DB):
    row = owned_artifact(s, artifact_id)
    return {**artifact_view(row), **report_fields(s, row)}


@router.get("/artifacts/{artifact_id}/versions")
def artifact_versions(artifact_id: str, cursor: str | None = None, limit: int = 50, s: Session = DB):
    row = owned_artifact(s, artifact_id)
    query = select(Artifact).where(
        Artifact.workspace_id == row.workspace_id, Artifact.logical_id == row.logical_id
    )
    user=current_user(s)
    workspace=s.get(Workspace,row.workspace_id)
    if workspace.owner_id!=user.id and not network_admin(user):
        from ..db.approvals import Approval
        query=query.where(Artifact.id.in_(select(Approval.artifact_id).where(Approval.assignee_id==user.id)))
    return paginate(s, query, Artifact.version, cursor, limit, artifact_view, True)


@router.get("/artifacts/{artifact_id}/content")
def artifact_content(artifact_id: str, request: Request, download: bool = False, s: Session = DB):
    row = owned_artifact(s, artifact_id)
    assert_exportable(s, row, download)
    raw = read_artifact(row)
    headers = {}
    if download:
        suffix = {
            "draft": "md",
            "final_md": "md",
            "final_docx": "docx",
            "final_pdf": "pdf",
            "report_json": "json",
        }.get(row.kind, "bin")
        headers["Content-Disposition"] = f'attachment; filename="{row.kind}-v{row.version}.{suffix}"'
        audit_export(s, row, request)
        s.commit()
    return Response(
        raw,
        media_type=row.mime,
        headers={
            **headers,
            "ETag": f'"sha256:{row.sha256}"',
            "X-Artifact-Id": artifact_id,
            "X-Artifact-Version": str(row.version),
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox",
        },
    )


def card(s, row):
    b = s.get(Bundle, row.current_bundle_id)
    return {
        "name": row.name,
        "kind": row.kind,
        "description": row.description,
        "status": row.status,
        "adapter": row.adapter,
        "workflow_name": row.workflow_name,
        "stage": "P0",
        "source": "builtin",
        "user_selectable": row.user_selectable,
        "allowed_profiles": row.allowed_profiles,
        "required_capabilities": row.required_capabilities,
        "references": row.references,
        "version": b.version,
        "fingerprint": b.fingerprint,
    }


def version_view(b):
    return {
        "name": b.name,
        "kind": b.kind,
        "version": b.version,
        "fingerprint": b.fingerprint,
        "manifest_hash": b.manifest_hash,
        "created_at": iso(b.created_at),
        "status": b.status,
        "files": [{"path": p, "sha256": h} for p, h in b.manifest["files"].items()],
    }


@router.get("/skills")
def catalog(
    user_selectable: bool | None = None,
    kind: str | None = None,
    stage: str | None = None,
    cursor: str | None = None,
    limit: int = 50,
    s: Session = DB,
):
    current_user(s)
    query = select(Skill)
    if kind:
        query = query.where(Skill.kind == kind)
    if user_selectable is not None:
        query = query.where(Skill.user_selectable == user_selectable, Skill.status == "enabled")
    if stage and stage != "P0":
        return page([])
    return paginate(s, query, Skill.name, cursor, limit, lambda r: card(s, r))


@router.get("/skills/{name}")
def skill(name: str, s: Session = DB):
    current_user(s)
    row = skills.find(s, name)
    result = card(s, row)
    result["versions_summary"] = [
        {"version": b.version, "fingerprint": b.fingerprint, "status": b.status}
        for b in s.scalars(select(Bundle).where(Bundle.name == name).order_by(Bundle.id.desc()))
    ]
    return result


@router.patch("/skills/{name}")
def toggle(name: str, body: dict, s: Session = DB):
    require(current_user(s).role == "admin", "forbidden", "需要管理员权限")
    require(body.get("status") in {"enabled", "disabled"}, "invalid_argument", "无效的技能状态")
    row = skills.find(s, name)
    row.status = body["status"]
    s.commit()
    return card(s, row)


@router.get("/skills/{name}/versions")
def versions(name: str, cursor: str | None = None, limit: int = 50, s: Session = DB):
    current_user(s)
    skills.find(s, name)
    return paginate(s, select(Bundle).where(Bundle.name == name), Bundle.id, cursor, limit, version_view, True)


@router.get("/skills/{name}/versions/{fingerprint}")
def version(name: str, fingerprint: str, s: Session = DB):
    current_user(s)
    return version_view(skills.resolve(s, name, fingerprint=fingerprint)[1])


@router.get("/skills/{name}/versions/{fingerprint}/files/{path:path}")
def file(name: str, fingerprint: str, path: str, s: Session = DB):
    current_user(s)
    b = skills.resolve(s, name, fingerprint=fingerprint)[1]
    return Response(skills.read_file(b, path), media_type="application/octet-stream")
