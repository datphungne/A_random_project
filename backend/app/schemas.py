"""Khuôn dữ liệu vào ra, khớp web/src/lib/api/contract.ts. Tên trường giữ kiểu camelCase của giao diện."""
from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

Kind = Literal["goods", "works", "non_consulting", "consulting", "unknown"]
Role = Literal["staff", "director", "viewer"]
Review = Literal["agree", "person", "differ", "none"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Source(Strict):
    page: int
    text: str


class Criterion(Strict):
    id: str
    field: str
    name: str
    op: Literal["true", ">=", ">", "in"]
    value: bool | int | float | list[str]
    jv: Literal["total", "each", "each_share"]
    page: int | None
    quote: str
    # Bộ kiểm chéo quên trả lời thì coi là chưa xác nhận, không mặc nhiên cho Đạt
    review: Review = "none"
    reviewNote: str | None = None
    canAsk: bool | None = None
    nature: str | None = None
    sinceYear: int | None = None


class Extraction(Strict):
    name: str | None
    kind: Kind
    criteria: list[Criterion]
    leftovers: list[Source]
    scannedPages: list[int]

    def as_json(self) -> dict:
        """Trường tùy chọn để trống thì bỏ hẳn, vì giao diện không nhận null ở đó."""
        optional = ("reviewNote", "canAsk", "nature", "sinceYear")
        data = self.model_dump()
        return {**data, "criteria": [{k: v for k, v in c.items() if v is not None or k not in optional} for c in data["criteria"]]}


class Answer(Strict):
    text: str
    sources: list[Source]


class Lead(Strict):
    id: str
    name: str
    buyer: str
    kind: Kind
    nature: str
    value: float | None
    closing: str | None
    revenue: float | None
    contract: float | None


def _email(value: str) -> str:
    if not re.fullmatch(r"[^\s@<>\"',;:]+@[^\s@<>\"',;:]+\.[^\s@<>\"',;:.]{2,}", value):
        raise ValueError("Email chưa đúng định dạng")
    return value


Email = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=320), AfterValidator(_email)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Password = Annotated[str, StringConstraints(min_length=8, max_length=200)]


class SignUp(Strict):
    name: Name
    email: Email
    password: Password
    remember: bool = False


class LogIn(Strict):
    email: Email
    password: Annotated[str, StringConstraints(max_length=200)]
    remember: bool = False


class AccountChange(Strict):
    name: Name | None = None
    newPassword: Password | None = None
    password: Annotated[str, StringConstraints(max_length=200)] | None = None


class Confirm(Strict):
    password: Annotated[str, StringConstraints(max_length=200)] = ""


class WorkspacePut(Strict):
    version: int = Field(ge=0)
    data: dict


class InviteNew(Strict):
    email: Email
    role: Role


class InviteAccept(Strict):
    token: Annotated[str, StringConstraints(min_length=20, max_length=200)]


class RoleChange(Strict):
    role: Role


Key = Annotated[str, StringConstraints(min_length=1, max_length=100)]


class Approval(Strict):
    tenderId: Key
    criterionId: Key


class ApprovalConfirm(Approval):
    code: Annotated[str, StringConstraints(pattern=r"^\d{6}$")]


class PasswordResetStart(Strict):
    email: Email


class PasswordReset(Strict):
    token: Annotated[str, StringConstraints(min_length=20, max_length=200)]
    password: Password


class Question(Strict):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
