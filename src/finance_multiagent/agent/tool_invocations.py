from contextvars import ContextVar

from langchain.agents.middleware import wrap_tool_call


tool_call_id: ContextVar[str | None] = ContextVar("tool_call_id", default=None)


@wrap_tool_call
def bind_tool_call_id(request, handler):
    token = tool_call_id.set(request.tool_call.get("id"))
    try:
        return handler(request)
    finally:
        tool_call_id.reset(token)
