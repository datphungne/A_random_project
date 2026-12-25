"""Chạy: uvicorn --factory app.main:create_app --port 8000"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text, update
from sqlalchemy.orm import Session as Db

from . import providers
from .access import RateLimit, sweep
from .config import Settings
from .db import Analysis, connect, migrate
from .files import DiskFiles
from .jobs import Background
from .mail import smtp
from .pipeline import LocalRunner, Pipeline
from .routes import accounts, team, work

log = logging.getLogger("wecanbid")
SAFE = ("GET", "HEAD", "OPTIONS")
SMALL_BODY = 8 * 1024 * 1024


def _guard(app: FastAPI, settings: Settings) -> None:
    @app.middleware("http")
    async def guard(request: Request, call_next):
        """Chặn yêu cầu từ trang lạ (CSRF) và thân quá lớn trước khi đọc nó."""
        reply = lambda status, detail: JSONResponse({"detail": detail}, status)
        origin = request.headers.get("origin")
        if request.method not in SAFE and origin and origin not in settings.web_origins:
            return reply(403, "Yêu cầu đến từ trang lạ.")
        if "transfer-encoding" in request.headers:
            return reply(411, "Thiếu độ dài nội dung.")
        limit = settings.max_upload_bytes + 64 * 1024 if request.headers.get("content-type", "").startswith("multipart/") else SMALL_BODY
        length = request.headers.get("content-length", "0")
        if not length.isdigit() or int(length) > limit:
            return reply(413, "Tệp quá lớn.")
        try:
            response = await call_next(request)
        except Exception:
            log.exception("Lỗi khi xử lý %s %s", request.method, request.url.path)
            return reply(500, "Máy chủ gặp lỗi. Thử lại sau.")
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response


def create_app(settings: Settings | None = None, using: providers.Providers | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    using = using or providers.build(settings)
    if settings.runner != "local":
        raise ValueError(f"RUNNER={settings.runner} chưa có bản chạy. Đang có: local")
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    engine, files = connect(settings.database_url), DiskFiles(settings.data_dir)
    migrate(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        with Db(engine) as db:
            db.execute(update(Analysis).where(Analysis.state == "running").values(state="failed", error="Máy chủ khởi động lại khi đang đọc. Hãy nạp lại hồ sơ."))
            db.commit()
            sweep(db, files)
        app.state.runner = LocalRunner(Pipeline(engine, files, using))
        background = Background(engine, settings, smtp(settings)) if settings.mailer == "smtp" else None
        yield
        if background:
            background.close()
        app.state.runner.close()
        engine.dispose()

    app = FastAPI(title="We Can Bid API", version="0.1.0", lifespan=lifespan)
    app.state.settings, app.state.engine, app.state.files, app.state.providers, app.state.limits = settings, engine, files, using, RateLimit()
    _guard(app, settings)
    # Thêm sau cùng để nằm ngoài cùng: phản hồi lỗi cũng phải có tiêu đề CORS thì giao diện mới đọc được
    app.add_middleware(CORSMiddleware, allow_origins=list(settings.web_origins), allow_credentials=True, allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type"])
    app.include_router(accounts.router)
    app.include_router(work.router)
    app.include_router(team.router)

    @app.get("/v1/health")
    def health() -> dict:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"ok": True, "providers": {k: getattr(settings, k) for k in (*providers.PROVIDERS, "runner", "mailer")}}
    return app
