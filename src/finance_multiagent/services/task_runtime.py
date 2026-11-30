"""Execute a claimed task with its frozen inputs and restricted tool surface."""

from functools import partial
import fnmatch
import json
from pathlib import Path
from uuid import uuid4
import re
import time

import httpx
from sqlalchemy import select
from finance_multiagent.agent.runtime import ToolCall, run_agent
from finance_multiagent.data.registry import McpRegistry, failure_record, _insert_provenance
from finance_multiagent.data.surface import classify_tool
from finance_multiagent.db.models import Connector
from finance_multiagent.db.models import ProvenanceRecord
from finance_multiagent.db.orchestration import PlanEvent
from finance_multiagent.domain import DomainError
from finance_multiagent.ids import decode_id, encode_id
from finance_multiagent.services import skills
from finance_multiagent.services.budget import ModelBudget
from finance_multiagent.services.clock import now
from finance_multiagent.services.task_graph import capabilities, digest, effective_tools, require

REGISTRY = McpRegistry()


def surface(session, task):
    available = []
    schemas = {}
    for connector in session.scalars(select(Connector).where(Connector.enabled.is_(True))):
        for spec in connector.discovered_tools or []:
            if spec["name"] in connector.enabled_tools:
                view = classify_tool(connector.name, spec["name"])
                available.append(view)
                schemas[view.qualified_name] = spec
    required = task.skill_binding["required_capabilities"] if task.skill_binding else None
    tools = effective_tools(task.profile, task.tool_grant, available, required)
    return [(v, schemas[v.qualified_name]) for v in tools]


def sandbox(workspace, run, binding, bundle, code, upstream_data, plan_inputs, output_dir):
    root = Path("/staging") / workspace.hex
    data = root / "data" / run.id.hex
    data.mkdir(parents=True, exist_ok=True)
    (data / "inputs.json").write_text(
        json.dumps({**run.resolved_inputs, "plan_inputs": plan_inputs, "artifacts": upstream_data}, ensure_ascii=False), encoding="utf8"
    )
    directory = root / "skills"
    directory.mkdir(exist_ok=True)
    if binding:
        from finance_multiagent.services import modeling

        for item in modeling.materialize_items(bundle, binding):
            path = directory / run.id.hex / item
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(skills.read_file(bundle, item))
    prefixed = (
        "import os\n"
        "os.makedirs(os.environ.get('RC_OUTPUT_DIR', '/workspace/output'), exist_ok=True)\n"
        + code
    )
    env = {
        "FM_SKILLS_DIR": f"/mnt/skills/{run.id.hex}",
        "PYTHONPATH": f"/mnt/skills/{run.id.hex}/scripts",
        "RC_OUTPUT_DIR": f"/workspace/{output_dir}",
    }
    with httpx.Client(transport=httpx.HTTPTransport(uds="/broker/service.sock"), timeout=135) as client:
        try:
            res = client.post(
                "http://sandbox/execute",
                json={"workspace": str(workspace), "code": prefixed, "env": env},
            )
            res.raise_for_status()
        except httpx.HTTPError as exc:
            raise DomainError("sandbox_unavailable", "沙箱执行服务不可用", retryable=True) from exc
        return res.json()


def builtin_allowed(task, cap, tool):
    return cap in capabilities(task.profile, task.tool_grant) and not any(
        (fnmatch.fnmatchcase(tool, pattern) or fnmatch.fnmatchcase(tool.replace(".", "_"), pattern))
        for pattern in (task.tool_grant or {}).get("deny", [])
    )


def can_run_python(task, plan_source):
    eligible = task.profile in {"domain-research", "financial-analysis"} or (
        task.profile == "leader" and plan_source == "direct"
    )
    return eligible and builtin_allowed(task, "compute", "py.exec")


