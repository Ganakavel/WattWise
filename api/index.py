import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import init_db  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402

# Ensure SQLite schema is initialized in /tmp/wattwise.db on Vercel cold starts.
init_db()

app = fastapi_app
