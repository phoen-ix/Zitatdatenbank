"""Configuration, read from the environment once at import."""

from __future__ import annotations

import os
from urllib.parse import quote_plus


def _env(name: str, default: str = '') -> str:
    return os.environ.get(name, default)


DATABASE_URL = _env('DATABASE_URL') or (
    f'mysql+pymysql://{quote_plus(_env("DB_USER", "zitate"))}:{quote_plus(_env("DB_PASSWORD"))}'
    f'@{_env("DB_HOST", "localhost")}:{_env("DB_PORT", "3306")}/{_env("DB_NAME", "zitatdatenbank")}?charset=utf8mb4'
)
SECRET_KEY = _env('SECRET_KEY')
ADMIN_USERNAME = _env('ADMIN_USERNAME', 'admin')
ADMIN_PASSWORD = _env('ADMIN_PASSWORD')
LOG_LEVEL = _env('LOG_LEVEL', 'INFO').upper()
DATA_DIR = _env('DATA_DIR', '/data')
BACKUP_DIR = _env('BACKUP_DIR', '/backups')

QUOTES_PER_PAGE = 20
SESSION_HOURS = 8
