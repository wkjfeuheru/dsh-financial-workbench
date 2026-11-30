import json
from pathlib import Path

import pytest

from finance_multiagent.domain import DomainError
from finance_multiagent.services import contracts, memo, skills

PACK_ROOT = Path(skills.PACK_ROOT)
RESEARCH_PACKS = [
    "evidence_research",
    "financial_analysis",
    "macro_research",
    "industry_research",
    "company_research",
]
ALL_PACKS = [*RESEARCH_PACKS, "research_review", "financial_modeling", "report_comment"]
EXPECTED_VERSION = {"financial_analysis": "1.0.2", "financial_modeling": "1.1.1", "report_comment": "0.3.2"}
FRONTMATTER_KEYS = {"name", "description", "version", "allowed-tools"}


def read_pack(name):
    directory = PACK_ROOT / name
    return {
        p.relative_to(directory).as_posix(): p.read_text(encoding="utf-8")
        for p in directory.rglob("*")
        if p.is_file() and "__pycache__" not in p.parts and p.suffix in {".md", ".yaml"}
    }


def frontmatter(text):
    assert text.startswith("---"), "SKILL.md 必须以 frontmatter 开始"
    parsed = {}
    for line in text.split("---", 2)[1].splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            parsed[key.strip()] = value.strip()
    return parsed


@pytest.mark.parametrize("name", ALL_PACKS)
def test_pack_has_skill_and_references(name):
    files = read_pack(name)
    assert "SKILL.md" in files
    header = frontmatter(files["SKILL.md"])
    assert header["name"] == name
    assert header["version"] == EXPECTED_VERSION.get(name, "1.0.1")
    assert set(header) <= FRONTMATTER_KEYS, "frontmatter 只允许 name/description/version/allowed-tools"
    refs = [p for p in files if p.startswith("references/") and p.endswith(".md")]
    assert len(refs) >= 2, f"{name} 至少需要两个参考文件"
    for path in refs:
        assert files[path].startswith("# "), f"{path} 需以一级标题开始"
        assert len(files[path]) > 200, f"{path} 内容过短"


@pytest.mark.parametrize("name", [*RESEARCH_PACKS, "research_review"])
def test_pack_does_not_load_other_bundles(name):
    for path, text in read_pack(name).items():
        for other in [*RESEARCH_PACKS, "research_review"]:
            if other != name:
                assert f'"{other}"' not in text, f"{path} 出现跨包引用 {other}"


def test_skill_md_no_longer_declares_output_contract():
    for name in [*RESEARCH_PACKS, "research_review"]:
        text = read_pack(name)["SKILL.md"]
        assert "```json" not in text, f"{name} 不应再内嵌交付契约示例"
        assert "## 交付结构" in text, f"{name} 需保留对系统契约的指引"


def test_pack_files_exposes_version_and_scripts():
    files, version, header = skills.pack_files("financial_analysis")
    assert version == header["version"] == "1.0.2"
    assert "scripts/growth.py" in files
    assert "scripts/ratios.py" in files
    assert "scripts/io_contract.py" in files
    _, evidence_version, _ = skills.pack_files("evidence_research")
    assert evidence_version == "1.0.1"
    _, report_version, _ = skills.pack_files("report_comment")
    assert report_version == "0.3.2"


def test_shared_scripts_stay_identical():
    for script in ("growth.py", "ratios.py", "io_contract.py"):
        left = (PACK_ROOT / "financial_analysis" / "scripts" / script).read_bytes()
        right = (PACK_ROOT / "financial_modeling" / "scripts" / script).read_bytes()
        assert left == right, f"{script} 副本已分叉，需同步两个包"


def test_memo_schema_and_validation_are_wired():
    assert contracts.MEMO_SCHEMA["required"] == ["memo_type", "subject", "claims", "gaps", "posture"]
    props = contracts.port_properties("composite", ["memo"])
    assert props["memo"] is contracts.MEMO_SCHEMA
    props = contracts.port_properties("review", ["verdict"], include_verdict=True)
    assert props["verdict"] is contracts.VERDICT_SCHEMA
    assert contracts.port_properties("composite", ["summary"]) == {"summary": {"type": "object"}}


