"""Việc chạy nền: gửi thư chờ và nhắc hạn mỗi sáng. Sau này Airflow gọi thẳng hai hàm remind và deliver."""
from __future__ import annotations

import logging
import threading
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session as Db

from . import rules
from .config import Settings
from .db import Account, Membership, Workspace
from .mail import Send, deliver, queue

log = logging.getLogger("wecanbid.jobs")
MORNING, TICK_S = 7, 30


def remind(engine: Engine, web: str, today: str) -> int:
    """Mỗi người nhận nhiều nhất một thư một ngày, và chỉ khi có việc gấp."""
    count = 0
    with Db(engine) as db:
        for workspace_id in db.scalars(select(Workspace.id).where(Workspace.data.is_not(None))).all():
            people = db.scalars(select(Account).join(Membership, Membership.account_id == Account.id).where(Membership.workspace_id == workspace_id, Account.email.is_not(None))).all()
            if not people:
                continue
            try:
                urgent = [n for n in rules.run("notices", data=db.get(Workspace, workspace_id).data, today=today) if n["urgent"]]
            except rules.RulesError:
                log.exception("Không tính được việc cần nhắc của %s", workspace_id)
                continue
            for person in people if urgent else []:
                lines = [f"- {n['title']}: {n['detail']}\n  {web}{n['href']}" for n in urgent]
                queue(db, f"remind:{workspace_id}:{person.id}:{today}", person.email, f"{len(urgent)} việc gấp hôm nay", "\n".join([f"Chào {person.name},", "", *lines]))
                count += 1
            db.commit()
    return count


class Background:
    def __init__(self, engine: Engine, settings: Settings, send: Send) -> None:
        self._stop, self._reminded = threading.Event(), ""
        self._engine, self._settings, self._send = engine, settings, send
        self._thread = threading.Thread(target=self._loop, name="viec-nen", daemon=True)
        self._thread.start()

    def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                day = rules.today()
                if self._settings.reminders and self._reminded != day and datetime.now(rules.VIETNAM).hour >= MORNING:
                    remind(self._engine, self._settings.web_origins[0], day)
                    self._reminded = day
                deliver(self._engine, self._send)
            except Exception:
                log.exception("Việc nền bị lỗi, sẽ thử lại")
            self._stop.wait(TICK_S)

    def close(self) -> None:
        self._stop.set()
        self._thread.join(25)
