"""add_is_indexed_to_contract_clause

Revision ID: 633f89936d31
Revises: d13b6e47dc82
Create Date: 2026-06-01 13:18:57.760971

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '633f89936d31'
down_revision: Union[str, Sequence[str], None] = 'd13b6e47dc82'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('contract_clauses', sa.Column('is_indexed', sa.Boolean(), server_default='false', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('contract_clauses', 'is_indexed')