def tool_hash(task, specs, plan_source):
    builtins = []
    if task.skill_binding and builtin_allowed(task, "skill", "load_skill"):
        builtins.append("load_skill")
    if task.profile != "review" and builtin_allowed(task, "artifact", "artifact.write"):
        builtins.append("artifact.write")
    if can_run_python(task, plan_source):
        builtins.append("py.exec")
    if (
        task.task_key in {"fin_analyze", "valuation"}
        and task.profile == "financial-analysis"
        and builtin_allowed(task, "compute", "evidence.record")
    ):
        builtins.append("evidence.record")
    if specs or builtin_allowed(task, "artifact", "artifact.write"):
        builtins.append("provenance_read")
    return digest(
        {
            "builtins": sorted(builtins),
            "mcp": sorted((v.qualified_name, digest(s["input_schema"])) for v, s in specs),
        }
    )


def is_artifact_reference(value):
    return isinstance(value, dict) and value.keys() == {"artifact_id", "version", "content_hash"}


def valuation_observed(upstream):
    analysis = upstream.get("analysis")
    if isinstance(analysis, dict):
        facts = analysis.get("source_facts")
        if facts:
            return facts
    return upstream.get("facts") or []


def finalize_ports(plan, task, ports, upstream, report_facts, report_evidence, bundle, sandbox_results):
    if task.task_key == "fetch":
        require(report_facts, "upstream_unavailable", "未获得标的可核验数值")
        ports["evidence"] = list(report_evidence.values())
    if task.task_key == "fin_analyze":
        ports["analysis"] = {"summary": ports["analysis"], "source_facts": upstream.get("facts") or []}
    if task.task_key == "valuation":
        from finance_multiagent.services import modeling

        if builtin_allowed(task, "compute", "evidence.record"):
            calculated, valuation_model = modeling.compose_valuation(
                valuation_observed(upstream), inputs=dict(plan.inputs or {}),
                bundle=bundle, sandbox_results=sandbox_results,
            )
            report_facts.update({item["fact_id"]: item for item in calculated})
            ports["model_artifact"] = valuation_model
        else:
            ports["model_artifact"] = {"fact_ids": [], "limitations": ["当前任务未获计算授权"]}
    if "facts" in task.outputs_spec:
        ports["facts"] = list(report_facts.values())
    return ports


