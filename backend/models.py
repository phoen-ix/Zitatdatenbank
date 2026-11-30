from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import CHAR, Column, Computed, ForeignKey, Index, String, Table, Text, insert, select, text
from sqlalchemy.dialects.mysql import INTEGER
from sqlalchemy.dialects.mysql import insert as upsert
from sqlalchemy.orm import Mapped, Session, mapped_column, relationship

from db import Base
from search import fold


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _fulltext(name: str, column: str) -> Index:
    return Index(name, column, mysql_prefix="FULLTEXT", mariadb_prefix="FULLTEXT")


quote_tags = Table(
    "quote_tags",
    Base.metadata,
    Column("quote_id", ForeignKey("quote.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", ForeignKey("tag.id", ondelete="CASCADE"), primary_key=True, index=True),
)


class Author(Base):
    """One row per name; the column's collation decides which spellings are the same author (José = Jose)."""

    __tablename__ = "author"
    __table_args__ = (_fulltext("ft_author_name", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True)
    quote_count: Mapped[int] = mapped_column(default=0, server_default="0")


class Tag(Base):
    __tablename__ = "tag"
    __table_args__ = (
        _fulltext("ft_tag_name", "name"),
        Index("ix_tag_count", text("quote_count DESC"), "name"),  # the public tag list's order
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True)
    quote_count: Mapped[int] = mapped_column(default=0, server_default="0")


class Quote(Base):
    __tablename__ = "quote"
    __table_args__ = (_fulltext("ft_quote_text", "text"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    text: Mapped[str] = mapped_column(Text)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("author.id", ondelete="SET NULL"), index=True)
    language: Mapped[str] = mapped_column(CHAR(2), index=True)
    source: Mapped[str | None] = mapped_column(String(100))  # the collection it came with
    citation: Mapped[str | None] = mapped_column(String(500))  # where it is written: work, page, issue
    # The import pipeline's scratch: the German dump's topic, cleaned, then turned into a tag and emptied.
    category: Mapped[str | None] = mapped_column(String(500))
    # Exact duplicates are found by this hash; the database keeps it true when the text changes.
    # (MariaDB takes no NOT NULL on a generated column.)
    text_hash: Mapped[int | None] = mapped_column(
        INTEGER(unsigned=True), Computed("CRC32(text)", persisted=True), index=True
    )
    created_at: Mapped[datetime] = mapped_column(default=_now)
    updated_at: Mapped[datetime] = mapped_column(default=_now, onupdate=_now)

    author: Mapped[Author | None] = relationship()
    tags: Mapped[list[Tag]] = relationship(secondary=quote_tags, order_by=Tag.name)


class AdminUser(Base):
    __tablename__ = "admin_user"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(100), unique=True)
    password_hash: Mapped[str] = mapped_column(String(256))
    # Raised by a sign-out and a new password: every token issued before carries the old one.
    session_version: Mapped[int] = mapped_column(default=0, server_default="0")


class Setting(Base):
    __tablename__ = "setting"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str | None] = mapped_column(Text)


class BackupLog(Base):
    __tablename__ = "backup_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    ran_at: Mapped[datetime] = mapped_column(default=_now, index=True)
    level: Mapped[str] = mapped_column(String(10))
    message: Mapped[str] = mapped_column(String(500))


class Names:
    """Ids of authors or tags by name, created when missing: `ensure` many at once (one SELECT and one
    INSERT), `id` one. The dict is keyed by `fold`, Python's guess at the column's collation; whenever
    the guess leaves a name without an id, the database is asked, so its collation has the last word."""

    def __init__(self, session: Session, model: type[Author] | type[Tag]) -> None:
        self.session, self.model, self.ids = session, model, {}

    @staticmethod
    def clean(name: str | None) -> str:
        return (name or "").strip()[:200].strip()

    def _load(self, names: list[str]) -> None:
        for start in range(0, len(names), 1000):
            asked = select(self.model.id, self.model.name).where(self.model.name.in_(names[start : start + 1000]))
            for row_id, stored in self.session.execute(asked):
                self.ids.setdefault(fold(stored), row_id)

    def ensure(self, names: Iterable[str | None]) -> None:
        unknown = {}
        for name in map(self.clean, names):
            if name and fold(name) not in self.ids:
                unknown.setdefault(fold(name), name)  # the first spelling is the one stored
        if not unknown:
            return
        self._load(list(unknown.values()))
        missing = [name for key, name in unknown.items() if key not in self.ids]
        if missing:
            self.session.execute(insert(self.model).prefix_with("IGNORE"), [{"name": name} for name in missing])
            self._load(missing)
        for key, name in unknown.items():
            if key not in self.ids:  # the database equates what fold() tells apart
                self.ids[key] = self.session.scalar(select(self.model.id).where(self.model.name == name))

    def id(self, name: str | None) -> int | None:
        self.ensure([name])
        return self.ids.get(fold(self.clean(name)))


def get_setting(session: Session, key: str, default: str | None = None) -> str | None:
    row = session.get(Setting, key)
    return row.value if row else default


def set_setting(session: Session, key: str, value: str | None) -> None:
    """Not committed: the caller's transaction decides. One statement, so two requests cannot both insert."""
    session.execute(upsert(Setting).values(key=key, value=value).on_duplicate_key_update(value=value))
    session.expire_all()  # a Setting read earlier in this session is stale now
