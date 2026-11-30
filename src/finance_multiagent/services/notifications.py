from sqlalchemy import select
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy import BigInteger, DateTime
from datetime import datetime
from uuid import UUID
from ..db.models import Base, Workspace
from ..ids import decode_id, encode_id


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[UUID] = mapped_column(primary_key=True)
    user_id: Mapped[UUID]
    user_seq: Mapped[int] = mapped_column(BigInteger)
    tone: Mapped[str]
    title: Mapped[str]
    body: Mapped[str | None]
    icon: Mapped[str | None]
    href: Mapped[str | None]
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


def notify(s, uid, tone, title, body, href):
    from finance_multiagent.services.outbox import enqueue

    enqueue(
        s,
        "notification.create",
        {"user_id": uid, "tone": tone, "title": title, "body": body, "href": href},
    )


def plan_notice(s, plan, kind, fields):
    labels = {
        "approval.requested": ("info", "点评待审批"),
        "approval.reassigned": ("info", "点评待审批"),
        "approval.decided": ("info", "审批已有结果"),
        "plan.succeeded": ("ok", "研究计划已完成"),
        "plan.failed": ("warn", "研究计划执行失败"),
        "plan.cancelled": ("info", "研究计划已取消"),
    }
    if kind not in labels:
        return
    uid = s.scalar(select(Workspace.owner_id).where(Workspace.id == plan.workspace_id))
    href = "#/plans/" + encode_id("pl", plan.id)
    if kind.startswith("approval.") and fields.get("approval_id"):
        href = "#/approvals/" + fields["approval_id"]
    recipients = {uid}
    if kind in {"approval.requested", "approval.reassigned"} and fields.get("assignee_id"):
        recipients.add(decode_id("us", fields["assignee_id"]))
    for recipient in sorted(recipients):
        notify(s, recipient, *labels[kind], plan.title, href)
