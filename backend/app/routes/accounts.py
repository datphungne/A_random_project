"""Tài khoản, phiên đăng nhập và thành viên."""
from __future__ import annotations

import secrets

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from ..access import (COOKIE, GUEST_S, REMEMBER_S, SHORT_S, DbDep, Owner, UserDep, check_password, digest, hash_password, limited, new_workspace, note,
                      open_session, remove_account, sweep)
from ..db import Account, Invite, Membership, Session, now
from ..mail import queue
from ..schemas import AccountChange, Confirm, InviteAccept, InviteNew, LogIn, RoleChange, SignUp

router = APIRouter(prefix="/v1", tags=["Tài khoản"])
INVITE_S = 7 * 86_400


def _me(account: Account, workspace_id: str, role: str) -> dict:
    return {"id": account.id, "email": account.email or "", "name": account.name, "guest": account.email is None, "workspaceId": workspace_id, "role": role}


@router.post("/accounts", status_code=201, dependencies=[limited("signup", 10, 3600)])
def sign_up(body: SignUp, request: Request, response: Response, db: DbDep) -> dict:
    account = Account(email=body.email, name=body.name, password=hash_password(body.password))
    try:
        workspace_id = new_workspace(db, account)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Email này đã có tài khoản.") from error
    open_session(request, response, db, account.id, workspace_id, REMEMBER_S if body.remember else SHORT_S, body.remember)
    db.commit()
    return _me(account, workspace_id, "owner")


@router.post("/sessions", status_code=201, dependencies=[limited("login", 20, 60)])
def log_in(body: LogIn, request: Request, response: Response, db: DbDep) -> dict:
    account = db.scalar(select(Account).where(Account.email == body.email))
    check_password(db, account, body.password, "Email hoặc mật khẩu không đúng.")
    # Vào ngăn mới nhất, để người được mời mở đúng ngăn của đội chứ không phải ngăn riêng còn trống
    first = db.scalar(select(Membership).where(Membership.account_id == account.id).order_by(Membership.created_at.desc(), Membership.role == "owner"))
    open_session(request, response, db, account.id, first.workspace_id, REMEMBER_S if body.remember else SHORT_S, body.remember)
    db.commit()
    return _me(account, first.workspace_id, first.role)


@router.post("/sessions/guest", status_code=201, dependencies=[limited("guest", 20, 3600)])
def guest(request: Request, response: Response, db: DbDep) -> dict:
    if not request.app.state.settings.allow_guests:
        raise HTTPException(403, "Máy chủ này không cho dùng thử. Hãy đăng nhập.")
    sweep(db, request.app.state.files)
    account = Account(name="Khách")
    workspace_id = new_workspace(db, account)
    open_session(request, response, db, account.id, workspace_id, GUEST_S, False)
    db.commit()
    return _me(account, workspace_id, "owner")


@router.delete("/sessions/current", status_code=204)
def log_out(request: Request, response: Response, db: DbDep) -> None:
    if token := request.cookies.get(COOKIE):
        db.execute(delete(Session).where(Session.token_hash == digest(token)))
        db.commit()
    settings = request.app.state.settings
    response.delete_cookie(COOKIE, path="/", secure=settings.cookie_secure, httponly=True, samesite=settings.cookie_samesite)


@router.get("/me")
def me(user: UserDep) -> dict:
    return _me(user.account, user.workspace_id, user.role)


@router.patch("/me")
def change_me(body: AccountChange, user: UserDep, db: DbDep) -> dict:
    account = db.get(Account, user.account.id)
    if body.newPassword:
        if user.guest:
            raise HTTPException(403, "Khách dùng thử không có mật khẩu.")
        check_password(db, account, body.password or "", "Mật khẩu hiện tại không đúng.")
        account.password = hash_password(body.newPassword)
        # Đổi mật khẩu thì mọi thiết bị khác phải đăng nhập lại
        db.execute(delete(Session).where(Session.account_id == account.id, Session.token_hash != user.token_hash))
    if body.name:
        account.name = body.name
    db.commit()
    return _me(account, user.workspace_id, user.role)


@router.delete("/me", status_code=204)
def delete_me(body: Confirm, request: Request, user: UserDep, db: DbDep) -> None:
    account = db.get(Account, user.account.id)
    if not user.guest:
        check_password(db, account, body.password, "Mật khẩu không đúng.")
    remove_account(db, request.app.state.files, account)


