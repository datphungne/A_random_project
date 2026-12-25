"""Sinh bản sửa bảng từ thay đổi trong app/db.py: python -m app.migration "thêm cột X". Đọc lại tệp sinh ra trước khi dùng."""
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config

from .db import connect, migrate


def main(message: str) -> None:
    engine = connect("sqlite://")
    # Một kết nối duy nhất vì CSDL này chỉ nằm trong bộ nhớ
    migrate(engine)
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with engine.begin() as conn:
        config.attributes["connection"] = conn
        command.revision(config, message, autogenerate=True)


if __name__ == "__main__":
    main(sys.argv[1])
