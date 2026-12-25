"""Dữ liệu công ty, tệp gốc, phân tích hồ sơ, hỏi đáp và tin mời thầu."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import delete, select, update

from .. import rules
from ..access import DbDep, Editor, UserDep, note, running_count
from ..db import Analysis, NetworkProfile, StoredFile, Workspace, new_id, now
from ..pipeline import pdf_key
from ..schemas import Answer, Lead, Question, WorkspacePut
from .team import public_profile

router = APIRouter(prefix="/v1", tags=["Công việc"])
MAX_RUNNING = 2
CHECKER_NAMES = {"local": "Quy tắc", "smartbot": "SmartBot"}
FileId = Annotated[str, Path(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")]


@router.get("/workspace")
def read_workspace(user: UserDep, db: DbDep) -> dict:
    """data là null khi tài khoản mới chưa lưu gì."""
    row = db.get(Workspace, user.workspace_id)
    return {"version": row.version, "role": user.role, "data": row.data}


@router.put("/workspace")
def save_workspace(body: WorkspacePut, user: Editor, db: DbDep) -> dict:
    """Kiểm khuôn, chấm lại bằng bộ quy tắc, rồi chỉ ghi khi version đúng là bản đang có."""
    stale = HTTPException(409, "Dữ liệu vừa được người khác sửa. Hãy tải lại trước khi lưu.")
    row = db.get(Workspace, user.workspace_id)
    if row.version != body.version:
        raise stale
    result = rules.run("check", data=body.data, old=row.data, now=rules.stamp())
    if "error" in result:
        raise HTTPException(422, f"Dữ liệu sai khuôn. {result['error']}")
    if result["needsDirector"] and user.role == "staff":
        raise HTTPException(403, "Văn bản hỏi phải được giám đốc duyệt.")
    done = db.execute(update(Workspace).where(Workspace.id == row.id, Workspace.version == body.version)
                      .values(data=result["data"], version=body.version + 1, updated_at=now()).execution_options(synchronize_session=False)).rowcount
    if not done:
        raise stale
    for line in result["log"][-50:]:
        note(db, user, line)
    db.execute(update(NetworkProfile).where(NetworkProfile.workspace_id == row.id).values(profile=public_profile(row.id, result["data"]), updated_at=now()))
    db.commit()
    return {"version": body.version + 1}


@router.get("/tenders/{tender_id}/evaluation")
def evaluation(tender_id: str, user: UserDep, db: DbDep) -> dict:
    """Kết quả chấm và soát lỗi theo dữ liệu đã lưu trên máy chủ."""
    data = db.get(Workspace, user.workspace_id).data or {"tenders": []}
    if not any(t["id"] == tender_id for t in data["tenders"]):
        raise HTTPException(404, "Không tìm thấy gói thầu này.")
    return rules.run("evaluate", data=data, tenderId=tender_id, today=rules.today())


@router.put("/files/{file_id}")
def save_file(file_id: FileId, file: UploadFile, request: Request, user: Editor, db: DbDep) -> dict:
    if file_id.startswith("analysis-"):
        raise HTTPException(422, "Mã tệp này dành riêng cho hệ thống.")
    size = request.app.state.files.save(user.workspace_id, file_id, file.file)
    db.merge(StoredFile(workspace_id=user.workspace_id, id=file_id, size=size))
    db.commit()
    return {"id": file_id, "size": size}


@router.get("/files/{file_id}")
def read_file(file_id: FileId, request: Request, user: UserDep, db: DbDep) -> FileResponse:
    if not db.get(StoredFile, (user.workspace_id, file_id)):
        raise HTTPException(404, "Không tìm thấy tệp.")
    return FileResponse(request.app.state.files.path(user.workspace_id, file_id), media_type="application/octet-stream", filename=file_id)


@router.delete("/files/{file_id}", status_code=204)
def delete_file(file_id: FileId, request: Request, user: Editor, db: DbDep) -> None:
    if db.execute(delete(StoredFile).where(StoredFile.workspace_id == user.workspace_id, StoredFile.id == file_id)).rowcount:
        db.commit()
        request.app.state.files.delete(user.workspace_id, file_id)


def _job(row: Analysis, request: Request) -> dict:
    """checker: ai đã kiểm chéo, để màn hình ghi đúng tên, không ghi SmartBot khi chưa nối."""
    checker = CHECKER_NAMES.get(request.app.state.settings.checker, "Hệ thống")
    result = {**row.result, "pages": row.pages, "checker": checker} if row.state == "done" else None
    return {"id": row.id, "state": row.state, "stage": row.stage, "done": row.done, "total": row.total, "error": row.error, "result": result}


def _analysis(db, user, analysis_id: str) -> Analysis:
    row = db.scalar(select(Analysis).where(Analysis.id == analysis_id, Analysis.workspace_id == user.workspace_id))
    if not row:
        raise HTTPException(404, "Không tìm thấy lượt phân tích này.")
    return row


@router.post("/analyses", status_code=202)
def analyze(file: UploadFile, request: Request, user: Editor, db: DbDep) -> dict:
    state = request.app.state
    state.limits.hit(f"analyze:{user.workspace_id}", 30, 3600)
    if b"%PDF-" not in file.file.read(1024):
        raise HTTPException(415, "Tệp này không phải PDF.")
    file.file.seek(0)
    if running_count(db, user.workspace_id) >= MAX_RUNNING:
        raise HTTPException(429, "Đang đọc hai hồ sơ khác. Đợi xong rồi thử lại.")
    row = Analysis(id=new_id(), workspace_id=user.workspace_id)
    state.files.save(user.workspace_id, pdf_key(row.id), file.file)
    db.add(row)
    db.commit()
    state.runner.submit(row.id)
    return _job(row, request)


@router.get("/analyses/{analysis_id}")
def read_analysis(analysis_id: str, request: Request, user: UserDep, db: DbDep) -> dict:
    return _job(_analysis(db, user, analysis_id), request)


@router.delete("/analyses/{analysis_id}", status_code=204)
def delete_analysis(analysis_id: str, request: Request, user: Editor, db: DbDep) -> None:
    row = _analysis(db, user, analysis_id)
    if row.state == "running":
        raise HTTPException(409, "Hồ sơ đang được đọc, chưa xóa được.")
    db.delete(row)
    db.commit()
    request.app.state.files.delete(user.workspace_id, pdf_key(analysis_id))


@router.post("/analyses/{analysis_id}/questions")
def ask(analysis_id: str, body: Question, request: Request, user: UserDep, db: DbDep) -> dict:
    """Trợ lý chỉ đọc. Mọi trang được dẫn phải có thật trong hồ sơ."""
    request.app.state.limits.hit(f"ask:{user.workspace_id}", 60, 60)
    row = _analysis(db, user, analysis_id)
    if row.state != "done":
        raise HTTPException(409, "Hồ sơ chưa đọc xong.")
    answer = Answer.model_validate(request.app.state.providers.answer(row.pages, body.question))
    return {"text": answer.text, "sources": [s.model_dump() for s in answer.sources if 0 < s.page <= len(row.pages)]}


@router.get("/leads")
def leads(request: Request, user: UserDep) -> list[dict]:
    return [Lead.model_validate(x).model_dump() for x in request.app.state.providers.leads()]
