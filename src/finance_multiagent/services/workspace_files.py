"""Internal workspace-files MCP and Turn-level read-only file tools."""

import hashlib
import json
from math import floor

from sqlalchemy import select

from finance_multiagent.agent.runtime import ToolCall
from finance_multiagent.db.models import File
from finance_multiagent.domain import DomainError
from finance_multiagent.ids import encode_id
from finance_multiagent.services.access import parse_id
from finance_multiagent.services.file_store import FileStore, PREVIEW_CHARS

STORE = FileStore()
TOKEN_CHARS = floor(40000 * 1.8)
TOOLS = (
    {
        "name": "files.list",
        "description": "列出当前工作区活动文件",
        "input_schema": {
            "type": "object",
            "properties": {"path": {"type": "string"}},
        },
    },
    {
        "name": "files.read",
        "description": "按 file_id 与可选 sha256 读取上传原件",
        "input_schema": {
            "type": "object",
            "properties": {"file_id": {"type": "string"}, "sha256": {"type": "string"}},
            "required": ["file_id"],
        },
    },
    {
        "name": "files.parse_pdf",
        "description": "提取 PDF 文本，供本轮引用",
        "input_schema": {
            "type": "object",
            "properties": {"file_id": {"type": "string"}, "sha256": {"type": "string"}},
            "required": ["file_id"],
        },
    },
)


def discovered_tools():
    return [{**item, "capabilities": ["files"]} for item in TOOLS]


def invoke(session, workspace_id, original_name, params):
    params = params or {}
    if original_name == "files.list":
        return list_files(session, workspace_id, params.get("path") or "")
    if original_name == "files.read":
        return read_file(session, workspace_id, params.get("file_id"), params.get("sha256"))
    if original_name == "files.parse_pdf":
        return parse_pdf(session, workspace_id, params.get("file_id"), params.get("sha256"))
    raise DomainError("unknown_tool", "未知的工作区文件工具")


def list_files(session, workspace_id, prefix=""):
    stmt = select(File).where(File.workspace_id == workspace_id, File.removed_at.is_(None))
    rel = (prefix or "").replace("\\", "/").strip("/")
    if rel:
        stmt = stmt.where((File.path == rel) | File.path.startswith(rel + "/"))
    rows = session.scalars(stmt.order_by(File.path, File.id)).all()
    return {
        "items": [
            {
                "file_id": encode_id("file", row.id),
                "path": row.path,
                "name": row.name,
                "mime": row.mime,
                "size_bytes": row.size_bytes,
                "sha256": row.sha256,
            }
            for row in rows
        ]
    }


def read_file(session, workspace_id, file_id, sha256=None):
    row, payload = _open(session, workspace_id, file_id, sha256)
    text, truncated = _decode(payload, row.mime)
    return {
        "file_id": encode_id("file", row.id),
        "name": row.name,
        "path": row.path,
        "mime": row.mime,
        "sha256": row.sha256,
        "text": text,
        "truncated": truncated,
        "size_bytes": row.size_bytes,
    }


def parse_pdf(session, workspace_id, file_id, sha256=None):
    row, payload = _open(session, workspace_id, file_id, sha256)
    if row.mime != "application/pdf":
        raise DomainError("unsupported_media_type", "仅 PDF 可解析")
    text = _pdf_text(payload)
    truncated = len(text) > TOKEN_CHARS
    return {
        "file_id": encode_id("file", row.id),
        "name": row.name,
        "sha256": row.sha256,
        "text": text[:TOKEN_CHARS],
        "truncated": truncated,
        "pages": text.count("\f") + 1 if text else 0,
    }


def _open(session, workspace_id, file_id, sha256=None):
    if not file_id:
        raise DomainError("invalid_argument", "缺少 file_id")
    row = session.get(File, parse_id("file", file_id, "附件不存在"))
    if row is None or row.workspace_id != workspace_id:
        raise DomainError("not_found", "附件不存在或不属于当前工作区", {"file_id": file_id})
    payload = STORE.read(row.storage_uri)
    digest = hashlib.sha256(payload).hexdigest()
    if sha256 and sha256 != digest:
        raise DomainError("conflict", "附件哈希与绑定值不一致", {"file_id": file_id})
    if row.sha256 and digest != row.sha256:
        raise DomainError("internal_error", "文件内容与记录的哈希不一致")
    return row, payload


def _decode(payload, mime):
    if mime and mime.startswith("text/"):
        text = payload.decode("utf-8", errors="replace").replace("\x00", "")
        return text[:TOKEN_CHARS], len(text) > TOKEN_CHARS
    preview = payload[:PREVIEW_CHARS]
    return preview.decode("utf-8", errors="replace"), len(payload) > PREVIEW_CHARS


def _pdf_text(payload):
    from io import BytesIO

    from pypdf import PdfReader

    reader = PdfReader(BytesIO(payload))
    pages = []
    for page in reader.pages:
        pages.append(page.extract_text() or "")
        if sum(len(item) for item in pages) >= TOKEN_CHARS:
            break
    return "\n".join(pages)[:TOKEN_CHARS]


def leader_tools(turn):
    workspace_id = turn.workspace_id

    def list_invoke(args):
        from finance_multiagent.db.session import session_factory

        with session_factory()() as session:
            return json.dumps(list_files(session, workspace_id, (args or {}).get("path") or ""), ensure_ascii=False)

    def read_invoke(args):
        from finance_multiagent.db.session import session_factory

        with session_factory()() as session:
            from finance_multiagent.agent.assembler import wrap_untrusted

            payload = read_file(session, workspace_id, (args or {}).get("file_id"), (args or {}).get("sha256"))
            return wrap_untrusted("files.read", json.dumps(payload, ensure_ascii=False))

    def parse_invoke(args):
        from finance_multiagent.db.session import session_factory

        with session_factory()() as session:
            from finance_multiagent.agent.assembler import wrap_untrusted

            payload = parse_pdf(session, workspace_id, (args or {}).get("file_id"), (args or {}).get("sha256"))
            return wrap_untrusted("files.parse_pdf", json.dumps(payload, ensure_ascii=False))

    return [
        ToolCall("files_list", TOOLS[0]["description"], TOOLS[0]["input_schema"], list_invoke),
        ToolCall("files_read", TOOLS[1]["description"], TOOLS[1]["input_schema"], read_invoke),
        ToolCall("files_parse_pdf", TOOLS[2]["description"], TOOLS[2]["input_schema"], parse_invoke),
    ]
