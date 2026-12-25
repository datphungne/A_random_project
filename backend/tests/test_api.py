import json
import time
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session as Db

from app.config import Settings
from app.db import Analysis, Outbox, Session
from app.jobs import remind
from app.mail import deliver, smtp
from app.main import create_app
from app.providers import Providers, Reading, UserError, answer_from_text, build
from app.schemas import Lead

PDF = b"%PDF-1.7 mau"
CRITERION = {"id": "tax_done", "field": "tax_done", "name": "Đã nộp thuế", "op": "true", "value": True, "jv": "each", "page": 1, "quote": "nộp thuế"}
FOUND = {"name": "Gói A", "kind": "goods", "criteria": [CRITERION], "leftovers": [], "scannedPages": []}
PAGES = ["Thời gian thực hiện hợp đồng là 30 ngày kể từ ngày ký hợp đồng này."]
DATA = json.loads((Path(__file__).parent / "fixtures/du-lieu-mau.json").read_text(encoding="utf-8"))


def fakes(**change):
    return Providers(**{"read": lambda path, on_page: Reading(PAGES, []), "extract": lambda r: FOUND, "check": lambda r, cs: [{**c, "review": "agree"} for c in cs],
                        "answer": answer_from_text, "leads": lambda: [], **change})


@pytest.fixture
def start(tmp_path):
    opened = []

    def run(using=None, **settings):
        app = create_app(Settings(database_url=f"sqlite:///{(tmp_path / 'a.db').as_posix()}", data_dir=tmp_path, **settings), using or fakes())
        server = TestClient(app)
        server.__enter__()
        opened.append(server)
        return server
    yield run
    for server in opened:
        server.__exit__(None, None, None)


def join(server, email, name="An"):
    """Mỗi người một trình duyệt riêng, chung một máy chủ."""
    client = TestClient(server.app)
    assert client.post("/v1/accounts", json={"name": name, "email": email, "password": "mat-khau-1"}).status_code == 201
    return client


def finish(client, analysis_id):
    for _ in range(200):
        job = client.get(f"/v1/analyses/{analysis_id}").json()
        if job["state"] != "running":
            return job
        time.sleep(0.01)
    raise AssertionError("Đọc quá lâu")


upload = lambda client, content=PDF: client.post("/v1/analyses", files={"file": ("a.pdf", content)})


def test_chua_dang_nhap_thi_khong_vao_duoc(start):
    c = start()
    assert c.get("/v1/health").json()["ok"]
    for method, path in [("GET", "me"), ("GET", "workspace"), ("GET", "files/a"), ("GET", "analyses/a"), ("GET", "leads"), ("GET", "members")]:
        assert c.request(method, f"/v1/{path}").status_code == 401, path
    assert upload(c).status_code == 401


def test_tai_khoan_tron_vong(start):
    c = join(start(), "An@Example.com")
    assert c.get("/v1/me").json() | {"id": "", "workspaceId": ""} == {"id": "", "email": "an@example.com", "name": "An", "guest": False, "workspaceId": "", "role": "owner"}
    other = TestClient(c.app)
    assert other.post("/v1/accounts", json={"name": "B", "email": "an@example.com", "password": "mat-khau-2"}).status_code == 409
    login = lambda who, password: who.post("/v1/sessions", json={"email": "an@example.com", "password": password, "remember": True})
    cookie = login(other, "mat-khau-1").headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "max-age" in cookie
    assert c.patch("/v1/me", json={"newPassword": "mat-khau-moi", "password": "sai"}).status_code == 401
    assert c.patch("/v1/me", json={"name": "Bình", "newPassword": "mat-khau-moi", "password": "mat-khau-1"}).json()["name"] == "Bình"
    assert other.get("/v1/me").status_code == 401 and c.get("/v1/me").status_code == 200
    assert login(other, "mat-khau-1").status_code == 401 and login(other, "mat-khau-moi").status_code == 201
    c.delete("/v1/sessions/current")
    assert c.get("/v1/me").status_code == 401
    assert other.request("DELETE", "/v1/me", json={"password": "mat-khau-moi"}).status_code == 204
    assert login(other, "mat-khau-moi").status_code == 401


def test_khoa_khi_sai_mat_khau_nhieu_lan(start):
    c = join(start(), "a@example.com")
    codes = [c.post("/v1/sessions", json={"email": "a@example.com", "password": "sai"}).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]


