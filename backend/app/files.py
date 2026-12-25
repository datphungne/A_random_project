"""Kho tệp trên đĩa. Sau này thay bằng SeaweedFS với cùng bốn hàm."""
from __future__ import annotations

import os
import secrets
import shutil
from pathlib import Path
from typing import BinaryIO


class DiskFiles:
    def __init__(self, root: Path) -> None:
        self._root = root.resolve() / "files"

    def path(self, workspace: str, key: str) -> Path:
        path = (self._root / workspace / key).resolve()
        if path.parent != self._root / workspace or path.parent.parent != self._root:
            raise ValueError("Mã tệp không hợp lệ")
        return path

    def save(self, workspace: str, key: str, source: BinaryIO) -> int:
        """Ghi ra tệp tạm rồi đổi tên, để không bao giờ có tệp dở dang."""
        path = self.path(workspace, key)
        path.parent.mkdir(parents=True, exist_ok=True)
        draft = path.with_name(f".{secrets.token_hex(8)}")
        try:
            with draft.open("wb") as out:
                shutil.copyfileobj(source, out)
            os.replace(draft, path)
        finally:
            draft.unlink(missing_ok=True)
        return path.stat().st_size

    def delete(self, workspace: str, key: str) -> None:
        self.path(workspace, key).unlink(missing_ok=True)

    def delete_all(self, workspace: str) -> None:
        folder = self.path(workspace, "x").parent
        if folder.exists():
            shutil.rmtree(folder)
