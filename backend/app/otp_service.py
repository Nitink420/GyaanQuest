from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import time
import uuid
from datetime import datetime, timezone

from .database import get_db
from .email_service import EmailOtpPurpose, get_smtp_config, send_otp_email

# 5 minutes expiration (300 seconds)
OTP_EXPIRATION_SECONDS = 300
MAX_VERIFICATION_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 30


def _hash_otp(email: str, purpose: str, code: str, salt: str) -> str:
    raw = f"{salt}:{purpose}:{email.lower()}:{code}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def issue_otp(email: str, purpose: EmailOtpPurpose = "login") -> tuple[str, int]:
    """
    Generates a cryptographically secure 6-digit OTP, securely hashes it with salt,
    and stores it in the database with a 5-minute expiration timestamp.
    Invalidates any previous pending OTPs for the same email and purpose.
    Returns (six_digit_code, expires_in_sec).
    """
    normalized_email = email.strip().lower()
    code = f"{secrets.randbelow(900000) + 100000:06d}"
    salt = secrets.token_hex(16)
    code_hash = f"{salt}:{_hash_otp(normalized_email, purpose, code, salt)}"

    # Expiration in UTC ISO 8601 format
    expires_at = datetime.fromtimestamp(time.time() + OTP_EXPIRATION_SECONDS, timezone.utc).isoformat()
    record_id = str(uuid.uuid4())

    with get_db() as conn:
        # Mark previous pending OTPs as consumed so only the newest OTP is valid
        conn.execute(
            "UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0",
            (normalized_email, purpose),
        )
        conn.execute(
            """
            INSERT INTO email_otps (id, email, purpose, code_hash, attempts, expires_at, consumed)
            VALUES (?, ?, ?, ?, 0, ?, 0)
            """,
            (record_id, normalized_email, purpose, code_hash, expires_at),
        )

    return code, OTP_EXPIRATION_SECONDS


def verify_otp(email: str, code: str, purpose: EmailOtpPurpose = "login") -> tuple[bool, str]:
    """
    Verifies the OTP against stored hash using timing-safe comparison.
    Enforces 5-minute expiration, max 5 attempts, and marks code consumed upon success.
    Returns (is_valid, error_message).
    """
    normalized_email = email.strip().lower()
    normalized_code = code.strip()

    if not (normalized_code.isdigit() and len(normalized_code) == 6):
        return False, "Please enter the 6-digit numeric OTP code."

    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, code_hash, attempts, expires_at
            FROM email_otps
            WHERE email = ? AND purpose = ? AND consumed = 0
            ORDER BY created_at DESC LIMIT 1
            """,
            (normalized_email, purpose),
        ).fetchone()

        if not row:
            return False, "No active OTP found. Please request a new code."

        record_id = row["id"]
        attempts = row["attempts"]
        expires_at_str = row["expires_at"]

        # Parse expiry date
        try:
            # Handle ISO string with UTC or timezone
            expires_at = datetime.fromisoformat(expires_at_str.replace("Z", "+00:00"))
            now = datetime.now(timezone.utc)
            is_expired = now > expires_at
        except Exception:
            is_expired = True

        if is_expired:
            conn.execute("UPDATE email_otps SET consumed = 1 WHERE id = ?", (record_id,))
            return False, "This verification code has expired. Please request a new one."

        if attempts >= MAX_VERIFICATION_ATTEMPTS:
            conn.execute("UPDATE email_otps SET consumed = 1 WHERE id = ?", (record_id,))
            return False, "Too many invalid attempts. Please request a new verification code."

        # Verify hash
        parts = row["code_hash"].split(":")
        if len(parts) != 2:
            return False, "Invalid OTP record state. Please request a new code."

        salt, expected_hex = parts
        actual_hex = _hash_otp(normalized_email, purpose, normalized_code, salt)

        if not hmac.compare_digest(actual_hex, expected_hex):
            next_attempts = attempts + 1
            consumed_flag = 1 if next_attempts >= MAX_VERIFICATION_ATTEMPTS else 0
            conn.execute(
                "UPDATE email_otps SET attempts = ?, consumed = ? WHERE id = ?",
                (next_attempts, consumed_flag, record_id),
            )
            remaining = MAX_VERIFICATION_ATTEMPTS - next_attempts
            if remaining > 0:
                return False, f"Incorrect verification code. ({remaining} attempts remaining)"
            return False, "Too many invalid attempts. Please request a new verification code."

        # Mark OTP consumed
        conn.execute("UPDATE email_otps SET consumed = 1 WHERE id = ?", (record_id,))

    return True, ""


def check_resend_cooldown(email: str, purpose: str) -> tuple[bool, int]:
    """
    Checks if an OTP request was made within RESEND_COOLDOWN_SECONDS.
    Returns (can_resend, wait_seconds_left).
    """
    normalized_email = email.strip().lower()
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT created_at FROM email_otps
            WHERE email = ? AND purpose = ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (normalized_email, purpose),
        ).fetchone()

        if not row:
            return True, 0

        # SQLite datetime('now') is UTC: YYYY-MM-DD HH:MM:SS
        created_at_str = str(row["created_at"])
        try:
            created_at = datetime.fromisoformat(created_at_str.replace(" ", "T") + "+00:00")
            now = datetime.now(timezone.utc)
            elapsed = (now - created_at).total_seconds()
            if elapsed < RESEND_COOLDOWN_SECONDS:
                return False, int(RESEND_COOLDOWN_SECONDS - elapsed)
        except Exception:
            pass

    return True, 0


def send_and_record_otp(
    email: str,
    purpose: EmailOtpPurpose,
    recipient_name: str | None = None,
    language: str = "en",
) -> dict:
    """
    Orchestrates OTP generation, rate limit / cooldown check, and delivery via SMTP.
    Returns a dictionary response suitable for the API.
    """
    normalized_email = email.strip().lower()
    can_resend, wait_sec = check_resend_cooldown(normalized_email, purpose)
    if not can_resend:
        return {
            "ok": False,
            "status": 429,
            "error": f"Please wait {wait_sec} seconds before requesting another code.",
        }

    code, expires_in_sec = issue_otp(normalized_email, purpose)

    smtp_cfg = get_smtp_config()
    if smtp_cfg.configured:
        sent, err_msg = send_otp_email(
            to_email=normalized_email,
            otp=code,
            purpose=purpose,
            recipient_name=recipient_name,
            language=language,
        )
        if not sent:
            # Invalidate generated OTP so user does not try an unsent code
            with get_db() as conn:
                conn.execute(
                    "UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0",
                    (normalized_email, purpose),
                )
            return {
                "ok": False,
                "status": 502,
                "error": f"Email delivery failed: {err_msg}",
            }
        mode = "smtp"
    else:
        # Development / preview fallback if SMTP credentials are missing from environment
        if os.getenv("ENVIRONMENT") == "production":
            with get_db() as conn:
                conn.execute(
                    "UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0",
                    (normalized_email, purpose),
                )
            return {
                "ok": False,
                "status": 503,
                "error": "Email OTP delivery is not configured on the server. Please check SMTP settings.",
            }
        mode = "preview"

    return {
        "ok": True,
        "mode": mode,
        "expiresInSec": expires_in_sec,
    }
