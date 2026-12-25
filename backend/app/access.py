"""Phiên đăng nhập, mật khẩu, quyền và giới hạn tần suất."""
from __future__ import annotations

import hashlib
import math
import secrets
import threading
import time
from collections import defaultdict, deque
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as Db

from .db import Account, Analysis, Audit, Membership, Session, Workspace, now
from .files import DiskFiles

COOKIE = "wcb_session"
REMEMBER_S, SHORT_S, GUEST_S = 30 * 86_400, 86_400, 86_400
MAX_TRIES, LOCK_S = 5, 30
_hasher = PasswordHasher()
_DUMMY = _hasher.hash(secrets.token_hex(8))
digest = lambda token: hashlib.sha256(token.encode()).hexdigest()
hash_password = _hasher.hash


def get_db(request: Request) -> Iterator[Db]:
    with Db(request.app.state.engine, expire_on_commit=False) as db:
        yield db


DbDep = Annotated[Db, Depends(get_db)]


@dataclass(frozen=True)
class User:
    account: Account
    workspace_id: str
    role: str
    token_hash: str

    @property
    def guest(self) -> bool:
        return self.account.email is None


def current_user(request: Request, db: DbDep) -> User:
    token = request.cookies.get(COOKIE)
    row = token and db.execute(
        select(Account, Session, Membership.role).join(Session, Session.account_id == Account.id)
        .join(Membership, (Membership.account_id == Account.id) & (Membership.workspace_id == Session.workspace_id))
        .where(Session.token_hash == digest(token), Session.expires_at > now())).first()
    if not row:
        raise HTTPException(401, "Hãy đăng nhập.")
    account, session, role = row
    return User(account, session.workspace_id, role, session.token_hash)


UserDep = Annotated[User, Depends(current_user)]


def need(*roles: str):
    def check(user: UserDep) -> User:
        if user.role not in roles:
            raise HTTPException(403, "Bạn không có quyền làm việc này.")
        return user
    return Depends(check)


Editor = Annotated[User, need("owner", "director", "staff")]
Director = Annotated[User, need("owner", "director")]
Owner = Annotated[User, need("owner")]


def note(db: Db, user: User, text: str) -> None:
    db.add(Audit(workspace_id=user.workspace_id, who=user.account.name + (f" ({user.account.email})" if user.account.email else ""), text=text[:1000]))


def check_password(db: Db, account: Account | None, password: str, message: str) -> None:
    """Email không tồn tại cũng tốn thời gian như sai mật khẩu, để không dò được ai có tài khoản."""
    if account and account.locked_until > now():
        raise HTTPException(429, f"Sai quá nhiều lần. Thử lại sau {account.locked_until - now()} giây.")
    try:
        ok = _hasher.verify((account and account.password) or _DUMMY, password) and account is not None
    except (VerificationError, InvalidHashError):
        ok = False
    if account:
        tries = 0 if ok else account.tries + 1
        account.locked_until = now() + LOCK_S if tries >= MAX_TRIES else 0
        account.tries = tries % MAX_TRIES
        db.commit()
    if not ok:
        raise HTTPException(401, message)


def open_session(request: Request, response: Response, db: Db, account_id: str, workspace_id: str, lifetime: int, keep: bool) -> None:
    token = secrets.token_urlsafe(32)
    db.add(Session(token_hash=digest(token), account_id=account_id, workspace_id=workspace_id, expires_at=now() + lifetime))
    settings = request.app.state.settings
    response.set_cookie(COOKIE, token, httponly=True, secure=settings.cookie_secure, samesite=settings.cookie_samesite, max_age=lifetime if keep else None, path="/")


def new_workspace(db: Db, account: Account) -> str:
    workspace = Workspace()
    db.add_all([account, workspace])
    db.flush()
    db.add(Membership(account_id=account.id, workspace_id=workspace.id, role="owner"))
    return workspace.id


def remove_account(db: Db, files: DiskFiles, account: Account) -> None:
    """Xóa tài khoản cùng các ngăn mà người đó làm chủ."""
    owned = db.scalars(select(Membership.workspace_id).where(Membership.account_id == account.id, Membership.role == "owner")).all()
    db.execute(delete(Workspace).where(Workspace.id.in_(owned)))
    db.execute(delete(Account).where(Account.id == account.id))
    db.commit()
    for workspace_id in owned:
        files.delete_all(workspace_id)


def sweep(db: Db, files: DiskFiles) -> None:
    """Dọn phiên hết hạn và khách dùng thử không còn phiên nào."""
    db.execute(delete(Session).where(Session.expires_at <= now()))
    db.commit()
    for guest in db.scalars(select(Account).where(Account.email.is_(None), Account.created_at < now() - 60, ~select(Session).where(Session.account_id == Account.id).exists())).all():
        remove_account(db, files, guest)


class RateLimit:
    """Đếm trong bộ nhớ của một tiến trình. Chạy nhiều máy thì chuyển sang cổng API."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str, limit: int, seconds: int) -> None:
        at = time.monotonic()
        with self._lock:
            if len(self._hits) > 10_000:
                self._hits.clear()
            hits = self._hits[key]
            while hits and hits[0] <= at - seconds:
                hits.popleft()
            if len(hits) >= limit:
                raise HTTPException(429, "Đang có nhiều yêu cầu. Thử lại sau ít phút.", headers={"Retry-After": str(math.ceil(hits[0] + seconds - at))})
            hits.append(at)


def limited(name: str, limit: int, seconds: int):
    def check(request: Request) -> None:
        request.app.state.limits.hit(f"{name}:{request.client.host if request.client else '?'}", limit, seconds)
    return Depends(check)


def running_count(db: Db, workspace_id: str) -> int:
    return len(db.scalars(select(Analysis.id).where(Analysis.workspace_id == workspace_id, Analysis.state == "running")).all())