def memo_doc(**overrides):
    doc = {
        "memo_type": "evidence_memo",
        "subject": {"scope": "ticker", "code": "600519.SH", "as_of": "2026-11-19"},
        "claims": [
            {
                "id": "ev_1",
                "topic": "financials",
                "statement": "最近报告期营业收入 100 亿元 [MKT]",
                "evidence_refs": ["prv:req_01"],
                "confidence": "high",
            }
        ],
        "gaps": [],
        "posture": "review-ready",
    }
    doc.update(overrides)
    return doc


def test_memo_accepts_valid_doc():
    memo.validate(memo_doc(), bundle="evidence_research")


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"claims": []}, "claims"),
        ({"posture": "ready"}, "posture"),
        ({"subject": {"scope": "fund", "code": "600519.SH", "as_of": "2026-11-19"}}, "subject.scope"),
        ({"memo_type": "macro_memo"}, "memo_type"),
    ],
)
def test_memo_rejects_invalid_shape(overrides, field):
    with pytest.raises(DomainError) as caught:
        memo.validate(memo_doc(**overrides), bundle="evidence_research")
    assert caught.value.code == "output_contract_violation"
    assert caught.value.details == {"field": field}


def test_memo_rejects_number_without_label():
    doc = memo_doc(
        claims=[
            {
                "id": "ev_1",
                "topic": "financials",
                "statement": "营业收入 100 亿元",
                "evidence_refs": ["prv:req_01"],
                "confidence": "high",
            }
        ]
    )
    with pytest.raises(DomainError) as caught:
        memo.validate(doc, bundle="evidence_research")
    assert caught.value.details["field"] == "claims[].statement"


def test_memo_rejects_duplicate_claim_id():
    claim = {
        "id": "ev_1",
        "topic": "financials",
        "statement": "营业收入 [MKT]",
        "evidence_refs": ["prv:req_01"],
        "confidence": "high",
    }
    with pytest.raises(DomainError) as caught:
        memo.validate(memo_doc(claims=[claim, dict(claim)]), bundle="evidence_research")
    assert caught.value.details["field"] == "claims[].id"


def test_imported_bundle_only_needs_structure():
    doc = memo_doc(memo_type="custom_memo")
    doc["claims"][0]["topic"] = "custom_topic"
    memo.validate(doc, bundle="user_imported_bundle")


def test_contracts_validate_routes_by_kind():
    composite = {"name": "evidence_research", "kind": "composite"}
    contracts.validate(composite, {"summary": "纯文本"})
    with pytest.raises(DomainError):
        contracts.validate(composite, {"memo": memo_doc(claims=[])})
    contracts.validate({"name": "report_comment", "kind": "delivery"}, {"memo": {"memo_type": "x"}})
    contracts.validate(None, {"memo": memo_doc(claims=[])})


@pytest.mark.parametrize(
    ("verdict", "ok"),
    [
        ({"status": "pass", "findings": []}, True),
        ({"status": "pass", "findings": [{"severity": "low"}]}, False),
        ({"status": "pass_with_notes", "findings": [{"severity": "high"}]}, False),
        ({"status": "request_revision", "findings": []}, False),
        ({"status": "request_revision", "findings": [{"severity": "high"}]}, True),
    ],
)
def test_review_verdict_consistency(verdict, ok):
    if ok:
        contracts.require_verdict(verdict)
    else:
        with pytest.raises(DomainError):
            contracts.require_verdict(verdict)

def test_workflow_agent_objectives_come_from_the_frozen_template():
    import yaml
    from finance_multiagent.services.task_graph import workflow_graph

    files, _, _ = skills.pack_files("report_comment")
    template = yaml.safe_load(files["workflow.yaml"])
    graph = workflow_graph(template, template["optional_task_ids"])
    for node in graph:
        if node["kind"] == "agent":
            assert (node.get("brief") or {}).get("objective")
            assert node["brief"]["objective"] != node["task_key"]
