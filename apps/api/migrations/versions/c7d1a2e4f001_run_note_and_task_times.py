"""run note and task start/finish times

Revision ID: c7d1a2e4f001
Revises: b51d0f1cf233
Create Date: 2026-12-09 21:30:00

`runs.note` carries a plain-language, user-facing explanation of anything
the orchestrator decided on the run's behalf (planner fell back to a
standard plan, planning failed and why). `run_tasks.started_at` /
`finished_at` let the mission board show honest per-task elapsed time
instead of a fictional progress bar. All three are nullable and additive,
so code that predates them keeps working against the same database.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c7d1a2e4f001'
down_revision: Union[str, Sequence[str], None] = 'b51d0f1cf233'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('runs', sa.Column('note', sa.Text(), nullable=True))
    op.add_column(
        'run_tasks', sa.Column('started_at', sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        'run_tasks', sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('run_tasks', 'finished_at')
    op.drop_column('run_tasks', 'started_at')
    op.drop_column('runs', 'note')
