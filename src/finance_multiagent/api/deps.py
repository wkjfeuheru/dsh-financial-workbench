from fastapi import Request
from sqlalchemy.orm import Session

from finance_multiagent.db.session import sessions


def db_session():
    yield from sessions()


def request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "req_unknown")