@router.get("/members")
def members(user: UserDep, db: DbDep) -> dict:
    rows = db.execute(select(Account, Membership.role).join(Membership, Membership.account_id == Account.id).where(Membership.workspace_id == user.workspace_id)).all()
    invites = db.scalars(select(Invite).where(Invite.workspace_id == user.workspace_id, Invite.expires_at > now())).all()
    return {"members": [{"id": a.id, "name": a.name, "email": a.email or "", "role": role} for a, role in rows],
            "invites": [{"id": i.id, "email": i.email, "role": i.role} for i in invites]}


@router.post("/invites", status_code=201)
def invite(body: InviteNew, request: Request, user: Owner, db: DbDep) -> dict:
    """Trả đường dẫn mời một lần. Có nối email thì gửi luôn, chưa nối thì chủ tài khoản tự gửi."""
    if user.guest:
        raise HTTPException(403, "Hãy tạo tài khoản trước khi mời người khác.")
    if db.scalar(select(Membership).join(Account, Account.id == Membership.account_id).where(Membership.workspace_id == user.workspace_id, Account.email == body.email)):
        raise HTTPException(409, "Người này đã có trong đội.")
    token = secrets.token_urlsafe(32)
    db.execute(delete(Invite).where(Invite.workspace_id == user.workspace_id, Invite.email == body.email))
    row = Invite(workspace_id=user.workspace_id, email=body.email, role=body.role, token_hash=digest(token), expires_at=now() + INVITE_S)
    db.add(row)
    note(db, user, f"Mời {body.email}")
    settings = request.app.state.settings
    link, mailed = f"{settings.web_origins[0]}/join#{token}", settings.mailer != "none"
    if mailed:
        queue(db, f"invite:{secrets.token_hex(8)}", body.email, "Lời mời vào đội dự thầu", f"{user.account.name} mời bạn cùng làm hồ sơ dự thầu. Đăng nhập bằng email này rồi mở đường dẫn sau trong vòng 7 ngày:\n{link}")
    db.commit()
    return {"id": row.id, "email": row.email, "role": row.role, "link": link, "mailed": mailed}


@router.delete("/invites/{invite_id}", status_code=204)
def cancel_invite(invite_id: str, user: Owner, db: DbDep) -> None:
    db.execute(delete(Invite).where(Invite.id == invite_id, Invite.workspace_id == user.workspace_id))
    db.commit()


@router.post("/invites/accept")
def accept(body: InviteAccept, user: UserDep, db: DbDep) -> dict:
    row = db.scalar(select(Invite).where(Invite.token_hash == digest(body.token), Invite.expires_at > now()))
    if not row or row.email != user.account.email:
        raise HTTPException(404, "Lời mời không còn dùng được, hoặc được gửi cho email khác.")
    joined, role = row.workspace_id, row.role
    db.add(Membership(account_id=user.account.id, workspace_id=joined, role=role))
    db.execute(update(Session).where(Session.token_hash == user.token_hash).values(workspace_id=joined))
    db.delete(row)
    db.commit()
    return _me(user.account, joined, role)


def _member(db, user, account_id: str) -> Membership:
    row = db.get(Membership, (account_id, user.workspace_id))
    if not row:
        raise HTTPException(404, "Không có người này trong đội.")
    if row.role == "owner":
        raise HTTPException(409, "Không đổi được quyền của chủ tài khoản.")
    return row


@router.patch("/members/{account_id}")
def change_role(account_id: str, body: RoleChange, user: Owner, db: DbDep) -> dict:
    _member(db, user, account_id).role = body.role
    note(db, user, f"Đổi vai của {db.get(Account, account_id).email}")
    db.commit()
    return {"id": account_id, "role": body.role}


@router.delete("/members/{account_id}", status_code=204)
def remove_member(account_id: str, user: Owner, db: DbDep) -> None:
    db.delete(_member(db, user, account_id))
    note(db, user, f"Gỡ {db.get(Account, account_id).email} khỏi đội")
    db.execute(delete(Session).where(Session.account_id == account_id, Session.workspace_id == user.workspace_id))
    db.commit()
