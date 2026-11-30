import json
import time

from sqlalchemy import select
from finance_multiagent.agent.runtime import ToolCall, TurnCancelled
from finance_multiagent.agent.tool_events import resolve_id
from finance_multiagent.db.models import Plan, TaskRun
from finance_multiagent.db.orchestration import Bundle, Skill, Workflow
from finance_multiagent.db.session import session_factory
from finance_multiagent.domain import DomainError
from finance_multiagent.ids import decode_id, encode_id
from finance_multiagent.services import plans, pure_calculation
from finance_multiagent.services.idempotency import find_receipt, save_receipt
from finance_multiagent.services.task_graph import digest


def discovery(selected=None):
    def invoke(_args):
        with session_factory()() as session:
            rows = session.scalars(select(Skill).where(Skill.status == "enabled").order_by(Skill.name))
            manifest = []
            for row in rows:
                card = {"name": row.name, "kind": row.kind, "description": row.description,
                        "references": row.references, "allowed_profiles": row.allowed_profiles}
                if row.workflow_name:
                    if selected and selected["name"] == row.name:
                        fingerprint = selected["fingerprint"]
                    else:
                        fingerprint = session.get(Bundle, row.current_bundle_id).fingerprint
                    workflow = session.scalar(select(Workflow).where(
                        Workflow.skill_name == row.name, Workflow.skill_fingerprint == fingerprint))
                    if workflow:
                        card["optional_task_keys"] = workflow.parsed.get("optional_task_ids", [])
                manifest.append(card)
        return json.dumps(manifest, ensure_ascii=False)

    return ToolCall(
        "skill_discover", "发现已启用的研究技能和适用范围", {"type": "object", "properties": {}}, invoke
    )


def recovered_plans(session, turn, should_stop):
    """Reattach side effects committed by an interrupted earlier attempt of this turn."""
    from finance_multiagent.db.models import ApiIdempotency

    receipts = dict(session.execute(select(ApiIdempotency.request_hash, ApiIdempotency.response_json).where(
        ApiIdempotency.actor_id == encode_id("tu", turn.id), ApiIdempotency.path == "internal/plan.create",
    )).all())
    summaries = []
    for ack in receipts.values():
        plan = session.get(Plan, decode_id("pl", ack["plan_id"]))
        if plan is None:
            continue
        detail = {"plan_id": ack["plan_id"], "title": plan.title, "status": plan.status}
        if plan.source == "direct":
            detail["result"] = json.loads(_direct_result(ack["plan_id"], should_stop))
        summaries.append(detail)
    return receipts, summaries


def _plan_submitter(turn, should_stop, recovered, *, calculator=False):
    retry_mode = None
    turn_id = turn.id
    token = getattr(turn, "lease_token", None)
    scope = encode_id("tu", turn_id)
    workspace = encode_id("ws", turn.workspace_id)
    thread = encode_id("th", turn.thread_id)
    binding = turn.skill_binding
    refs = [{"name": binding["name"], "fingerprint": binding["fingerprint"]}] if binding else []
    path = "internal/plan.create"

    def invoke(args):
        nonlocal retry_mode
        if should_stop():
            raise TurnCancelled()
        source = args.get("execution_mode", "direct")
        body = {
            k: v
            for k, v in args.items()
            if k
            in {
                "template",
                "tasks",
                "evaluator_task_key",
                "completion_policy",
                "activated_optional_task_keys",
                "title",
            }
        }
        inputs = dict(args.get("inputs") or {})
        inputs.update({k: args[k] for k in ("ticker", "as_of", "question") if args.get(k)})
        attachments = ((getattr(turn, "input_json", None) or {}).get("attachments") or [])
        if attachments and not calculator:
            inputs["attachments"] = attachments
        body.update(
            workspace_id=workspace,
            origin_thread_id=thread,
            source=source,
            mode_rationale=args.get("mode_rationale"),
            inputs=inputs,
            skill_refs=[] if calculator else refs,
        )
        try:
            if inputs.get("direct_mode") == pure_calculation.MODE and not calculator:
                raise DomainError("execution_mode_forbidden", "用户给定数值的计算请调用 calculator")
            key = resolve_id(tool="plan.create", args=args, turn_id=turn_id)
            fingerprint = digest(args).removeprefix("sha256:")
            with session_factory()() as session:
                if token is not None:
                    from finance_multiagent.services.turn_queue import guard_write

                    guard_write(session, turn, token)
                receipt = find_receipt(session, scope, path, key, fingerprint, durable=True)
                if receipt is not None:
                    ack = receipt.response_json
                else:
                    if retry_mode and source != retry_mode:
                        raise DomainError("execution_mode_forbidden", "请修正原执行模式的参数")
                    ack = (recovered or {}).get(fingerprint)
                    if ack is None:
                        plan = plans.create(session, body, turn_id=turn_id)
                        ack = {"ok": True, "plan_id": encode_id("pl", plan.id), "status": plan.status}
                    save_receipt(session, scope, path, key, fingerprint, 201, ack, durable=True)
                    session.commit()
        except DomainError as exc:
            if exc.code == "direct_task_invalid":
                retry_mode = "direct"
            return json.dumps(
                {"ok": False, "error": exc.code, "message": exc.message, "details": exc.details},
                ensure_ascii=False,
            )
        if source != "direct":
            return json.dumps(ack)
        return _direct_result(ack["plan_id"], should_stop)

    return invoke


