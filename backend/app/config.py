import hashlib
import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _resolve_jwt_secret() -> str:
    env_secret = os.getenv("JWT_SECRET", "").strip()
    if env_secret:
        return env_secret
    if os.getenv("VERCEL"):
        # Derive a stable per-project fallback across stateless Vercel invocations
        # if JWT_SECRET was not yet configured in Vercel Environment Variables.
        seed = (
            os.getenv("VERCEL_PROJECT_PRODUCTION_URL")
            or os.getenv("VERCEL_URL")
            or "wattwise-vercel"
        )
        return hashlib.sha256(seed.encode("utf-8")).hexdigest()
    return secrets.token_urlsafe(32)


def _resolve_database_path() -> str:
    env_db = os.getenv("DATABASE_PATH", "").strip()
    if env_db:
        return env_db
    if os.getenv("VERCEL"):
        # Vercel serverless code directories are read-only; /tmp is writable.
        return "/tmp/wattwise.db"
    return str(BASE_DIR / "wattwise.db")


def _resolve_cors_origins() -> list[str]:
    origins = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]
    for env_host in (
        os.getenv("VERCEL_URL", "").strip(),
        os.getenv("VERCEL_PROJECT_PRODUCTION_URL", "").strip(),
    ):
        if env_host:
            https_origin = f"https://{env_host.removeprefix('https://').removeprefix('http://')}"
            if https_origin not in origins:
                origins.append(https_origin)
    return origins


class Settings:
    """Application configuration loaded strictly from environment variables."""

    JWT_SECRET: str = _resolve_jwt_secret()
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", str(60 * 24 * 7)))

    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip()

    # Twilio SMS credentials (strictly via backend/.env)
    TWILIO_ACCOUNT_SID: str = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    TWILIO_AUTH_TOKEN: str = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    TWILIO_FROM_NUMBER: str = os.getenv("TWILIO_FROM_NUMBER", "").strip()

    DATABASE_PATH: str = _resolve_database_path()
    CORS_ORIGINS: list[str] = _resolve_cors_origins()


settings = Settings()
