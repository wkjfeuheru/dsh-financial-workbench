from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from finance_multiagent.agent import tiers
from finance_multiagent.api.deps import db_session
from finance_multiagent.api.present import iso, money
from finance_multiagent.db.models import CostLedger, Workspace
from finance_multiagent.services.access import workspace_scope
from finance_multiagent.domain import DomainError
from finance_multiagent.ids import encode_id
from finance_multiagent.services.access import current_user, owned_workspace
from finance_multiagent.services.budget import unknown_summary

router = APIRouter(prefix="/api/v1")


@router.get("/settings/models")
def models(session: Session = Depends(db_session)):
    current_user(session)
    return tiers()


@router.get("/cost")
def cost(session: Session = Depends(db_session), workspace_id: str | None = None, group_by: str = "tier",
         start: str | None = Query(default=None, alias="from"), end: str | None = Query(default=None, alias="to")):
    user = current_user(session)
    if group_by not in {"tier", "plan", "workspace"}:
        raise DomainError("invalid_argument", "group_by 仅支持 tier、plan 或 workspace")
    finish = _parse(end) if end else datetime.now(timezone.utc)
    begin = _parse(start) if start else finish - timedelta(days=30)
    if begin >= finish:
        raise DomainError("invalid_argument", "结束时间须晚于开始时间")
    stmt = select(CostLedger).join(Workspace, Workspace.id == CostLedger.workspace_id).where(
        workspace_scope(user), CostLedger.created_at >= begin, CostLedger.created_at < finish)
    if workspace_id:
        stmt = stmt.where(CostLedger.workspace_id == owned_workspace(session, user, workspace_id).id)
    rows = session.scalars(stmt).all()
    buckets = {}
    for row in rows:
        if group_by == "tier":
            key = row.model_tier or "unknown"
        elif group_by == "plan":
            key = encode_id("pl", row.plan_id) if row.plan_id else "none"
        else:
            key = encode_id("ws", row.workspace_id)
        bucket = buckets.setdefault(key, {"key": key, "prompt_tokens": 0, "completion_tokens": 0, "cost": 0, "model_calls": 0})
        bucket["prompt_tokens"] += row.prompt_tokens or 0
        bucket["completion_tokens"] += row.completion_tokens or 0
        bucket["cost"] += row.cost_cny or 0
        bucket["model_calls"] += 1
    groups = [{
        "key": item["key"], "prompt_tokens": item["prompt_tokens"], "completion_tokens": item["completion_tokens"],
        "cost_cny": money(item["cost"]), "model_calls": item["model_calls"],
    } for item in buckets.values()]
    total = {
        "prompt_tokens": sum(item["prompt_tokens"] for item in groups),
        "completion_tokens": sum(item["completion_tokens"] for item in groups),
        "cost_cny": money(sum(item["cost"] for item in buckets.values())),
        "model_calls": sum(item["model_calls"] for item in groups),
    }
    unknown = unknown_summary(session, user)
    return {
        "group_by": group_by,
        "groups": groups,
        "total": total,
        "unknown": {**unknown, "cost_cny": money(unknown["cost_cny"])},
        "from": iso(begin),
        "to": iso(finish),
    }


def _parse(value):
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise DomainError("invalid_argument", "时间区间格式无效") from error
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
