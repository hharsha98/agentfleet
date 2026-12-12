"""self-improving lab tables

Revision ID: c7d1a2e4f002
Revises: c7d1a2e4f001
Create Date: 2026-12-09 22:30:00

Two tables for the Self-Improving Multi-Agent Lab: `lab_playbooks` (every
generation of the team's shared instructions) and `lab_cycles` (one row per
improvement cycle, with its plain-English event log).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c7d1a2e4f002'
down_revision: Union[str, Sequence[str], None] = 'c7d1a2e4f001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'lab_playbooks',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('generation', sa.Integer(), nullable=False),
        sa.Column('parent_id', sa.UUID(), nullable=True),
        sa.Column('rules', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('checklist', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('rationale', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('train_score', sa.Float(), nullable=True),
        sa.Column('heldout_score', sa.Float(), nullable=True),
        sa.Column('case_results', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('cycle_id', sa.UUID(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('promoted_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['parent_id'], ['lab_playbooks.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'lab_cycles',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('phase', sa.String(length=20), nullable=False),
        sa.Column('champion_id', sa.UUID(), nullable=True),
        sa.Column('candidate_id', sa.UUID(), nullable=True),
        sa.Column('events', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('scores', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('case_results', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('budget', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('verdict', sa.String(length=30), nullable=True),
        sa.Column('verdict_reason', sa.Text(), nullable=True),
        sa.Column('summary', sa.Text(), nullable=True),
        sa.Column('error', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('lab_cycles')
    op.drop_table('lab_playbooks')
