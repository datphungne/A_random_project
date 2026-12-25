"""Hộp thư đi: ghi vào CSDL trước, gửi sau, gửi hỏng thì thử lại. MAILER=smtp dùng được với mọi nhà cung cấp SMTP."""
from __future__ import annotations

import logging
import smtplib
from collections.abc import Callable
from email.message import EmailMessage

from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session as Db

from .config import Settings
from .db import Outbox, now

log = logging.getLogger("wecanbid.mail")
MAX_TRIES = 6
Send = Callable[[str, str, str], None]


def smtp(settings: Settings) -> Send:
    def send(to: str, subject: str, body: str) -> None:
        message = EmailMessage()
        message["From"], message["To"], message["Subject"] = settings.mail_from, to, subject
        message.set_content(body)
        kind = smtplib.SMTP_SSL if settings.smtp_port == 465 else smtplib.SMTP
        with kind(settings.smtp_host, settings.smtp_port, timeout=20) as server:
            if settings.smtp_port != 465:
                server.starttls()
            if settings.smtp_user:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(message)
    return send


def queue(db: Db, key: str, to: str, subject: str, body: str) -> None:
    """key trùng thì bỏ qua, để không ai nhận một thư hai lần."""
    if not db.scalar(select(Outbox.id).where(Outbox.key == key)):
        db.add(Outbox(key=key, recipient=to, subject=subject, body=body))


def deliver(engine: Engine, send: Send) -> int:
    sent = 0
    with Db(engine) as db:
        for row in db.scalars(select(Outbox).where(Outbox.state == "waiting", Outbox.next_at <= now()).order_by(Outbox.id).limit(50)).all():
            try:
                send(row.recipient, row.subject, row.body)
                row.state, row.body = "sent", ""  # thư có thể chứa mã, gửi xong thì xóa
                sent += 1
            except (OSError, smtplib.SMTPException):
                log.exception("Chưa gửi được thư %s", row.id)
                row.tries += 1
                row.next_at = now() + 60 * 2 ** row.tries
                if row.tries >= MAX_TRIES:
                    row.state, row.body = "failed", ""
            db.commit()
    return sent