def test_phien_het_han(start):
    c = join(start(), "a@example.com")
    with Db(c.app.state.engine) as db:
        db.execute(update(Session).values(expires_at=1))
        db.commit()
    assert c.get("/v1/me").status_code == 401


def test_luu_du_lieu_khong_ghi_de_nhau(start):
    c = join(start(), "a@example.com")
    assert c.get("/v1/workspace").json() == {"version": 0, "role": "owner", "data": None}
    put = lambda version, data=DATA: c.put("/v1/workspace", json={"version": version, "data": data})
    assert put(0).json() == {"version": 1}
    assert put(0).status_code == 409
    assert put(1, {"company": 1}).status_code == 422
    assert c.get("/v1/workspace").json()["data"] == DATA
    assert c.get("/v1/tenders/phan-mem/evaluation").json()["outcome"] == "blocked" and c.get("/v1/tenders/khong-co/evaluation").status_code == 404


def test_cong_ty_nay_khong_thay_du_lieu_cong_ty_kia(start):
    server = start()
    a, b = join(server, "a@example.com"), join(server, "b@example.com")
    job = upload(a).json()["id"]
    finish(a, job)
    a.put("/v1/files/f1", files={"file": ("x", b"bi mat")})
    a.put("/v1/workspace", json={"version": 0, "data": DATA})
    assert a.get("/v1/files/f1").content == b"bi mat"
    assert [b.get(f"/v1/analyses/{job}").status_code, b.post(f"/v1/analyses/{job}/questions", json={"question": "x"}).status_code, b.delete(f"/v1/analyses/{job}").status_code] == [404] * 3
    assert b.get("/v1/files/f1").status_code == 404
    b.delete("/v1/files/f1")
    assert a.get("/v1/files/f1").status_code == 200
    assert b.get("/v1/workspace").json()["data"] is None


def test_moi_nguoi_va_quyen(start):
    server = start()
    boss, guest = join(server, "a@example.com"), join(server, "b@example.com", "Bình")
    stranger = join(server, "c@example.com")
    token = boss.post("/v1/invites", json={"email": "b@example.com", "role": "viewer"}).json()["link"].split("#")[1]
    assert stranger.post("/v1/invites/accept", json={"token": token}).status_code == 404
    me = guest.post("/v1/invites/accept", json={"token": token}).json()
    assert me["role"] == "viewer" and guest.post("/v1/invites/accept", json={"token": token}).status_code == 404
    save = lambda version: guest.put("/v1/workspace", json={"version": version, "data": DATA}).status_code
    assert [guest.get("/v1/workspace").status_code, save(0), upload(guest).status_code, guest.post("/v1/invites", json={"email": "d@example.com", "role": "staff"}).status_code] == [200, 403, 403, 403]
    assert boss.patch(f"/v1/members/{me['id']}", json={"role": "staff"}).status_code == 200 and save(0) == 200
    assert boss.delete(f"/v1/members/{boss.get('/v1/me').json()['id']}").status_code == 409
    assert boss.delete(f"/v1/members/{me['id']}").status_code == 204 and guest.get("/v1/me").status_code == 401


def test_doc_ho_so_roi_hoi(start):
    c = join(start(), "a@example.com")
    first = upload(c)
    assert first.status_code == 202 and first.json()["state"] == "running"
    job = finish(c, first.json()["id"])
    assert job["state"] == "done" and job["error"] is None
    assert job["result"] == {**FOUND, "pages": PAGES, "checker": "Quy tắc", "criteria": [{**CRITERION, "review": "agree"}]}
    ask = lambda q: c.post(f"/v1/analyses/{job['id']}/questions", json={"question": q})
    assert ask("thời gian thực hiện hợp đồng").json()["sources"][0]["page"] == 1
    assert ask("xe cứu thương").json()["sources"] == []
    assert ask("  ").status_code == 422
    assert c.delete(f"/v1/analyses/{job['id']}").status_code == 204 and ask("x").status_code == 404


def test_bo_kiem_cheo_khong_duoc_sua_tieu_chi_va_quen_thi_la_chua_xac_nhan(start):
    checks = [lambda r, cs: [], lambda r, cs: [{**cs[0], "review": "agree", "quote": "bịa", "value": False}]]
    out = []
    for i, check in enumerate(checks):
        c = join(start(fakes(check=check)), f"a{i}@example.com")
        out.append(finish(c, upload(c).json()["id"])["result"]["criteria"][0])
    assert out == [{**CRITERION, "review": "none"}, {**CRITERION, "review": "agree"}]


