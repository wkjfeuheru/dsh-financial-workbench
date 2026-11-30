from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from finance_multiagent.api.deps import db_session, request_id
from finance_multiagent.api.present import page
from finance_multiagent.api.stream import event_stream
from finance_multiagent.domain import DomainError
from finance_multiagent.services import conversation
from finance_multiagent.services.threads import _thread
from finance_multiagent.services.access import current_user

router = APIRouter(prefix="/api/v1")


@router.post("/threads", status_code=201)
def create_thread(payload: dict, request: Request, session: Session = Depends(db_session),
                  idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
    from finance_multiagent.services import threads as thread_service
    body, replay = thread_service.create_thread(session, payload, request_id(request), idempotency_key)
    headers = {"Location": f"/api/v1/threads/{body['id']}"}
    if replay:
        headers["Idempotent-Replay"] = "true"
    return JSONResponse(body, status_code=201, headers=headers)


@router.get("/threads/{thread_id}")
def get_thread(thread_id: str, session: Session = Depends(db_session)):
    from finance_multiagent.services import threads as thread_service
    return thread_service.get_thread(session, thread_id)


@router.patch("/threads/{thread_id}")
def patch_thread(thread_id: str, payload: dict, request: Request, session: Session = Depends(db_session),
                 if_match: str | None = Header(default=None, alias="If-Match")):
    from finance_multiagent.services import threads as thread_service
    return thread_service.patch_thread(session, thread_id, payload, if_match, request_id(request))


@router.get("/threads/{thread_id}/turns")
def turns(thread_id: str, status: str | None = None, cursor: str | None = None, limit: int | None = None,
          session: Session = Depends(db_session)):
    items, nxt = conversation.list_turns(session, thread_id, status, cursor, limit)
    return page(items, nxt)


@router.get("/threads/{thread_id}/messages")
def messages(thread_id: str, cursor: str | None = None, limit: int | None = None, session: Session = Depends(db_session)):
    items, nxt = conversation.list_messages(session, thread_id, cursor, limit)
    return page(items, nxt)


@router.post("/threads/{thread_id}/messages", status_code=202)
def post_message(thread_id: str, payload: dict, request: Request, background: BackgroundTasks, session: Session = Depends(db_session),
                 idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
    accepted = conversation.submit_message(session, thread_id, payload, idempotency_key, request_id(request), background=background)
    headers = {"Idempotent-Replay": "true"} if accepted.replay else {}
    return JSONResponse(accepted.body, status_code=202, headers=headers)


@router.post("/threads/{thread_id}/cancel")
def cancel(thread_id: str, payload: dict, request: Request, session: Session = Depends(db_session)):
    turn_id = payload.get("turn_id")
    if not turn_id:
        raise DomainError("invalid_argument", "turn_id 必填")
    return conversation.cancel_turn(session, thread_id, turn_id, request_id(request))


@router.get("/threads/{thread_id}/events")
def events(thread_id: str, request: Request, session: Session = Depends(db_session),
           last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
           turn_id: str | None = Query(default=None)):
    thread = _thread(session, current_user(session), thread_id)
    try:
        cursor = int(last_event_id or "0")
    except ValueError as error:
        raise DomainError("invalid_argument", "Last-Event-ID 必须是序号") from error
    ident = thread.id
    session.close()
    return event_stream(ident, cursor, request, turn_id)


@router.post("/threads/{thread_id}/steer", status_code=202)
def steer(thread_id: str, payload: dict, request: Request, session: Session = Depends(db_session),
          idempotency_key: str | None = Header(default=None, alias="Idempotency-Key")):
    accepted = conversation.steer_turn(session, thread_id, payload, idempotency_key, request_id(request))
    return JSONResponse(accepted.body, status_code=202,
                        headers={"Idempotent-Replay": "true"} if accepted.replay else {})