def execute(session, plan, task, run, stop, emit):
    require(task.kind == "agent", "workflow_tool_unavailable", "此内部处理器在第五阶段接入")
    granted = surface(session, task)
    require(
        tool_hash(task, granted, plan.source) == run.tool_surface_hash,
        "input_fingerprint_mismatch",
        "工具授权在派发后发生变化",
    )
    if (task.brief or {}).get("direct_mode") == "pure_calculation" and plan.source == "direct":
        from finance_multiagent.services import pure_calculation

        require(can_run_python(task, plan.source), "tool_grant_invalid", "纯计算需要沙箱计算授权")
        return pure_calculation.execute(plan, task, run, stop, sandbox)
    prompt_parts = [
        f"当前角色 {task.profile}。只完成本任务。",
        task.brief.get("objective", task.task_key),
        json.dumps(
            {"inputs": plan.inputs, "ports": run.resolved_inputs, "brief": task.brief}, ensure_ascii=False
        ),
    ]
    from finance_multiagent.db.models import Artifact
    from finance_multiagent.services.artifact_content import read_artifact

    calculation_refs = set()
    upstream_data = {}
    for port, value in run.resolved_inputs["ports"].items():
        if is_artifact_reference(value):
            row = session.get(Artifact, decode_id("art", value["artifact_id"]))
            require(
                row
                and row.workspace_id == plan.workspace_id
                and row.plan_id == plan.id
                and value.get("version") == row.version
                and value.get("content_hash") == "sha256:" + row.sha256,
                "input_fingerprint_mismatch",
                "上游产物身份不匹配",
            )
            upstream_data[port] = json.loads(read_artifact(row))
            # Report workflow facts are constructed by the runtime from registered inputs.
            if plan.source == "workflow" and row.kind == "facts" and isinstance(upstream_data[port], list):
                derived = {f["fact_id"] for f in upstream_data[port] if f.get("operation")}
                if derived:
                    calculation_refs.update(derived)
                    calculation_refs.add(f"art:{value['artifact_id']}#{value['version']}")
    if upstream_data:
        prompt_parts.append("已校验的输入产物内容：" + json.dumps(upstream_data, ensure_ascii=False))
    workflow = plan.source == "workflow" and plan.template_name == "report_comment"
    report_facts, report_evidence = {}, {}
    sandbox_results = []
    tools = []
    if workflow:
        from . import report_evidence as evidence_service

        prompt_parts.append(evidence_service.instructions(task.task_key))
        if task.task_key == "review":
            from .report_workflow import bound_material, value as read_value, verify_pair

            submitted = run.resolved_inputs["ports"]["submitted"]
            _, review_doc = verify_pair(session, plan, submitted)
            facts, evidence, _ = bound_material(session, plan.id, submitted)
            model = (
                read_value(session, plan.id, submitted["model_artifact"])
                if submitted.get("model_artifact")
                else None
            )
            prompt_parts.append("本次冻结的报告：" + review_doc["markdown"])
            prompt_parts.append(
                "独立核对下列冻结材料的原始字段、单位、期间、公式及财务解读。发现矛盾时指出具体字段与来源。"
                "每条 finding 须包含至少一个目标任务、端口或章节，并提供非空 evidence_refs。"
                "引用只能使用材料中实际提供的 fact_id、request_id，或在报告缺证时引用冻结草稿编号。"
                "评级依据错误对研究结论的实际影响。区分数值差异、单位错误和显示精度；举出可由证据复算的差异。"
                "区分已披露基本每股收益与自行估算；未获其他来源时，不能用记忆中的市场数字裁决。"
                + json.dumps(
                    {
                        "facts": facts,
                        "evidence": evidence,
                        "model": model,
                        "draft_artifact_id": submitted["draft"]["artifact_id"],
                        "income_statement_schema": {
                            "source": evidence_service.INCOME_SCHEMA,
                            "fields": {
                                key: evidence_service.METRICS[key]
                                for key in sorted(evidence_service.INCOME_METRICS | {"basic_eps"})
                            },
                            "operating_expenses": "营业总成本",
                        },
                    },
                    ensure_ascii=False,
                )
            )
        if task.task_key in {"fin_analyze", "valuation"} and builtin_allowed(
            task, "compute", "evidence.record"
        ):
            if task.task_key == "valuation":
                calculated, _ = evidence_service.annual_multiple(valuation_observed(upstream_data))
            else:
                calculated = evidence_service.statement_ratios(upstream_data["facts"])
            report_facts.update({f["fact_id"]: f for f in calculated})
            prompt_parts.append(
                "系统以同口径事实执行并记录以下财务公式，分析需使用其权威名称与输入顺序："
                + json.dumps(calculated, ensure_ascii=False)
            )
            if calculated:

                def recorded(args):
                    return json.dumps(
                        report_facts.get(args["metric"], {"error": "未绑定该指标"}), ensure_ascii=False
                    )

                tools.append(
                    ToolCall(
                        "evidence_record",
                        "核对公式、分子、分母和已记录结果",
                        {
                            "type": "object",
                            "properties": {"metric": {"type": "string", "enum": list(report_facts)}},
                            "required": ["metric"],
                        },
                        recorded,
                    )
                )
    origin = session.scalar(
        select(PlanEvent).where(PlanEvent.plan_id == plan.id, PlanEvent.type == "plan.created")
    )
    public_turn = (origin.payload or {}).get("origin_turn_id") if origin else None
    turn_id = decode_id("tu", public_turn) if public_turn else None
    budget = ModelBudget(plan.workspace_id, task.profile, turn_id=turn_id, plan_id=plan.id, task_run_id=run.id)
    binding = dict(task.skill_binding or {})
    bundle = None
    if binding:
        require(builtin_allowed(task, "skill", "load_skill"), "skill_load_denied", "此任务未获授权加载绑定技能")
        _, bundle = skills.resolve(session, binding["name"], fingerprint=binding["fingerprint"])
        prompt_parts.append(skills.read_file(bundle, "SKILL.md").decode("utf-8-sig"))
        binding.update(skill_md_hash=bundle.manifest["files"]["SKILL.md"], loaded_references=[])

        def load_ref(args):
            if args.get("bundle") and args["bundle"] != binding["name"]:
                return json.dumps(
                    {
                        "error": "skill_cross_bundle_forbidden",
                        "message": "不能加载外包。请把建议写入 supplemental_task_suggestions。",
                        "bundle": args["bundle"],
                    },
                    ensure_ascii=False,
                )
            require(
                args.get("bundle", binding["name"]) == binding["name"],
                "skill_cross_bundle_forbidden",
                "只可加载当前技能",
            )
            ref = args["reference"]
            path = "references/" + ref + ".md"
            require(path in bundle.manifest["files"], "skill_selection_invalid", "未知参考文件")
            loaded = binding["loaded_references"]
            if not any(r["name"] == ref for r in loaded):
                require(
                    len(loaded) < binding["reference_budget"],
                    "skill_reference_budget_exceeded",
                    "参考文件预算已满",
                )
                loaded.append({"name": ref, "path": path, "sha256": bundle.manifest["files"][path]})
            return skills.read_file(bundle, path).decode("utf-8-sig")

        for ref in binding["pinned_references"]:
            prompt_parts.append(load_ref({"reference": ref}))
        references = [
            key.removeprefix("references/").removesuffix(".md")
            for key in bundle.manifest["files"]
            if key.startswith("references/") and key.endswith(".md")
        ]

        def request_reference(args):
            try:
                return load_ref(args)
            except DomainError as exc:
                return json.dumps(
                    {"error": exc.code, "message": exc.message, "available": references}, ensure_ascii=False
                )

        tools.append(
            ToolCall(
                "load_skill",
                "读取当前绑定技能的包内参考文件",
                {
                    "type": "object",
                    "properties": {
                        "bundle": {"type": "string"},
                        "reference": {"type": "string", "enum": references},
                    },
                    "required": ["reference"],
                },
                request_reference,
            )
        )

    written = {}
    if task.profile != "review" and builtin_allowed(task, "artifact", "artifact.write"):
        from finance_multiagent.services.task_artifacts import collect

        def write_file(args):
            try:
                name, kind, mime, raw = collect(plan.workspace_id, args)
            except DomainError as exc:
                return json.dumps({"error": exc.code, "message": exc.message}, ensure_ascii=False)
            require(
                len(written) < 16 and sum(len(v[2]) for v in written.values()) + len(raw) <= 20 * 1024 * 1024,
                "payload_too_large",
                "本次尝试的产物预算已满",
            )
            written[name] = (kind, mime, raw)
            return json.dumps({"name": name, "sha256": skills.sha(raw), "size_bytes": len(raw)})

        tools.append(
            ToolCall(
                "artifact_write",
                "保存已生成的文件或正文；成功完成任务后提交版本",
                {
                    "type": "object",
                    "properties": {
                        k: {"type": "string"} for k in ["name", "kind", "mime", "sandbox_file", "content"]
                    },
                    "required": ["name"],
                },
                write_file,
            )
        )
    if can_run_python(task, plan.source):
        prompt_parts.append(f"可使用 py_exec 运行 Python；只读输入文件 /mnt/data/{run.id.hex}/inputs.json。")

        ran = {}

        def run_python(args):
            from finance_multiagent.agent.tool_events import call_fields, result_fields, resolve_id
            from finance_multiagent.services import modeling

            ident = resolve_id(tool="py.exec", args=args, turn_id=turn_id, task_run_id=run.id)
            if ident in ran:
                return ran[ident]
            emit(
                "tool.call",
                call_fields(tool="py.exec", agent=task.profile, args=args, turn_id=turn_id, task_run_id=run.id),
            )
            output_dir = f"output/{run.id.hex}/{uuid4().hex}"
            result = sandbox(plan.workspace_id, run, binding, bundle, args["code"], upstream_data, plan.inputs, output_dir)
            receipt = {}
            if result.get("exit_code") == 0:
                result = {**result, "output_directory": output_dir}
                doc = modeling.fetch_result_json(plan.workspace_id, output_dir)
                if doc:
                    sandbox_results.append(doc)
                    result["result_json"] = doc
                if (doc and doc["metrics"]) or str(result.get("stdout") or "").strip():
                    receipt = {
                        "calculation_ref": f"calc:{encode_id('tr', run.id)}:{ident}",
                        "input_fingerprint": run.input_fingerprint,
                        "result_hash": digest({"stdout": result.get("stdout"), "result_json": doc}),
                    }
                    calculation_refs.add(receipt["calculation_ref"])
                    result.update(receipt)
            emit(
                "tool.result",
                result_fields(
                    tool="py.exec",
                    agent=task.profile,
                    status="ok" if result.get("exit_code") == 0 else "error",
                    args=args,
                    turn_id=turn_id,
                    task_run_id=run.id,
                    duration_ms=result.get("duration_ms"),
                    extra=receipt,
                    result_summary=str(result.get("stderr") or result.get("stdout") or "")[:500],
                ),
            )
            payload = json.dumps(result, ensure_ascii=False)
            ran[ident] = payload
            return payload

        tools.append(
            ToolCall(
                "py_exec",
                "在禁网沙箱计算。成功时返回 calculation_ref；引用计算结果时同时说明实际输入、来源与口径。",
                {"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"]},
                run_python,
                emits_own_result=True,
            )
        )

    def mcp(view, args):
        # A model may request several tools in parallel; each callback owns its transaction.
        from ..db.session import session_factory

        with session_factory()() as connection:
            return call_mcp(connection, view, args)

    def call_mcp(session, view, args):
        from finance_multiagent.agent.tool_events import call_fields, result_fields, resolve_id
        from finance_multiagent.services.memory import workspace_root as volume_root

        ident = resolve_id(tool=view.qualified_name, args=args, turn_id=turn_id, task_run_id=run.id)
        emit(
            "tool.call",
            call_fields(
                tool=view.qualified_name, agent=task.profile, args=args, turn_id=turn_id, task_run_id=run.id
            ),
        )
        started = time.monotonic()
        try:
            result = REGISTRY.call(
                session,
                connector_name=view.server_id,
                original_name=view.original_name,
                params=args,
                workspace_id=plan.workspace_id,
                turn_id=turn_id,
                plan_id=plan.id,
                task_run_id=run.id,
                agent=task.profile,
                thread_id=plan.origin_thread_id,
                tool_call_id=ident,
                workspace_root=volume_root(session, plan.workspace_id),
            )
        except DomainError as error:
            session.rollback()
            connector = session.scalar(select(Connector).where(Connector.name == view.server_id))
            rec = failure_record(view.server_id, view.original_name, args, connector.endpoint, error.message)
            prv, _ref = _insert_provenance(
                session, rec, connector, plan.workspace_id, turn_id, plan.id, run.id, task.profile
            )
            session.commit()
            emit(
                "tool.result",
                result_fields(
                    tool=view.qualified_name,
                    agent=task.profile,
                    status="error",
                    args=args,
                    turn_id=turn_id,
                    task_run_id=run.id,
                    duration_ms=int((time.monotonic() - started) * 1000),
                    result_summary=error.message,
                    provenance_ids=[prv],
                ),
            )
            return json.dumps({"error": error.code, "message": error.message, "provenance_ids": [prv]}, ensure_ascii=False)
        emit(
            "tool.result",
            result_fields(
                tool=view.qualified_name,
                agent=task.profile,
                status="ok",
                args=args,
                turn_id=turn_id,
                task_run_id=run.id,
                duration_ms=int((time.monotonic() - started) * 1000),
                result_summary=result.get("snippet", "")[:500],
                provenance_ids=[result["provenance_id"]],
                extra={
                    "preview_head": result.get("preview_head"),
                    "result_file": result.get("result_file"),
                },
            ),
        )
        if workflow and task.task_key == "fetch":
            row = session.get(ProvenanceRecord, decode_id("prv", result["provenance_id"]))
            extracted, evidence = evidence_service.evidence_record(
                row, plan.inputs["ticker"], plan.inputs["as_of"], raw_result=result["raw_result"]
            )
            report_facts.update({f["fact_id"]: f for f in extracted})
            report_evidence[row.request_id] = evidence
        body = {
            k: result.get(k)
            for k in [
                "source",
                "tool",
                "provenance_id",
                "as_of",
                "fetched_at",
                "snippet",
                "locator",
                "pit_quality",
                "result_artifact_ref",
                "preview_head",
                "preview_tail",
                "result_file",
                "truncated_bytes",
            ]
        }
        return json.dumps(body, ensure_ascii=False)

    collected = set()
    if workflow and task.task_key == "fetch":
        ticker = plan.inputs["ticker"]
        requests = {
            "get_a_share_prices_snapshot": {"thscodes": ticker},
            "get_a_share_financials_income_statements": {"thscode": ticker, "limit": 1, "period": "annual"},
        }
        for view, _ in granted:
            if view.server_id == "fuyao" and view.original_name in requests:
                reply = json.loads(mcp(view, requests[view.original_name]))
                if not reply.get("error"):
                    collected.add(view.original_name)
        prompt_parts.append(
            "已授权的行情与报表调用已执行。已记录事实："
            + json.dumps(list(report_facts.values()), ensure_ascii=False)
            + "。不得重复请求已取得的输入。数据齐备后直接提交，由系统冻结已记录的两个端口。"
        )
    from finance_multiagent.agent.assembler import wrap_untrusted

    def mcp_for_agent(view, args):
        return wrap_untrusted(view.qualified_name, mcp(view, args))

    for view, spec in granted:
        if view.original_name in collected:
            continue
        if workflow and task.task_key == "fetch" and len(collected) == 2 and not plan.inputs.get("question"):
            continue
        tools.append(
            ToolCall(
                re.sub(r"[^a-zA-Z0-9_-]", "_", view.qualified_name)[:64],
                spec["description"] or view.original_name,
                spec["input_schema"],
                partial(mcp_for_agent, view),
                emits_own_result=True,
            )
        )
    if granted or builtin_allowed(task, "artifact", "artifact.write"):
        def read_prov(args):
            from finance_multiagent.data.registry import read_by_id
            from finance_multiagent.db.session import session_factory

            with session_factory()() as connection:
                raw = read_by_id(connection, (args or {}).get("provenance_id"), plan.workspace_id)
            return wrap_untrusted("provenance", json.dumps(raw, ensure_ascii=False, default=str))

        tools.append(
            ToolCall(
                "provenance_read",
                "按 provenance_id 回读已卸载的工具原文，结果不会再次卸载",
                {
                    "type": "object",
                    "properties": {"provenance_id": {"type": "string"}},
                    "required": ["provenance_id"],
                },
                read_prov,
            )
        )
    only_summary = list(task.outputs_spec) == ["summary"]
    if not only_summary:
        prompt_parts.append(
            "最终只返回 JSON 对象。每个声明的命名端口都是顶层键："
            + json.dumps(task.outputs_spec, ensure_ascii=False)
        )
    if plan.evaluator_task_id == task.id:
        prompt_parts.append(
            "verdict 必须是含布尔 satisfied、criteria 对象及 reason 的验收判断。标准："
            + json.dumps(plan.completion_policy, ensure_ascii=False)
        )
    output_schema = None
    if plan.evaluator_task_id == task.id:
        props = {k: {"description": str(v)} for k, v in task.outputs_spec.items()}
        props["verdict"] = {
            "type": "object",
            "properties": {
                "satisfied": {"type": "boolean"},
                "criteria": {"type": "object", "additionalProperties": {"type": "boolean"}},
                "reason": {"type": "string"},
            },
            "required": ["satisfied", "criteria", "reason"],
        }
        output_schema = {
            "title": "SubmitEvaluation",
            "description": "提交已核验的任务端口",
            "type": "object",
            "properties": props,
            "required": list(props),
        }
    elif list(task.outputs_spec) != ["summary"]:
        from finance_multiagent.services import contracts

        props = contracts.port_properties(
            binding.get("kind"),
            task.outputs_spec,
            include_verdict=workflow and task.task_key == "review",
        )
        if props:
            output_schema = {
                "title": "SubmitResearchPorts",
                "description": "提交当前节点的结果",
                "type": "object",
                "properties": props,
                "required": list(props),
            }

    from finance_multiagent.agent.assembler import assemble
    from finance_multiagent.agent.tool_events import EMIT, SCOPE

    system, _layers = assemble(
        profile=task.profile,
        role_mode="task",
        tools_schema=json.dumps([{"name": item.name, "description": item.description} for item in tools], ensure_ascii=False),
        task=task,
        plan=plan,
    )

    def invoke(prompt):
        return run_agent(
            mode="task",
            tools=tools,
            checkpoint_thread="task:" + str(run.id),
            output_schema=output_schema,
            user_text=prompt,
            on_token=lambda *_: None,
            should_stop=stop,
            budget=budget,
            prompt=system,
        )

    emit_tok = EMIT.set(emit)
    scope_tok = SCOPE.set({"turn_id": turn_id, "task_run_id": run.id, "agent": task.profile})
    try:
        if workflow and task.task_key == "draft":
            from .report_writer import author

            skill_text = "\n".join(
                skills.read_file(bundle, path).decode("utf-8-sig")
                for path in ["SKILL.md", *(r["path"] for r in binding["loaded_references"])]
            )
            answer, usage, checkpoint = author(plan, task, run, upstream_data, stop, skill_text, system=system, budget=budget)
        else:
            answer, usage, checkpoint = invoke("\n".join(prompt_parts))
    finally:
        EMIT.reset(emit_tok)
        SCOPE.reset(scope_tok)
    if only_summary:
        ports = {"summary": answer}
    else:
        try:
            ports = json.loads(re.sub(r"^\s*```(?:json)?\s*|\s*```\s*$", "", answer).strip())
        except ValueError as exc:
            raise DomainError("output_contract_violation", "输出未满足 JSON 端口契约") from exc
    require(
        isinstance(ports, dict) and set(task.outputs_spec) <= set(ports),
        "output_contract_violation",
        "任务输出缺少命名端口",
    )
    from finance_multiagent.services import contracts

    calculation_refs.update(key for key, fact in report_facts.items() if fact.get("operation"))
    contracts.validate(binding, ports, calculation_refs=calculation_refs)
    suggestions = ports.pop("supplemental_task_suggestions", None) if isinstance(ports, dict) else None
    if (plan.source == "direct" and not task.skill_binding) or binding.get("required_capabilities"):
        require(
            session.scalar(
                select(ProvenanceRecord.id)
                .where(ProvenanceRecord.task_run_id == run.id, ProvenanceRecord.status == "ok")
                .limit(1)
            ),
            "upstream_unavailable",
            "本次研究没有取得可核验的数据",
        )

    if workflow:
        ports = finalize_ports(
            plan, task, ports, upstream_data, report_facts, report_evidence, bundle, sandbox_results
        )
    return {k: ports[k] for k in task.outputs_spec}, usage, checkpoint, binding or None, written, suggestions or []