@pytest.mark.parametrize("change,message", [
    ({"read": lambda p, on: (_ for _ in ()).throw(UserError("Tệp PDF có mật khẩu."))}, "Tệp PDF có mật khẩu."),
    ({"read": lambda p, on: 1 / 0}, "Chưa đọc được hồ sơ này. Thử lại sau ít phút."),
    ({"extract": lambda r: {"criteria": "AI trả sai khuôn"}}, "Chưa đọc được hồ sơ này. Thử lại sau ít phút."),
])
def test_doc_hong_thi_bao_cau_doc_duoc(start, change, message):
    c = join(start(fakes(**change)), "a@example.com")
    job = finish(c, upload(c).json()["id"])
    assert (job["state"], job["error"], job["result"]) == ("failed", message, None)


def test_chan_tep_sai_tep_lon_va_trang_la(start):
    c = join(start(max_upload_bytes=1000), "a@example.com")
    assert upload(c, b"khong phai pdf").status_code == 415
    assert upload(c, PDF + b"x" * 80_000).status_code == 413
    assert c.post("/v1/sessions/guest", headers={"Origin": "https://la.example"}).status_code == 403
    ok = c.get("/v1/me", headers={"Origin": "http://localhost:3210"})
    assert ok.headers["access-control-allow-origin"] == "http://localhost:3210"
    assert c.put("/v1/files/..%2Fa", files={"file": ("x", b"1")}).status_code in (404, 422)
    assert c.put("/v1/files/analysis-1", files={"file": ("x", b"1")}).status_code == 422


def test_gioi_han_so_ho_so_doc_cung_luc(start):
    import threading
    gate = threading.Event()
    c = join(start(fakes(read=lambda p, on: (gate.wait(5), Reading(PAGES, []))[1])), "a@example.com")
    ids = [upload(c).json()["id"] for _ in range(2)]
    assert upload(c).status_code == 429 and c.delete(f"/v1/analyses/{ids[0]}").status_code == 409
    gate.set()
    assert {finish(c, i)["state"] for i in ids} == {"done"}


def test_khach_dung_thu_va_don_dep(start):
    c = start()
    me = c.post("/v1/sessions/guest").json()
    assert me["guest"] and upload(c).status_code == 202
    assert c.post("/v1/invites", json={"email": "b@example.com", "role": "staff"}).status_code == 403
    assert TestClient(start(allow_guests=False).app).post("/v1/sessions/guest").status_code == 403


def test_khoi_dong_lai_thi_bao_luot_dang_do(start):
    c = join(start(), "a@example.com")
    workspace = c.get("/v1/me").json()["workspaceId"]
    with Db(c.app.state.engine) as db:
        db.add(Analysis(id="dang-do", workspace_id=workspace))
        db.commit()
    again = TestClient(start().app, cookies=c.cookies)
    assert again.get("/v1/analyses/dang-do").json()["state"] == "failed"


def test_bo_noi_chua_co_thi_dung_ngay(tmp_path):
    with pytest.raises(ValueError, match="READER=smartreader chưa có bản chạy"):
        build(Settings(reader="smartreader"))
    with pytest.raises(ValueError):
        Settings(web_origins=("*",))
    with pytest.raises(ValueError):
        Settings(cookie_samesite="none")


def test_tin_moi_thau_dung_khuon(start):
    lead = Lead(id="1", name="Gói A", buyer="", kind="goods", nature="", value=None, closing=None, revenue=None, contract=None).model_dump()
    assert join(start(fakes(leads=lambda: [lead])), "a@example.com").get("/v1/leads").json() == [lead]


def with_ask(status, letter="Kính gửi"):
    first = {**DATA["tenders"][0], "asks": {"avg_revenue": {"status": status, "at": "2026-12-24"}}, "letters": {"avg_revenue": letter}}
    return {**DATA, "tenders": [first, *DATA["tenders"][1:]]}


def team(server, role):
    boss, other = join(server, "sep@example.com"), join(server, "nv@example.com", "Bình")
    link = boss.post("/v1/invites", json={"email": "nv@example.com", "role": role}).json()["link"]
    assert other.post("/v1/invites/accept", json={"token": link.split("#")[1]}).status_code == 200
    return boss, other


