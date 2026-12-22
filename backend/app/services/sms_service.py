import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx

from app.config import settings
from app.database import get_db

IST = timezone(timedelta(hours=5, minutes=30))


def _now_ist_iso() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def normalize_phone_number(phone: str) -> str:
    """Normalize Indian/international mobile numbers to E.164 format."""
    cleaned = re.sub(r"[\s\-()]+", "", (phone or "").strip())
    if not cleaned:
        return ""
    if re.fullmatch(r"[6-9]\d{9}", cleaned):
        return f"+91{cleaned}"
    if re.fullmatch(r"91[6-9]\d{9}", cleaned):
        return f"+{cleaned}"
    return cleaned


def get_sms_provider_status() -> dict[str, Any]:
    configured = bool(
        settings.TWILIO_ACCOUNT_SID
        and settings.TWILIO_AUTH_TOKEN
        and settings.TWILIO_FROM_NUMBER
    )
    return {"configured": configured, "provider": "twilio"}


async def send_sms_notification(
    user: dict[str, Any],
    category: str,
    message: str,
    alert_id: Optional[int] = None,
    force: bool = False,
) -> dict[str, Any]:
    """
    Dispatch live SMS alert notifications exclusively via the Twilio REST API
    using TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER from backend/.env.
    """
    enabled = bool(user.get("sms_alerts_enabled", 1))
    phone = normalize_phone_number(str(user.get("phone_number") or ""))
    now_iso = _now_ist_iso()

    if not enabled:
        return {
            "sent": False,
            "status": "skipped",
            "provider": "twilio",
            "reason": "SMS alerts are disabled.",
        }

    if not phone:
        return {
            "sent": False,
            "status": "skipped",
            "provider": "twilio",
            "reason": "No mobile number configured in Settings.",
        }

    # Prevent duplicate identical SMS spam within a 10-minute cooldown window
    if not force:
        cutoff = (datetime.now(IST) - timedelta(minutes=10)).isoformat(timespec="seconds")
        with get_db() as conn:
            recent = conn.execute(
                """
                SELECT id FROM sms_notifications
                WHERE user_id = ? AND category = ? AND message = ? AND created_at >= ?
                LIMIT 1
                """,
                (user["id"], category, message, cutoff),
            ).fetchone()
            if recent:
                return {
                    "sent": False,
                    "status": "deduped",
                    "provider": "twilio",
                    "reason": "Duplicate SMS suppressed within 10-minute cooldown.",
                }

    provider = "twilio"
    provider_sid = ""
    error_detail = ""
    sid = settings.TWILIO_ACCOUNT_SID
    token = settings.TWILIO_AUTH_TOKEN
    from_number = settings.TWILIO_FROM_NUMBER

    if not (sid and token and from_number):
        status = "not_configured"
        error_detail = (
            "Twilio credentials missing. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, "
            "and TWILIO_FROM_NUMBER in backend/.env to deliver SMS to your Messages app."
        )
    else:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    url,
                    auth=(sid, token),
                    data={
                        "To": phone,
                        "From": from_number,
                        "Body": message[:1500],
                    },
                )
            if 200 <= resp.status_code < 300:
                payload = resp.json()
                status = "sent"
                provider_sid = str(payload.get("sid") or "")
            else:
                status = "failed"
                try:
                    err_json = resp.json()
                    error_detail = str(
                        err_json.get("message")
                        or f"Twilio HTTP {resp.status_code}"
                    )
                except Exception:
                    error_detail = f"Twilio HTTP {resp.status_code}: {resp.text[:200]}"
        except Exception as exc:
            status = "failed"
            error_detail = f"Twilio request error: {exc}"

    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO sms_notifications (
                user_id, alert_id, phone_number, category, message,
                provider, status, provider_sid, error_detail, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user["id"],
                alert_id,
                phone,
                category,
                message,
                provider,
                status,
                provider_sid,
                error_detail,
                now_iso,
            ),
        )
        row = dict(
            conn.execute(
                "SELECT * FROM sms_notifications WHERE id = ?", (cur.lastrowid,)
            ).fetchone()
        )

    return {
        "sent": status == "sent",
        "status": status,
        "provider": provider,
        "record": row,
    }
