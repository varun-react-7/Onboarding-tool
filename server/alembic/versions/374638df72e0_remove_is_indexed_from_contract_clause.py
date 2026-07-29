"""remove_is_indexed_from_contract_clause

Revision ID: 374638df72e0
Revises: 179b74b77f32
Create Date: 2026-06-02 15:32:01.275248

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '374638df72e0'
down_revision: Union[str, Sequence[str], None] = '179b74b77f32'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.drop_column('contract_clauses', 'is_indexed')


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column('contract_clauses', sa.Column('is_indexed', sa.Boolean(), server_default='false', nullable=False))
