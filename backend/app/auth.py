import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Callable

from fastapi import Depends, HTTPException, Request, status

from .database import get_db

SIGNING_SECRET = (os.getenv("SESSION_SECRET") or secrets.token_hex(32)).encode("utf-8")

_RATE_BUCKETS: dict[str, tuple[int, float]] = {}


@dataclass
class AuthUser:
    id: str
    email: str
    full_name: str
    role: str
    school_id: str | None
    preferred_language: str
    is_demo: bool


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    return f"{salt}:{derived.hex()}"


def verify_password(password: str, stored: str) -> bool:
    parts = stored.split(":")
    if len(parts) != 2:
        return False
    salt, original_hex = parts
    try:
        original = bytes.fromhex(original_hex)
    except ValueError:
        return False
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    return len(derived) == len(original) and hmac.compare_digest(derived, original)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    padding = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + padding)


def sign_token(user_id: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "role": role,
        "exp": int((time.time() + 7 * 24 * 3600) * 1000),
    }
    encoded = _b64url_encode(json.dumps(payload).encode("utf-8"))
    sig = _b64url_encode(hmac.new(SIGNING_SECRET, encoded.encode("utf-8"), hashlib.sha256).digest())
    return f"{encoded}.{sig}"


def verify_token(token: str) -> dict | None:
    parts = token.split(".")
    if len(parts) != 2:
        return None
    encoded, sig = parts
    expected = _b64url_encode(hmac.new(SIGNING_SECRET, encoded.encode("utf-8"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        parsed = json.loads(_b64url_decode(encoded).decode("utf-8"))
        if not parsed.get("sub") or not parsed.get("role") or parsed.get("exp", 0) < time.time() * 1000:
            return None
        return parsed
    except Exception:
        return None


def password_hash_fingerprint(password_hash: str) -> str:
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()[:16]


def sign_password_reset_token(user_id: str, email: str, current_password_hash: str) -> str:
    payload = {
        "sub": user_id,
        "email": email.strip().lower(),
        "purpose": "password_reset",
        "fp": password_hash_fingerprint(current_password_hash),
        "exp": int((time.time() + 600) * 1000),  # 10 minutes
    }
    encoded = _b64url_encode(json.dumps(payload).encode("utf-8"))
    sig = _b64url_encode(hmac.new(SIGNING_SECRET, encoded.encode("utf-8"), hashlib.sha256).digest())
    return f"{encoded}.{sig}"


def verify_password_reset_token(token: str) -> dict | None:
    parts = token.split(".")
    if len(parts) != 2:
        return None
    encoded, sig = parts
    expected = _b64url_encode(hmac.new(SIGNING_SECRET, encoded.encode("utf-8"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        parsed = json.loads(_b64url_decode(encoded).decode("utf-8"))
        if (
            parsed.get("purpose") != "password_reset"
            or not parsed.get("sub")
            or not parsed.get("email")
            or not parsed.get("fp")
            or parsed.get("exp", 0) < time.time() * 1000
        ):
            return None
        return parsed
    except Exception:
        return None


def require_auth(request: Request) -> AuthUser:
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    token = header[7:].strip()
    payload = verify_token(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session token")

    with get_db() as conn:
        row = conn.execute(
            "SELECT id, email, full_name, role, school_id, preferred_language, is_demo FROM users WHERE id = ?",
            (payload["sub"],),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account not found")

    return AuthUser(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"],
        role=row["role"],
        school_id=row["school_id"],
        preferred_language=row["preferred_language"],
        is_demo=row["is_demo"] == 1,
    )


def require_role(*roles: str) -> Callable[[AuthUser], AuthUser]:
    def dependency(user: AuthUser = Depends(require_auth)) -> AuthUser:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied for your role")
        return user

    return dependency


def check_rate_limit(prefix: str, identity: str, max_requests: int, window_sec: int) -> None:
    key = f"{prefix}:{identity}"
    now = time.time()
    count, reset_at = _RATE_BUCKETS.get(key, (0, now + window_sec))
    if reset_at <= now:
        count = 0
        reset_at = now + window_sec
    if count >= max_requests:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait a moment and try again.",
        )
    _RATE_BUCKETS[key] = (count + 1, reset_at)


def log_audit(actor_id: str, action: str, target_type: str, target_id: str, details: str = "") -> None:
    with get_db() as conn:
        conn.execute(
            "INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?, ?)",
            (str(uuid.uuid4()), actor_id, action, target_type, target_id, details),
        )
