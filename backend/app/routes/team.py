"""Duyệt bằng mã, quên mật khẩu, nhật ký thao tác và mạng lưới đối tác."""
from __future__ import annotations

import secrets
from datetime import datetime, timezone
from hashlib import sha256

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import delete, select, update

from .. import rules
from ..access import DbDep, Director, Owner, UserDep, digest, hash_password, limited, note
from ..db import Account, Audit, Code, NetworkProfile, Session, Workspace, now
from ..mail import queue
from ..schemas import Approval, ApprovalConfirm, PasswordReset, PasswordResetStart

router = APIRouter(prefix="/v1", tags=["Đội"])
CODE_S, RESET_S, MAX_CODE_TRIES = 300, 3600, 5


def _put_code(db, kind: str, subject: str, secret: str, lifetime: int) -> None:
    db.execute(delete(Code).where((Code.expires_at <= now()) | ((Code.kind == kind) & (Code.subject == subject))))
    db.add(Code(kind=kind, subject=subject, code_hash=digest(secret), expires_at=now() + lifetime))


@router.post("/approvals", status_code=201)
def start_approval(body: Approval, request: Request, user: Director, db: DbDep) -> dict:
    """Gửi mã 6 số tới email người duyệt. Chưa nối email thì trả mã ra màn hình, chỉ khi chạy trên máy cá nhân."""
    settings = request.app.state.settings
    request.app.state.limits.hit(f"otp:{user.account.id}", 10, 600)
    mailed = settings.mailer != "none" and not user.guest
    if not mailed and settings.cookie_secure:
        raise HTTPException(503, "Máy chủ chưa nối email nên chưa gửi được mã.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    _put_code(db, "approve", f"{user.account.id}:{user.workspace_id}:{body.tenderId}:{body.criterionId}", code, CODE_S)
    if mailed:
        queue(db, f"otp:{secrets.token_hex(8)}", user.account.email, "Mã duyệt văn bản hỏi", f"Mã của bạn là {code}, dùng trong 5 phút. Nếu bạn không yêu cầu, hãy bỏ qua thư này.")
    db.commit()
    return {"mailed": mailed, "code": None if mailed else code}


@router.post("/approvals/confirm")
def confirm_approval(body: ApprovalConfirm, user: Director, db: DbDep) -> dict:
    subject = f"{user.account.id}:{user.workspace_id}:{body.tenderId}:{body.criterionId}"
    row = db.scalar(select(Code).where(Code.kind == "approve", Code.subject == subject, Code.expires_at > now()))
    if not row or row.tries >= MAX_CODE_TRIES:
        raise HTTPException(409, "Mã đã hết hạn. Hãy lấy mã mới.")
    if not secrets.compare_digest(row.code_hash, digest(body.code)):
        row.tries += 1
        db.commit()
        raise HTTPException(422, "Mã chưa đúng.")
    workspace = db.get(Workspace, user.workspace_id)
    result = rules.run("approve", data=workspace.data, tenderId=body.tenderId, criterionId=body.criterionId, now=rules.stamp())
    if "error" in result:
        raise HTTPException(409, result["error"])
    done = db.execute(update(Workspace).where(Workspace.id == workspace.id, Workspace.version == workspace.version)
                      .values(data=result["data"], version=workspace.version + 1, updated_at=now()).execution_options(synchronize_session=False)).rowcount
    if not done:
        raise HTTPException(409, "Dữ liệu vừa được người khác sửa. Hãy thử lại.")
    db.delete(row)
    note(db, user, f"Duyệt văn bản hỏi của gói {result['title']}")
    db.commit()
    return {"ok": True}


@router.post("/password-resets", status_code=202, dependencies=[limited("reset", 5, 3600)])
def start_reset(body: PasswordResetStart, request: Request, db: DbDep) -> dict:
    """Trả lời như nhau dù email có tài khoản hay không."""
    settings = request.app.state.settings
    if settings.mailer == "none":
        raise HTTPException(503, "Máy chủ chưa nối email nên chưa lấy lại được mật khẩu.")
    if account := db.scalar(select(Account).where(Account.email == body.email)):
        token = secrets.token_urlsafe(32)
        _put_code(db, "reset", account.id, token, RESET_S)
        queue(db, f"reset:{secrets.token_hex(8)}", account.email, "Đặt lại mật khẩu", f"Mở đường dẫn sau trong vòng một giờ để đặt mật khẩu mới:\n{settings.web_origins[0]}/password#{token}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này.")
        db.commit()
    return {"ok": True}


@router.post("/password-resets/confirm", dependencies=[limited("reset-confirm", 20, 3600)])
def finish_reset(body: PasswordReset, db: DbDep) -> dict:
    row = db.scalar(select(Code).where(Code.kind == "reset", Code.code_hash == digest(body.token), Code.expires_at > now()))
    if not row:
        raise HTTPException(404, "Đường dẫn này đã dùng rồi hoặc hết hạn.")
    db.execute(update(Account).where(Account.id == row.subject).values(password=hash_password(body.password), tries=0, locked_until=0))
    db.execute(delete(Session).where(Session.account_id == row.subject))
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/audit")
def audit(user: Director, db: DbDep) -> list[dict]:
    rows = db.scalars(select(Audit).where(Audit.workspace_id == user.workspace_id).order_by(Audit.id.desc()).limit(100)).all()
    return [{"id": r.id, "at": datetime.fromtimestamp(r.at, timezone.utc).isoformat(), "who": r.who, "text": r.text} for r in rows]


def public_profile(workspace_id: str, data: dict) -> dict:
    """Chỉ số liệu cần để chấm. Không đưa mã số thuế, địa chỉ, người, giấy tờ và tên hợp đồng."""
    company, key = data["company"], "n" + sha256(f"mang-luoi:{workspace_id}".encode()).hexdigest()[:12]
    return {"id": key, "name": company["name"], "facts": company["facts"], "verified": [],
            "contracts": [{"id": f"{key}-{i}", "name": f"Hợp đồng {c['nature']}", "nature": c["nature"], "value": c["value"], "year": c["year"], "verified": False} for i, c in enumerate(company["contracts"])]}


@router.get("/network")
def network(user: UserDep, db: DbDep) -> dict:
    rows = db.scalars(select(NetworkProfile).order_by(NetworkProfile.updated_at.desc()).limit(500)).all()
    return {"listed": any(r.workspace_id == user.workspace_id for r in rows), "firms": [{"firm": r.profile, "contact": r.contact} for r in rows if r.workspace_id != user.workspace_id]}


@router.put("/network", status_code=204)
def join_network(user: Owner, db: DbDep) -> None:
    data = db.get(Workspace, user.workspace_id).data
    if user.guest or not data:
        raise HTTPException(409, "Hãy tạo tài khoản và khai năng lực trước.")
    db.merge(NetworkProfile(workspace_id=user.workspace_id, profile=public_profile(user.workspace_id, data), contact=user.account.email, updated_at=now()))
    note(db, user, "Cho công ty hiện trong mạng lưới đối tác")
    db.commit()


@router.delete("/network", status_code=204)
def leave_network(user: Owner, db: DbDep) -> None:
    db.execute(delete(NetworkProfile).where(NetworkProfile.workspace_id == user.workspace_id))
    note(db, user, "Rút công ty khỏi mạng lưới đối tác")
    db.commit()