def test_nhan_vien_khong_tu_duyet_duoc(start):
    boss, staff = team(start(), "staff")
    put = lambda who, version, data: who.put("/v1/workspace", json={"version": version, "data": data}).status_code
    ids = {"tenderId": "phan-mem", "criterionId": "avg_revenue"}
    assert [put(staff, 0, with_ask("pending")), put(staff, 1, with_ask("approved")), put(staff, 1, with_ask("sent"))] == [200, 403, 403]
    assert staff.post("/v1/approvals", json=ids).status_code == 403
    code = boss.post("/v1/approvals", json=ids).json()["code"]
    wrong = "000000" if code != "000000" else "111111"
    assert boss.post("/v1/approvals/confirm", json={**ids, "code": wrong}).status_code == 422
    assert boss.post("/v1/approvals/confirm", json={**ids, "code": code}).status_code == 200
    assert boss.post("/v1/approvals/confirm", json={**ids, "code": code}).status_code == 409
    saved = staff.get("/v1/workspace").json()
    assert saved["version"] == 2 and saved["data"]["tenders"][0]["asks"]["avg_revenue"]["status"] == "approved"
    edited = {**saved["data"], "tenders": [{**saved["data"]["tenders"][0], "letters": {"avg_revenue": "sửa sau khi duyệt"}}]}
    assert put(staff, 2, edited) == 403
    assert "Duyệt văn bản hỏi" in " ".join(x["text"] for x in boss.get("/v1/audit").json()) and staff.get("/v1/audit").status_code == 403


def test_nguoi_duoc_moi_dang_nhap_lai_vao_dung_doi(start):
    boss, staff = team(start(), "staff")
    boss.put("/v1/workspace", json={"version": 0, "data": DATA})
    staff.delete("/v1/sessions/current")
    assert staff.post("/v1/sessions", json={"email": "nv@example.com", "password": "mat-khau-1"}).json()["role"] == "staff"
    assert staff.get("/v1/workspace").json()["version"] == 1


def test_ma_duyet_het_luot_thu(start):
    c = join(start(), "a@example.com")
    c.put("/v1/workspace", json={"version": 0, "data": with_ask("pending")})
    ids = {"tenderId": "phan-mem", "criterionId": "avg_revenue"}
    code = c.post("/v1/approvals", json=ids).json()["code"]
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    assert [c.post("/v1/approvals/confirm", json={**ids, "code": x}).status_code for x in [wrong] * 5 + [code]] == [422] * 5 + [409]


def test_ket_luan_gia_bi_may_chu_huy(start):
    c = join(start(), "a@example.com")
    fake = {**DATA, "tenders": [{**DATA["tenders"][0], "confirmedAt": "2026-12-24"}]}
    c.put("/v1/workspace", json={"version": 0, "data": fake})
    assert c.get("/v1/workspace").json()["data"]["tenders"][0]["confirmedAt"] is None


def test_mang_luoi_chi_lo_phan_duoc_phep(start):
    server = start()
    a, b = join(server, "a@example.com"), join(server, "b@example.com")
    assert a.put("/v1/network").status_code == 409
    a.put("/v1/workspace", json={"version": 0, "data": {**DATA, "company": {**DATA["company"], "taxCode": "0101234567"}}})
    assert b.get("/v1/network").json() == {"listed": False, "firms": []}
    assert a.put("/v1/network").status_code == 204 and a.get("/v1/network").json() == {"listed": True, "firms": []}
    seen = b.get("/v1/network").json()["firms"]
    assert seen[0]["contact"] == "a@example.com" and set(seen[0]["firm"]) == {"id", "name", "facts", "verified", "contracts"}
    assert "0101234567" not in str(seen) and DATA["company"]["contracts"][0]["name"] not in str(seen)
    a.put("/v1/workspace", json={"version": 1, "data": {**DATA, "company": {**DATA["company"], "name": "Tên mới"}}})
    assert b.get("/v1/network").json()["firms"][0]["firm"]["name"] == "Tên mới"
    a.delete("/v1/network")
    assert b.get("/v1/network").json()["firms"] == []


