"""Tìm đoạn trả lời trong hồ sơ bằng BM25. Bản Python của web/src/lib/search.ts. Sau này: Qdrant và BGE-M3."""
from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter

from .extract import normalize

STOP = set("là và của các có được cho trong với theo thì này đó khi hay hoặc nào gì bao nhiêu phải không những một về tại từ đến bị ra sao mình tôi gói thầu".split())
SIZE = 340


def _canonical(text: str) -> str:
    return unicodedata.normalize("NFC", text.lower()).replace("hồ sơ dự thầu", "hsdt").replace("hồ sơ mời thầu", "hsmt")


def _terms(text: str) -> list[str]:
    """Từ đơn và cặp từ liền nhau, vì nghĩa tiếng Việt thường nằm ở cặp."""
    words = [w for w in re.split(r"[\W_]+", _canonical(text)) if w]
    return [w for w in words if w not in STOP and len(w) > 1] + [f"{a} {b}" for a, b in zip(words, words[1:]) if a not in STOP and b not in STOP]


def _split(page: str) -> list[str]:
    out: list[str] = []
    for s in re.split(r"(?<=[.;:]) ", normalize(page)):
        if out and len(out[-1]) + len(s) < SIZE:
            out[-1] = f"{out[-1]} {s}"
        else:
            out.append(s)
    return [s for s in out if len(s) > 30]


def _weigh(text: str) -> float:
    """Người hỏi thường cần con số cụ thể, không cần dòng trống của biểu mẫu."""
    return (1.5 if re.search(r"\d[\d.,]* ?(?:ngày|tháng|năm|giờ|VND|đồng|%)", text, re.I) else 1) * (0.4 if re.search(r"_{2,}|\[ ?ghi", text, re.I) else 1)


def search(pages: list[str], question: str, limit: int = 3) -> list[dict]:
    """Không đoạn nào chứa ít nhất một nửa từ khóa thì trả về rỗng thay vì đoán."""
    query = list(dict.fromkeys(_terms(question)))
    single = [t for t in query if " " not in t]
    if not single:
        return []
    passages = [(i, text, Counter(_terms(text))) for i, page in enumerate(pages, 1) for text in _split(re.sub(rf"^{i}\s+", "", page.lstrip()))]
    seen = Counter(t for _, _, count in passages for t in count)
    average = sum(sum(c.values()) for _, _, c in passages) / (len(passages) or 1)
    letter = r"[^\W\d_]"
    stated = re.compile(rf"[\W_]+(?:{letter}+[\W_]+){{0,2}}?".join(map(re.escape, single)) + r"[^.;:]{0,12}?(?::| là )", re.I)

    def score(text: str, count: Counter) -> float:
        size, total = sum(count.values()), 0.0
        for t in query:
            if f := count[t]:
                total += math.log(1 + (len(passages) - seen[t] + 0.5) / (seen[t] + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * size / average))
        return _weigh(text) * (2 if stated.search(_canonical(text)) else 1) * total

    def focus(text: str) -> str:
        at = stated.search(_canonical(text))
        if not at or len(_canonical(text)) != len(text):
            return text
        before = text[:at.start()]
        return re.sub("^- ", "", text[max(0, *(i + len(s) for s in (" - ", "; ", ". ") if (i := before.rfind(s)) >= 0), 0):])

    hits = [(score(text, count), page, text) for page, text, count in passages if sum(t in count for t in single) * 2 >= len(single)]
    return [{"page": page, "text": focus(text)} for _, page, text in sorted(hits, key=lambda h: -h[0])[:limit]]