def make_calculator_tool(turn, should_stop, *, recovered=None):
    submit = _plan_submitter(turn, should_stop, recovered, calculator=True)

    def invoke(args):
        return submit({"execution_mode": "direct", "mode_rationale": "按用户输入计算",
                       "inputs": {"direct_mode": pure_calculation.MODE, "calculation": args}})

    return ToolCall(
        "calculator", "计算用户本条消息已给出的数值。按运算顺序逐字摘录操作数，包含正负号、百分号和单位。",
        {"type": "object", "additionalProperties": False, "required": ["operation", "values"],
         "properties": {
             "operation": {"type": "string", "enum": list(pure_calculation.OPERATIONS)},
             "values": {"type": "array", "minItems": 2, "maxItems": 64, "items": {"type": "string"}},
         }}, invoke,
    )


def make_plan_tool(turn, should_stop, *, recovered=None):
    return ToolCall(
        "plan_create",
        "创建研究计划。普通取数选 direct，多步独立分工选 delegated，标准研报选 workflow。",
        {
            "type": "object",
            "properties": {
                "execution_mode": {"type": "string", "enum": ["direct", "delegated", "workflow"]},
                "mode_rationale": {"type": "string"},
                "question": {"type": "string"},
                "ticker": {"type": "string"},
                "as_of": {"type": "string"},
                "template": {"type": "string"},
                "evaluator_task_key": {"type": "string"},
                "inputs": {
                    "type": "object",
                    "properties": {
                        "focus": {"type": "string", "description": "整项研究共享的关注重点"},
                    },
                    "additionalProperties": True,
                },
                "tasks": {
                    "type": "array",
                    "items": {"type": "object"},
                    "description": "仅 delegated 填写。direct 和 workflow 必须省略。每项声明 task_key, kind, profile, skill, brief, deps, input_bindings, outputs_spec。验收节点声明 verdict。",
                },
                "activated_optional_task_keys": {"type": "array", "items": {"type": "string"}},
                "completion_policy": {"type": "object"},
            },
            "required": ["execution_mode", "mode_rationale"],
        },
        _plan_submitter(turn, should_stop, recovered),
    )


def _direct_result(public, should_stop):
    plan_id = decode_id("pl", public)
    with session_factory()() as session:
        while True:
            plan = session.get(Plan, plan_id, populate_existing=True)
            if plan.status not in {"planned", "running"}:
                break
            session.commit()
            if should_stop():
                plan = plans.locked(session, plan_id)
                if plan.status in {"planned", "running", "waiting"}:
                    plans.cancel(session, plan, "来源回合取消")
                    session.commit()
                raise TurnCancelled()
            time.sleep(0.25)
        task = plans.task_rows(session, plan)[0]
        run = session.get(TaskRun, task.current_task_run_id) if task.current_task_run_id else None
        ports = (run.output_ports or {}) if run else {}
        ok = plan.status == "succeeded"
        message = (run.error if run else None) or task.last_error
        extra = {}
        if ok and (plan.inputs or {}).get("direct_mode") == pure_calculation.MODE:
            ref = pure_calculation.receipt_reference(ports)
            if run and run.status == "succeeded" and ref:
                extra["calculation_receipt"] = ref
            else:
                ok, message = False, "缺少当前任务已持久化的计算回执"
        return json.dumps(
            {"ok": ok, "plan_id": public, "status": plan.status,
             "summary": ports.get("summary") if ok else None, "message": message, **extra},
            ensure_ascii=False,
        )
