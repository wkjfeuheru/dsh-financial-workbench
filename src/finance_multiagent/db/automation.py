from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from finance_multiagent.db.models import Base


class Automation(Base):
    __tablename__ = "automations"
    id: Mapped[UUID] = mapped_column(primary_key=True)
    workspace_id: Mapped[UUID]
    owner_id: Mapped[UUID]
    name: Mapped[str]
    kind: Mapped[str]
    status: Mapped[str]
    schedule_cron: Mapped[str]
    timezone: Mapped[str]
    instructions: Mapped[str]
    rule: Mapped[dict] = mapped_column(JSONB)
    state: Mapped[dict] = mapped_column(JSONB)
    version: Mapped[int]
    next_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_run_id: Mapped[UUID | None]
    last_run_status: Mapped[str | None]
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AutomationJob(Base):
    """Subset of jobs used by the automation worker. Rule inputs are frozen at dispatch."""
    __tablename__ = "jobs"
    id: Mapped[UUID] = mapped_column(primary_key=True)
    workspace_id: Mapped[UUID]
    automation_id: Mapped[UUID | None]
    kind: Mapped[str]
    status: Mapped[str]
    input_json: Mapped[dict] = mapped_column(JSONB)
    input_hash: Mapped[str]
    idempotency_key: Mapped[str]
    attempts: Mapped[int]
    max_attempts: Mapped[int]
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lease_token: Mapped[UUID | None]
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    result_json: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

