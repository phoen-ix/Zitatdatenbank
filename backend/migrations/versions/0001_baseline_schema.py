"""baseline schema

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision = "0001"
down_revision = None


def upgrade():
    op.create_table(
        "admin_user",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("username", sa.String(length=100), nullable=False),
        sa.Column("password_hash", sa.String(length=256), nullable=False),
        sa.Column("session_version", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("username"),
    )
    op.create_table(
        "author",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("quote_count", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_index(
        "ft_author_name", "author", ["name"], unique=False, mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT"
    )
    op.create_table(
        "backup_log",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("ran_at", sa.DateTime(), nullable=False),
        sa.Column("level", sa.String(length=10), nullable=False),
        sa.Column("message", sa.String(length=500), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_backup_log_ran_at"), "backup_log", ["ran_at"], unique=False)
    op.create_table(
        "setting",
        sa.Column("key", sa.String(length=100), nullable=False),
        sa.Column("value", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_table(
        "tag",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("quote_count", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_index("ft_tag_name", "tag", ["name"], unique=False, mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT")
    op.create_index("ix_tag_count", "tag", [sa.literal_column("quote_count DESC"), "name"], unique=False)
    op.create_table(
        "quote",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("author_id", sa.Integer(), nullable=True),
        sa.Column("language", sa.CHAR(length=2), nullable=False),
        sa.Column("source", sa.String(length=100), nullable=True),
        sa.Column("citation", sa.String(length=500), nullable=True),
        sa.Column("category", sa.String(length=500), nullable=True),
        sa.Column("text_hash", mysql.INTEGER(unsigned=True), sa.Computed("CRC32(text)", persisted=True), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["author_id"], ["author.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ft_quote_text", "quote", ["text"], unique=False, mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT"
    )
    op.create_index(op.f("ix_quote_author_id"), "quote", ["author_id"], unique=False)
    op.create_index(op.f("ix_quote_language"), "quote", ["language"], unique=False)
    op.create_index(op.f("ix_quote_text_hash"), "quote", ["text_hash"], unique=False)
    op.create_table(
        "quote_tags",
        sa.Column("quote_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["quote_id"], ["quote.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tag_id"], ["tag.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("quote_id", "tag_id"),
    )
    op.create_index(op.f("ix_quote_tags_tag_id"), "quote_tags", ["tag_id"], unique=False)


def downgrade():
    op.drop_index(op.f("ix_quote_tags_tag_id"), table_name="quote_tags")
    op.drop_table("quote_tags")
    op.drop_index(op.f("ix_quote_text_hash"), table_name="quote")
    op.drop_index(op.f("ix_quote_language"), table_name="quote")
    op.drop_index(op.f("ix_quote_author_id"), table_name="quote")
    op.drop_index("ft_quote_text", table_name="quote", mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT")
    op.drop_table("quote")
    op.drop_index("ix_tag_count", table_name="tag")
    op.drop_index("ft_tag_name", table_name="tag", mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT")
    op.drop_table("tag")
    op.drop_table("setting")
    op.drop_index(op.f("ix_backup_log_ran_at"), table_name="backup_log")
    op.drop_table("backup_log")
    op.drop_index("ft_author_name", table_name="author", mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT")
    op.drop_table("author")
    op.drop_table("admin_user")
