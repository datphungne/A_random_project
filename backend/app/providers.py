"""Các khớp nối. Mỗi khớp có bản chạy tại chỗ, bản thật cắm vào sau bằng cách thêm một dòng ở bảng PROVIDERS.

Chọn bằng biến môi trường, ví dụ READER=smartreader. Tên chưa có bản chạy thì máy chủ dừng ngay lúc khởi động.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from .config import Settings
from .extract import confirm_by_rule, extract
from .search import search

OnPage = Callable[[int, int], None]


class UserError(Exception):
    """Lỗi có thể đưa thẳng cho người dùng đọc."""


@dataclass(frozen=True)
class Reading:
    pages: list[str]
    ocr_pages: list[int]  # các trang đọc từ ảnh, chữ có thể sai


class Reader(Protocol):
    def __call__(self, path: Path, on_page: OnPage) -> Reading: ...


class Extractor(Protocol):
    def __call__(self, reading: Reading) -> dict: ...  # khuôn schemas.Extraction


class Checker(Protocol):
    def __call__(self, reading: Reading, criteria: list[dict]) -> list[dict]: ...  # thêm review và reviewNote


class Assistant(Protocol):
    def __call__(self, pages: list[str], question: str) -> dict: ...  # khuôn schemas.Answer


class LeadSource(Protocol):
    def __call__(self) -> list[dict]: ...  # khuôn schemas.Lead


def read_pdf(max_pages: int) -> Reader:
    """Lấy lớp chữ có sẵn trong PDF. Trang scan ra trống và được báo trong scannedPages."""
    import pypdfium2 as pdfium  # PDFium không an toàn đa luồng: chỉ một luồng của app/pipeline.py gọi hàm này

    def read(path: Path, on_page: OnPage) -> Reading:
        try:
            doc = pdfium.PdfDocument(path)
        except pdfium.PdfiumError as error:
            raise UserError("Tệp PDF bị hỏng hoặc có mật khẩu." if "password" not in str(error).lower() else "Tệp PDF có mật khẩu. Hãy bỏ mật khẩu rồi nạp lại.") from error
        try:
            total, pages = len(doc), []
            if total > max_pages:
                raise UserError(f"Hồ sơ có {total} trang, vượt mức {max_pages} trang.")
            for i in range(total):
                page = doc[i]
                text = page.get_textpage()
                pages.append(text.get_text_bounded().replace("\r\n", "\n").replace("\ufffe", "-").replace("\x00", ""))
                text.close()
                page.close()
                on_page(i + 1, total)
            return Reading(pages, [])
        finally:
            doc.close()
    return read


def answer_from_text(pages: list[str], question: str) -> dict:
    found = search(pages, question)
    if not found:
        return {"text": "Không tìm thấy trong hồ sơ. Thử dùng từ khác, hoặc hỏi bên mời thầu.", "sources": []}
    return {"text": "Hồ sơ ghi như sau:" if len(found) == 1 else f"Có {len(found)} đoạn liên quan trong hồ sơ:", "sources": found}


@dataclass(frozen=True)
class Providers:
    read: Reader
    extract: Extractor
    check: Checker
    answer: Assistant
    leads: LeadSource


PROVIDERS: dict[str, dict[str, Callable[[Settings], Callable]]] = {
    "reader": {"local": lambda s: read_pdf(s.max_pages)},  # smartreader: VNPT SmartReader
    "extractor": {"local": lambda s: lambda r: extract(r.pages, loose=bool(r.ocr_pages))},  # llm: qua AI Gateway
    "checker": {"local": lambda s: lambda r, criteria: confirm_by_rule(r.pages, criteria, r.ocr_pages)},  # smartbot: VNPT SmartBot
    "assistant": {"local": lambda s: answer_from_text},  # smartbot
    "leads": {"none": lambda s: lambda: []},  # nguồn tin mời thầu
}


def build(settings: Settings) -> Providers:
    def pick(slot: str) -> Callable:
        name, known = getattr(settings, slot), PROVIDERS[slot]
        if name not in known:
            raise ValueError(f"{slot.upper()}={name} chưa có bản chạy. Đang có: {', '.join(known)}")
        return known[name](settings)
    return Providers(*(pick(slot) for slot in ("reader", "extractor", "checker", "assistant", "leads")))
