"""Tạo bản sửa bảng mới: python -m app.migration "mô tả". Máy chủ tự áp dụng lúc khởi động."""
from alembic import context

from app.db import Base

context.configure(connection=context.config.attributes["connection"], target_metadata=Base.metadata, render_as_batch=True)
with context.begin_transaction():
    context.run_migrations()
