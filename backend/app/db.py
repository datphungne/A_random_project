"""Bảng dữ liệu. Bảng nào chứa dữ liệu khách hàng đều có workspace_id để lọc, sau này bật RLS trên PostgreSQL."""
from __future__ import annotations

import secrets
import time
from pathlib import Path

from sqlalchemy import JSON, BigInteger, ForeignKey, Integer, String, Text, UniqueConstraint, create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

now = lambda: int(time.time())
new_id = lambda: secrets.token_hex(16)


class Base(DeclarativeBase):
    type_annotation_map = {dict: JSON, list: JSON, int: BigInteger}


def _parent(table: str):
    return mapped_column(ForeignKey(f"{table}.id", ondelete="CASCADE"), index=True)


class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    email: Mapped[str | None] = mapped_column(String(320), unique=True)  # trống là khách dùng thử
    name: Mapped[str] = mapped_column(String(200))
    password: Mapped[str | None] = mapped_column(String(200))
    tries: Mapped[int] = mapped_column(default=0)
    locked_until: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[int] = mapped_column(default=now)


class Workspace(Base):
    """Ngăn dữ liệu của một công ty. data có khuôn của DataSchema trong web/src/lib/model.ts."""
    __tablename__ = "workspaces"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    version: Mapped[int] = mapped_column(default=0)
    data: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    updated_at: Mapped[int] = mapped_column(default=now)


class Membership(Base):
    __tablename__ = "memberships"
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True)
    workspace_id: Mapped[str] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True, index=True)
    role: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[int] = mapped_column(default=now)


class Session(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = _parent("accounts")
    workspace_id: Mapped[str] = _parent("workspaces")
    expires_at: Mapped[int]


class Invite(Base):
    __tablename__ = "invites"
    __table_args__ = (UniqueConstraint("workspace_id", "email"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    workspace_id: Mapped[str] = _parent("workspaces")
    email: Mapped[str] = mapped_column(String(320))
    role: Mapped[str] = mapped_column(String(20))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[int]


class StoredFile(Base):
    """id do giao diện đặt nên chỉ duy nhất trong một ngăn."""
    __tablename__ = "files"
    workspace_id: Mapped[str] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True)
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    size: Mapped[int]
    created_at: Mapped[int] = mapped_column(default=now)


class Analysis(Base):
    __tablename__ = "analyses"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    workspace_id: Mapped[str] = _parent("workspaces")
    state: Mapped[str] = mapped_column(String(10), default="running", index=True)
    stage: Mapped[str] = mapped_column(String(10), default="read")
    done: Mapped[int] = mapped_column(default=0)
    total: Mapped[int] = mapped_column(default=0)
    error: Mapped[str | None] = mapped_column(String(500))
    pages: Mapped[list | None]
    ocr_pages: Mapped[list | None]
    result: Mapped[dict | None]
    created_at: Mapped[int] = mapped_column(default=now)


class Code(Base):
    """Mã duyệt và mã đặt lại mật khẩu. Chỉ giữ bản băm."""
    __tablename__ = "codes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    kind: Mapped[str] = mapped_column(String(10))
    subject: Mapped[str] = mapped_column(String(300), index=True)
    code_hash: Mapped[str] = mapped_column(String(64), index=True)
    tries: Mapped[int] = mapped_column(default=0)
    expires_at: Mapped[int]


class Audit(Base):
    __tablename__ = "audit"
    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    workspace_id: Mapped[str] = _parent("workspaces")
    who: Mapped[str] = mapped_column(String(600))
    text: Mapped[str] = mapped_column(String(1000))
    at: Mapped[int] = mapped_column(default=now)


class Outbox(Base):
    __tablename__ = "outbox"
    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(200), unique=True)
    recipient: Mapped[str] = mapped_column(String(320))
    subject: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(10), default="waiting", index=True)
    tries: Mapped[int] = mapped_column(default=0)
    next_at: Mapped[int] = mapped_column(default=0)


class NetworkProfile(Base):
    """Công ty đồng ý hiện với khách hàng khác. Chỉ chứa phần được phép công khai."""
    __tablename__ = "network"
    workspace_id: Mapped[str] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True)
    profile: Mapped[dict]
    contact: Mapped[str] = mapped_column(String(320))
    updated_at: Mapped[int] = mapped_column(default=now)


def connect(url: str) -> Engine:
    sqlite = url.startswith("sqlite")
    engine = create_engine(url, pool_pre_ping=True, connect_args={"check_same_thread": False, "timeout": 15} if sqlite else {})
    if sqlite:
        @event.listens_for(engine, "connect")
        def _pragma(conn, _record):
            for line in ("journal_mode=WAL", "foreign_keys=ON"):
                conn.execute(f"PRAGMA {line}")
    return engine


def migrate(engine: Engine) -> None:
    """Đưa bảng lên bản mới nhất, giữ nguyên dữ liệu đang có."""
    from alembic import command
    from alembic.config import Config
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with engine.begin() as conn:
        config.attributes["connection"] = conn
        command.upgrade(config, "head")
