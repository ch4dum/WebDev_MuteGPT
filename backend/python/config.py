"""Environment-backed settings for FastAPI."""

import os
from datetime import timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv


load_dotenv(Path(__file__).with_name(".env"))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite-preview")
PYTHON_API_SHARED_SECRET = os.getenv("PYTHON_API_SHARED_SECRET", "").encode("utf-8")
SHOW_API_DOCS = os.getenv("RENDER") != "true"
DEPLOYED_COMMIT = os.getenv("RENDER_GIT_COMMIT", "")[:7] or "local"
THAILAND_TIMEZONE = timezone(timedelta(hours=7))
PYTHON_PORT = os.getenv("PYTHON_PORT", "8000")