@pytest.fixture
def letters(monkeypatch):
    sent = []
    monkeypatch.setattr("app.main.smtp", lambda settings: lambda to, subject, body: sent.append((to, subject, body)))
    return sent


SMTP = {"mailer": "smtp", "smtp_host": "x", "mail_from": "x@example.com", "reminders": False}


def flush(server, sent):
    deliver(server.app.state.engine, lambda *letter: sent.append(letter))
    return sent


def test_quen_mat_khau(start, letters):
    c = join(start(**SMTP), "a@example.com")
    reset = lambda email: c.post("/v1/password-resets", json={"email": email})
    assert reset("khong-co@example.com").json() == reset("a@example.com").json()
    (to, _, body), = flush(c, letters)
    token = body.split("#")[1].split()[0]
    done = lambda: c.post("/v1/password-resets/confirm", json={"token": token, "password": "mat-khau-moi"}).status_code
    assert to == "a@example.com" and [done(), done()] == [200, 404] and c.get("/v1/me").status_code == 401
    assert c.post("/v1/sessions", json={"email": "a@example.com", "password": "mat-khau-moi"}).status_code == 201
    assert TestClient(start().app).post("/v1/password-resets", json={"email": "a@example.com"}).status_code == 503


def test_noi_email_thi_khong_tra_ma_ra_man_hinh(start, letters):
    c = join(start(**SMTP), "a@example.com")
    got = c.post("/v1/approvals", json={"tenderId": "t", "criterionId": "c"}).json()
    assert got == {"mailed": True, "code": None} and "Mã của bạn là" in flush(c, letters)[0][2]
    guest = TestClient(start(cookie_secure=True).app, base_url="https://testserver")
    guest.post("/v1/sessions/guest")
    assert guest.post("/v1/approvals", json={"tenderId": "t", "criterionId": "c"}).status_code == 503


def test_nhac_han_moi_ngay_mot_thu_va_gui_lai_khi_hong(start):
    c = join(start(), "a@example.com")
    c.put("/v1/workspace", json={"version": 0, "data": DATA})
    engine = c.app.state.engine
    day = DATA["tenders"][0]["closing"]
    assert [remind(engine, "http://w", day), remind(engine, "http://w", day)] == [1, 1]
    sent = []

    def broken(*_):
        raise OSError("mất mạng")
    assert deliver(engine, broken) == 0 and deliver(engine, lambda *x: sent.append(x)) == 0
    with Db(engine) as db:
        db.execute(update(Outbox).values(next_at=0))
        db.commit()
    assert deliver(engine, lambda *x: sent.append(x)) == 1 and "hôm nay" in sent[0][2] and "http://w/tender?id=" in sent[0][2]
    assert deliver(engine, lambda *x: sent.append(x)) == 0


def test_bang_du_lieu_khop_ban_sua_bang(start):
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from app.db import Base
    with start().app.state.engine.connect() as conn:
        assert compare_metadata(MigrationContext.configure(conn), Base.metadata) == []


@pytest.mark.parametrize("port", [587, 465])
def test_gui_thu_qua_smtp(start, monkeypatch, port):
    steps = []

    class Server:
        def __init__(self, host, port, timeout):
            steps.append((type(self).__name__, host, port))
        __enter__ = lambda self: self
        __exit__ = lambda self, *_: None
        starttls = lambda self: steps.append("mã hóa")
        login = lambda self, user, password: steps.append((user, password))
        send_message = lambda self, m: steps.append((m["To"], m["Subject"], m.get_content().strip()))
    monkeypatch.setattr("smtplib.SMTP", type("Thuong", (Server,), {}))
    monkeypatch.setattr("smtplib.SMTP_SSL", type("Ssl", (Server,), {}))
    settings = replace(Settings(), mailer="smtp", smtp_host="may-thu", smtp_port=port, smtp_user="u", smtp_password="p", mail_from="a@example.com")
    smtp(settings)("b@example.com", "Tiêu đề", "Nội dung")
    assert steps == [("Thuong" if port == 587 else "Ssl", "may-thu", port), *(["mã hóa"] if port == 587 else []), ("u", "p"), ("b@example.com", "Tiêu đề", "Nội dung")]
    assert "smtp_password" not in repr(settings)


def test_bien_moi_truong_duoc_uu_tien(monkeypatch):
    monkeypatch.setenv("MAX_PAGES", "7")
    assert Settings.from_env().max_pages == 7
