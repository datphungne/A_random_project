"""Hai bản quy tắc phải cho cùng kết quả. Đáp án do bản TypeScript xuất ra từ hồ sơ mẫu 171 trang."""
import gzip
import json
from pathlib import Path

import pytest

from app.extract import confirm_by_rule, extract, quote_matches
from app.providers import read_pdf
from app.search import search

GOLD = json.loads(gzip.decompress((Path(__file__).parent / "fixtures/ho-so-mau.json.gz").read_bytes()))
PDF = Path(__file__).parents[2] / "web/public/ho-so-mau.pdf"


@pytest.mark.parametrize("loose,key", [(False, "extract"), (True, "loose")])
def test_trich_giong_ban_giao_dien(loose, key):
    assert extract(GOLD["pages"], loose) == GOLD[key]


def test_kiem_cheo_giong_ban_giao_dien():
    assert confirm_by_rule(GOLD["pages"], GOLD["extract"]["criteria"], []) == GOLD["confirmed"]


@pytest.mark.parametrize("question,expected", GOLD["search"])
def test_tim_giong_ban_giao_dien(question, expected):
    assert search(GOLD["pages"], question) == expected


def test_kiem_cheo_bat_loi():
    c = next(x for x in GOLD["extract"]["criteria"] if x["field"] == "avg_revenue")
    review = lambda ocr=(), **patch: confirm_by_rule(GOLD["pages"], [{**c, **patch}], list(ocr))[0]["review"]
    assert [review(), review(value=9), review(page=1), review(ocr=[c["page"]])] == ["agree", "differ", "none", "none"]
    assert not quote_matches(GOLD["pages"], 9999, c["quote"])


def test_doc_pdf_that_ra_du_tieu_chi():
    seen = []
    reading = read_pdf(1500)(PDF, lambda done, total: seen.append((done, total)))
    found = extract(reading.pages)
    keys = ("field", "value", "jv", "page", "nature", "sinceYear")
    slim = lambda items: [{k: c.get(k) for k in keys} for c in items]
    assert seen[-1] == (171, 171)
    assert slim(found["criteria"]) == slim(GOLD["extract"]["criteria"])
    assert found["scannedPages"] == GOLD["extract"]["scannedPages"]
    assert {c["review"] for c in confirm_by_rule(reading.pages, found["criteria"], [])} == {"agree"}
