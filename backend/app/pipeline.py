"""Đọc một hồ sơ qua ba bước. Mỗi bước tự lấy đầu vào từ CSDL và ghi kết quả lại, nên Airflow gọi từng bước được."""
from __future__ import annotations

import logging
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import update
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session as Db

from .db import Analysis
from .files import DiskFiles
from .providers import Providers, Reading, UserError
from .schemas import Extraction

log = logging.getLogger("wecanbid.pipeline")
REPORT_EVERY = 0.5  # giây, khỏi ghi CSDL từng trang
pdf_key = lambda analysis_id: f"analysis-{analysis_id}.pdf"


class Pipeline:
    def __init__(self, engine: Engine, files: DiskFiles, providers: Providers) -> None:
        self._engine, self._files, self._providers = engine, files, providers
        self.steps: dict[str, Callable[[str], None]] = {"read": self._read, "extract": self._extract, "confirm": self._confirm}

    def _save(self, analysis_id: str, **values) -> None:
        with Db(self._engine) as db, db.begin():
            db.execute(update(Analysis).where(Analysis.id == analysis_id, Analysis.state == "running").values(**values))

    def _load(self, analysis_id: str) -> Analysis:
        with Db(self._engine, expire_on_commit=False) as db:
            row = db.get(Analysis, analysis_id)
            if row is None:
                raise LookupError(f"Không còn lượt phân tích {analysis_id}")
            return row

    def _reading(self, row: Analysis) -> Reading:
        return Reading(row.pages or [], row.ocr_pages or [])

    def _read(self, analysis_id: str) -> None:
        row, last = self._load(analysis_id), 0.0

        def report(done: int, total: int) -> None:
            nonlocal last
            if done == total or time.monotonic() - last > REPORT_EVERY:
                last = time.monotonic()
                self._save(analysis_id, done=done, total=total)
        reading = self._providers.read(self._files.path(row.workspace_id, pdf_key(analysis_id)), report)
        self._save(analysis_id, pages=reading.pages, ocr_pages=reading.ocr_pages)

    def _extract(self, analysis_id: str) -> None:
        found = self._providers.extract(self._reading(self._load(analysis_id)))
        self._save(analysis_id, result=Extraction.model_validate(found).as_json())

    def _confirm(self, analysis_id: str) -> None:
        row = self._load(analysis_id)
        result = row.result or {}
        checked = {c["id"]: c for c in self._providers.check(self._reading(row), result["criteria"])}
        # Bước kiểm chỉ được thêm nhận xét, không được sửa hay bỏ tiêu chí
        criteria = [{**c, "review": checked.get(c["id"], {}).get("review", "none"), "reviewNote": checked.get(c["id"], {}).get("reviewNote")} for c in result["criteria"]]
        self._save(analysis_id, result=Extraction.model_validate({**result, "criteria": criteria}).as_json(), state="done")

    def run(self, analysis_id: str) -> None:
        try:
            for stage, step in self.steps.items():
                self._save(analysis_id, stage=stage, done=0, total=0)
                step(analysis_id)
        except UserError as error:
            self._save(analysis_id, state="failed", error=str(error))
        except LookupError:
            log.info("Lượt phân tích %s đã bị xóa khi đang chạy", analysis_id)
        except Exception:
            log.exception("Lượt phân tích %s bị lỗi", analysis_id)
            self._save(analysis_id, state="failed", error="Chưa đọc được hồ sơ này. Thử lại sau ít phút.")


class LocalRunner:
    """Một luồng, chạy lần lượt: PDFium không an toàn đa luồng và hồ sơ lớn tốn bộ nhớ. Sau này: Airflow."""

    def __init__(self, pipeline: Pipeline) -> None:
        self._pipeline, self._pool = pipeline, ThreadPoolExecutor(1, "doc-ho-so")

    def submit(self, analysis_id: str) -> None:
        self._pool.submit(self._pipeline.run, analysis_id)

    def close(self) -> None:
        self._pool.shutdown(wait=True, cancel_futures=True)
