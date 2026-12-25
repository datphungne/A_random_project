"""Trích tiêu chí năng lực bằng quy tắc, không gọi AI. Bản Python của web/src/lib/extract.ts, tests/test_rules.py so hai bên."""
from __future__ import annotations

import re
import unicodedata

MIN_CHARS = 40
MONEY = r"([\d.]{5,}) ?(?:Đ?VND|đồng|VNĐ)"
_REVENUE = "Doanh thu bình quân"
# Trường, tên, phép so, quy tắc liên danh, mẫu câu
DETECTORS = [
    ("no_failed_contract", "Không bỏ dở hợp đồng", "true", "each", r"nhà thầu không có hợp đồng[^.]*?không hoàn thành do lỗi của nhà thầu"),
    ("tax_done", "Đã nộp thuế", "true", "each", r"Đã thực hiện nghĩa vụ kê khai thuế,? nộp thuế[^.]*"),
    ("net_worth", "Tài sản ròng dương", ">", "each", r"Giá trị tài sản ròng của nhà thầu[^.]*?phải dương"),
    ("avg_revenue", "Doanh thu bình quân hằng năm", ">=", "total", rf"{_REVENUE} hằng năm(?:(?!{_REVENUE}).){{0,320}}?tối thiểu là:? ?{MONEY}"),
    ("credit", "Nguồn lực tài chính cho gói thầu", ">=", "total",
     rf"(?:tài sản có khả năng thanh khoản cao|yêu cầu về nguồn lực tài chính)(?:(?!{_REVENUE}).){{0,420}}?giá trị (?:tối thiểu )?là:? ?{MONEY}"),
    ("largest_similar_contract", "Hợp đồng tương tự", ">=", "each_share", rf"(?:Có tính chất tương tự[^;]*; ?-? ?)?Có quy mô \(giá trị\) tối thiểu:? ?{MONEY}"),
    ("warranty", "Khả năng bảo hành, bảo trì", "true", "total", r"Nhà thầu phải chứng minh khả năng thực hiện nghĩa vụ bảo hành[^:.]*"),
]


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFC", text).replace("-\n", "-")
    text = re.sub(r"\s+", " ", re.sub(r"\(\d{1,2}\)", " ", text))
    return re.sub(r"\s+([.,;:])", r"\1", text).strip()


def _fold(text: str) -> str:
    """Bỏ dấu mà giữ nguyên độ dài, để vị trí khớp vẫn chỉ đúng chỗ trong chữ gốc."""
    return "".join({"đ": "d", "Đ": "D"}.get(c) or unicodedata.normalize("NFD", c)[0] for c in text)


def _finder(loose: bool):
    """Chữ nhận dạng từ ảnh hay sai dấu nên so khớp không phân biệt dấu."""
    if loose:
        return lambda pattern, text: re.search(_fold(pattern), _fold(text), re.I)
    return lambda pattern, text: re.search(pattern, text, re.I)


def _joint_rule(tail: str, fallback: str) -> str:
    match = re.search(r"Phải thỏa mãn yêu cầu này (Không áp dụng|Phải thỏa mãn)", tail, re.I)
    if not match:
        return fallback
    if match[1].lower() != "không áp dụng":
        return "total"
    return "each_share" if re.search("tương đương với phần công việc", tail[match.start():match.start() + 160], re.I) else "each"


def _table_span(pages: list[str], loose: bool) -> tuple[int, int] | None:
    find, joint = _finder(loose), r"độc ?lập" if loose else "Nhà thầu liên danh"
    start = next((i for i, p in enumerate(pages) if find("BẢNG TIÊU CHUẨN ĐÁNH GIÁ VỀ NĂNG LỰC", p) and find(joint, p)), None)
    if start is None:
        return None
    notes = next((i for i, p in enumerate(pages) if i > start and find(r"^(?:\d+ )?Ghi chú:", p)), None)
    return start, min(start + 4, len(pages)) if notes is None else notes


