"""Tables for the Self-Improving Multi-Agent Lab.

Two tables, deliberately small:

- ``lab_playbooks``: every generation of the team's shared instructions (the
  "playbook"). Exactly one row is the champion at a time; candidates wait for
  a human to promote or reject them. ``parent_id`` records which playbook a
  generation was derived from, which is also what Rollback follows.
- ``lab_cycles``: one row per improvement cycle (baseline -> coach -> retest ->
  verdict), including the plain-English event log shown in the UI.

The lab is global (shared by all demo visitors), so neither table has a user
column.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class LabPlaybook(Base):
    __tablename__ = "lab_playbooks"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    generation: Mapped[int] = mapped_column(Integer)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("lab_playbooks.id", ondelete="SET NULL")
    )
    rules: Mapped[list] = mapped_column(JSONB, default=list)
    checklist: Mapped[list] = mapped_column(JSONB, default=list)
    rationale: Mapped[list] = mapped_column(JSONB, default=list)
    # champion | candidate | rejected | retired | archived
    status: Mapped[str] = mapped_column(String(20))
    train_score: Mapped[float | None] = mapped_column(Float)
    heldout_score: Mapped[float | None] = mapped_column(Float)
    # Per-case results computed for THIS playbook (cached so a new cycle does
    # not have to re-run the champion on all eight emails).
    case_results: Mapped[dict | None] = mapped_column(JSONB)
    cycle_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    promoted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LabCycle(Base):
    __tablename__ = "lab_cycles"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # running | done | stopped | failed
    status: Mapped[str] = mapped_column(String(20))
    # baseline | team | evaluate | coach | retest | decide | finished
    phase: Mapped[str] = mapped_column(String(20))
    champion_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    candidate_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    events: Mapped[list] = mapped_column(JSONB, default=list)
    scores: Mapped[dict] = mapped_column(JSONB, default=dict)
    case_results: Mapped[dict] = mapped_column(JSONB, default=dict)
    budget: Mapped[dict] = mapped_column(JSONB, default=dict)
    # recommended | overfit_warning | no_gain | failed
    verdict: Mapped[str | None] = mapped_column(String(30))
    verdict_reason: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
