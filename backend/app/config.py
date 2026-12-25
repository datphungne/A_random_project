"""Mọi cấu hình lấy từ biến môi trường, sai thì dừng ngay lúc khởi động."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

MB = 1024 * 1024


@dataclass(frozen=True)
class Settings:
    database_url: str = "sqlite:///data/app.db"
    data_dir: Path = Path("data")
    web_origins: tuple[str, ...] = ("http://localhost:3210",)
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    allow_guests: bool = True
    max_upload_bytes: int = 60 * MB
    max_pages: int = 1500
    # Tên bộ nối cho từng khớp, xem app/providers.py
    reader: str = "local"
    extractor: str = "local"
    checker: str = "local"
    assistant: str = "local"
    leads: str = "none"
    runner: str = "local"
    mailer: str = "none"  # none hoặc smtp
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = field(default="", repr=False)
    mail_from: str = ""
    reminders: bool = True

    def __post_init__(self) -> None:
        if self.cookie_samesite not in ("lax", "strict", "none"):
            raise ValueError("COOKIE_SAMESITE chỉ nhận lax, strict hoặc none")
        if self.cookie_samesite == "none" and not self.cookie_secure:
            raise ValueError("COOKIE_SAMESITE=none cần COOKIE_SECURE=1")
        if "*" in self.web_origins:
            raise ValueError("WEB_ORIGINS phải ghi rõ từng địa chỉ vì phiên đăng nhập đi bằng cookie")
        if self.mailer not in ("none", "smtp"):
            raise ValueError("MAILER chỉ nhận none hoặc smtp")
        if self.mailer == "smtp" and not (self.smtp_host and self.mail_from):
            raise ValueError("MAILER=smtp cần SMTP_HOST và MAIL_FROM")

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(Path(__file__).parents[1] / ".env")  # biến môi trường có sẵn được ưu tiên
        env = os.environ.get
        flag = lambda key, default: env(key, default).lower() in ("1", "true", "yes")
        return cls(
            database_url=env("DATABASE_URL", cls.database_url), data_dir=Path(env("DATA_DIR", "data")),
            web_origins=tuple(o.strip().rstrip("/") for o in env("WEB_ORIGINS", cls.web_origins[0]).split(",") if o.strip()),
            cookie_secure=flag("COOKIE_SECURE", "0"), cookie_samesite=env("COOKIE_SAMESITE", "lax").lower(), allow_guests=flag("ALLOW_GUESTS", "1"),
            max_upload_bytes=int(env("MAX_UPLOAD_MB", "60")) * MB, max_pages=int(env("MAX_PAGES", "1500")),
            **{k: env(k.upper(), getattr(cls, k)) for k in ("reader", "extractor", "checker", "assistant", "leads", "runner", "mailer", "smtp_host", "smtp_user", "smtp_password", "mail_from")},
            smtp_port=int(env("SMTP_PORT", "587")), reminders=flag("REMINDERS", "1"),
        )