def _criteria(pages: list[str], start: int, end: int, loose: bool) -> list[dict]:
    find, starts, text, out = _finder(loose), [], "", []
    for page in pages[start:end]:
        starts.append(len(text))
        text += f"{page} "
    for field, name, op, jv, pattern in DETECTORS:
        match = find(pattern, text)
        if not match:
            continue
        a, b = match.span()
        quote = text[a:b].strip()
        value = int(re.sub(r"\D", "", match[1])) if match.re.groups else (True if op == "true" else 0)
        item = {"id": field, "field": field, "name": name, "op": op, "value": value, "jv": jv if loose else _joint_rule(text[b:b + 900], jv),
                "page": start + sum(s <= a for s in starts), "quote": quote}
        if field == "largest_similar_contract":
            if nature := find(r"Có tính chất tương tự:? ([^;]+);", quote):
                item["nature"] = quote[nature.start(1):nature.end(1)]
            if since := find(r"từ ngày \d+ tháng \d+ năm (\d{4})", text[max(0, a - 420):a]):
                item["sinceYear"] = int(since[1])
        out.append(item)
    return out


_MUST = re.compile("tối thiểu|không được|bị loại|không đạt", re.I)
_SKIP = re.compile("thông thường|trường hợp nhà thầu|được coi là|coi là|công thức|sử dụng tiêu chí|gian lận|được yêu cầu về", re.I)


def _leftovers(pages: list[str], end: int, criteria: list[dict]) -> list[dict]:
    """Câu bắt buộc chưa gắn với tiêu chí nào, để người dùng tự xem."""
    stop = next((i for i, p in enumerate(pages) if i > end and re.search(r"^(?:\d+ )?(?:Phần|Chương) ", p, re.I)), min(end + 25, len(pages)))
    out = []
    for number, page in enumerate(pages[end:stop], end + 1):
        for s in map(str.strip, re.split(r"(?<=[.;]) (?=[-A-ZĐÀ-Ỹ(])", page)):
            if not 45 < len(s) < 420 or not _MUST.search(s) or re.search(r"[\[\]_]", s) or _SKIP.search(s):
                continue
            if any(s in c["quote"] or c["quote"] in s for c in criteria):
                continue
            out.append({"page": number, "text": re.sub(rf"^{number} (?:\d{{1,2}} )?", "", re.sub(r"^-? ?", "", s))})
    return out


def _kind(front: str) -> str:
    has = lambda words: re.search(words, front, re.I)
    if has("PHI TƯ VẤN"):
        return "non_consulting"
    return "works" if has("XÂY LẮP") else "goods" if has("HÀNG HÓA") else "consulting" if has("TƯ VẤN") else "unknown"


def extract(raw_pages: list[str], loose: bool = False) -> dict:
    """loose: hồ sơ có trang nhận dạng từ ảnh."""
    pages = [normalize(p) for p in raw_pages]
    front = " ".join(pages[:3])
    name = re.search(r"Tên gói thầu(?: \([^)]*\))?: ?(.{5,260}?) ?(?:Dự án|Tên dự án|Phát hành|Chủ đầu tư)", front, re.I)
    span = _table_span(pages, loose)
    criteria = _criteria(pages, *span, loose) if span else []
    return {"name": name[1] if name else None, "kind": _kind(front), "criteria": criteria, "leftovers": _leftovers(pages, span[1], criteria) if span else [],
            "scannedPages": [i for i, p in enumerate(pages, 1) if len(p) < MIN_CHARS]}


def quote_matches(raw_pages: list[str], page: int | None, quote: str) -> bool:
    """Câu trích phải khớp nguyên văn với đúng trang, hoặc vắt sang trang sau."""
    if not page or not quote.strip() or not 0 < page <= len(raw_pages):
        return False
    return normalize(quote).lower() in " ".join(map(normalize, raw_pages[page - 1:page + 1])).lower()


def confirm_by_rule(pages: list[str], criteria: list[dict], ocr_pages: list[int]) -> list[dict]:
    def review(c: dict) -> dict:
        if c["page"] in ocr_pages:
            return {"review": "none", "reviewNote": "Chữ nhận dạng từ ảnh nên có thể sai."}
        if not quote_matches(pages, c["page"], c["quote"]):
            return {"review": "none", "reviewNote": "Câu trích chưa khớp với trang gốc."}
        numbers = [re.sub(r"\D", "", x) for x in re.findall(r"\d[\d.,]*", c["quote"])]
        if c["op"] == ">=" and str(c["value"]) not in numbers:
            return {"review": "differ", "reviewNote": "Con số không nằm trong câu trích."}
        return {"review": "agree"}
    return [{**c, **review(c)} for c in criteria]
