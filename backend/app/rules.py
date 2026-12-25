"""Gọi bộ quy tắc của web (rules/rules.mjs). Một nguồn duy nhất, nên máy chủ và màn hình không chấm lệch nhau."""
from __future__ import annotations

import json
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "rules" / "rules.mjs"
TIMEOUT_S = 15
VIETNAM = timezone(timedelta(hours=7))
today = lambda: datetime.now(VIETNAM).date().isoformat()
stamp = lambda: datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class RulesError(RuntimeError):
    pass


def run(op: str, **values):
    try:
        done = subprocess.run(["node", str(SCRIPT)], input=json.dumps({"op": op, **values}), capture_output=True, text=True, encoding="utf-8", timeout=TIMEOUT_S)
    except FileNotFoundError as error:
        raise RulesError("Máy chủ cần Node 22 trở lên để chạy bộ quy tắc") from error
    if done.returncode:
        raise RulesError(f"Bộ quy tắc lỗi khi chạy {op}: {done.stderr[-800:]}")
    return json.loads(done.stdout)
