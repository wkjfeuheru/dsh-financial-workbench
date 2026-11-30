"""Execute queued turns using per-process Redis consumers and fenced PG claims."""
import json
import logging
import os
import socket
import signal
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event

from redis.exceptions import RedisError, ResponseError
from sqlalchemy import update
from sqlalchemy.exc import SQLAlchemyError

from finance_multiagent.agent.runtime import checkpointer
from finance_multiagent.db.models import Turn, Workspace
from finance_multiagent.services.auth import actor_id
from finance_multiagent.db.session import session_factory
from finance_multiagent.infrastructure import redis_client
from finance_multiagent.services.connectors import ensure_builtins
from finance_multiagent.services import outbox as _outbox  # noqa: F401
from finance_multiagent.services.clock import now
from finance_multiagent.services.runner import claim_turn, execute_turn, requeue_stale
from finance_multiagent.services.turn_queue import LEASE

log = logging.getLogger(__name__)


def main():
    stopping = Event()
    signal.signal(signal.SIGTERM, lambda *_: stopping.set())
    signal.signal(signal.SIGINT, lambda *_: stopping.set())
    pulse = Path("/tmp/worker-ready")
    slots = max(1, int(os.getenv("FMA_WORKER_TURN_SLOTS", "8")))
    consumer = f"{socket.gethostname()}-{uuid.uuid4().hex}"
    # Concurrent index creation must finish before a turn holds a database snapshot.
    checkpointer()
    from finance_multiagent.services.plan_executor import serve
    from finance_multiagent.jobs.automation_worker import serve as serve_automations
    threading.Thread(target=serve_automations, args=(stopping,), name="automation-worker", daemon=True).start()
    threading.Thread(target=serve,args=(stopping,),name="plan-scheduler",daemon=True).start()
    bootstrapped = False
    next_metrics = 0.0
    alerts = set()
    next_scan = time.monotonic()
    with redis_client() as client, ThreadPoolExecutor(max_workers=slots, thread_name_prefix="turn") as pool:
        active = {}
        connected = False
        pending_cursor = "0-0"
        while not stopping.is_set():
            try:
                if not connected:
                    for stream in ("job:etl", "job:factor", "job:backtest", "turn:run"):
                        try:
                            client.xgroup_create(stream, "job-workers" if stream.startswith("job:") else "turn-workers",
                                                 id="0", mkstream=True)
                        except ResponseError as error:
                            if not str(error).startswith("BUSYGROUP"):
                                raise
                    print(json.dumps({"event": "worker.ready", "streams": ["job:etl", "job:factor", "job:backtest", "turn:run"]}), flush=True)
                    connected = True
                    pulse.touch()
                    _drain(client, "0", pool, active, consumer, slots)
                pulse.touch()
                if time.monotonic() >= next_scan:
                    with session_factory()() as session:
                        requeue_stale(session, client)
                        from finance_multiagent.services.outbox import drain

                        drain(session)
                        try:
                            from finance_multiagent.services.budget import release_unknown

                            release_unknown(session)
                            session.commit()
                        except Exception:
                            session.rollback()
                            log.exception("Unknown budget reservation cleanup failed")
                    pending_cursor = _recover_pending(client, pool, active, consumer, slots, pending_cursor)
                    next_scan = time.monotonic() + 2
                if time.monotonic() >= next_metrics:
                    from .monitor import report
                    next_metrics = time.monotonic()+60
                    with session_factory()() as db:
                        alerts=report(db,alerts)
                _drain(client, ">", pool, active, consumer, slots)
                client.ping()
                pulse.touch()
                if not bootstrapped:
                    bootstrapped = True
                    threading.Thread(target=_bootstrap_connectors, daemon=True).start()
            except (RedisError, SQLAlchemyError):
                if connected or pulse.exists():
                    print('{"event":"worker.redis_unavailable"}', flush=True)
                connected = False
                pulse.unlink(missing_ok=True)
            stopping.wait(0.2)


def _bootstrap_connectors():
    try:
        with session_factory()() as session:
            ensure_builtins(session)
    except Exception:
        print('{"event":"worker.connectors_unready"}', flush=True)


def _recover_pending(client, pool, active, consumer, slots, cursor):
    capacity = slots - len(active)
    if capacity <= 0:
        return cursor
    next_cursor, entries, *_ = client.xautoclaim(
        "turn:run", "turn-workers", consumer, int(LEASE.total_seconds() * 1000), cursor, count=capacity)
    for ident, fields in entries:
        if ident not in active:
            active[ident] = pool.submit(_run_one, fields)
    return next_cursor


def _drain(client, start, pool, active, consumer, slots):
    """Read pending ids once, or one batch of new messages. An empty group entry is not work."""
    for ident, future in list(active.items()):
        if future.done():
            if future.exception() is not None:
                print('{"event":"worker.turn_failed"}', flush=True)
            client.xack("turn:run", "turn-workers", ident)
            del active[ident]
    capacity = slots - len(active)
    if not capacity:
        return
    options = {"count":capacity}
    if start != "0":
        options["block"]=100
    for _, entries in client.xreadgroup("turn-workers",consumer,{"turn:run":start},**options) or []:
        for ident, fields in entries:
            if ident not in active:
                active[ident]=pool.submit(_run_one,fields)


def _pulse_while(done, turn_id, token):
    path = Path("/tmp/worker-ready")
    while not done.wait(3):
        path.touch()
        try:
            with session_factory()() as session:
                stamp = now()
                result = session.execute(update(Turn).where(
                    Turn.id == turn_id, Turn.status == "running", Turn.lease_token == token,
                    Turn.heartbeat_at > stamp - LEASE,
                ).values(heartbeat_at=stamp))
                session.commit()
                if not result.rowcount:
                    return
        except SQLAlchemyError:
            continue


def _run_one(fields):
    raw = fields.get("turn_id") or fields.get(b"turn_id")
    if isinstance(raw, bytes):
        raw = raw.decode()
    if not raw:
        return
    done = Event()
    try:
        with session_factory()() as session:
            token = uuid.uuid4()
            claimed = claim_turn(session, uuid.UUID(raw), token)
            if claimed:
                turn = session.get(Turn, claimed)
                if turn is None:
                    return
                threading.Thread(target=_pulse_while, args=(done, claimed, token), daemon=True).start()
                workspace = session.get(Workspace, turn.workspace_id)
                marker = actor_id.set(workspace.owner_id if workspace else None)
                try:
                    from ..telemetry import span
                    with span("turn.execute",turn.input_json.get("trace_context"),turn_id=str(claimed)):
                        execute_turn(session, claimed, token)
                finally:
                    actor_id.reset(marker)
    finally:
        done.set()


if __name__ == "__main__":
    main()
