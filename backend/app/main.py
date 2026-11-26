from __future__ import annotations

import json
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any

from dotenv import load_dotenv

load_dotenv()

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .ai_service import get_configured_ai_provider
from .auth import (
    AuthUser,
    check_rate_limit,
    hash_password,
    log_audit,
    require_auth,
    require_role,
    sign_password_reset_token,
    sign_token,
    verify_password,
    verify_password_reset_token,
)
from .database import get_db, init_schema
from .email_service import get_smtp_config
from .otp_service import send_and_record_otp, verify_otp
from .gamification import (
    award_xp_and_coins,
    build_personalized_learning_profile,
    calculate_level,
    evaluate_and_unlock_badges,
    get_or_create_daily_challenge,
    get_or_create_smart_challenges,
    increment_daily_challenge,
    update_recommendations_for_topic,
    update_smart_challenge_progress,
)
from .insights import generate_parent_weekly_report, generate_teacher_class_insights
from .quiz_generator import generate_adaptive_quiz
from .tutor import ask_gyaanmitra


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_schema()
    yield


app = FastAPI(
    title="GyaanQuest API",
    description="FastAPI backend for GyaanQuest — Learn · Play · Grow",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins = [
    o.strip()
    for o in (os.getenv("CORS_ORIGINS") or "http://localhost:3000,http://localhost:5173").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": str(exc.detail), "detail": exc.detail},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"error": "Invalid request payload.", "detail": exc.errors()},
    )


# ==========================================
# REQUEST SCHEMAS
# ==========================================


class RegisterBody(BaseModel):
    email: str
    password: str
    fullName: str
    role: str = "student"
    grade: int = 7
    preferredLanguage: str = "en"


class LoginBody(BaseModel):
    email: str
    password: str


class SendOtpBody(BaseModel):
    email: str
    language: str = "en"


class VerifyOtpBody(BaseModel):
    email: str
    otp: str
    fullName: str | None = None
    role: str = "student"
    grade: int = 7
    preferredLanguage: str = "en"


class SendSignupOtpBody(BaseModel):
    email: str
    password: str
    fullName: str
    language: str = "en"


class VerifySignupOtpBody(BaseModel):
    email: str
    otp: str
    password: str
    fullName: str
    role: str = "student"
    grade: int = 7
    preferredLanguage: str = "en"


class SendForgotOtpBody(BaseModel):
    email: str
    language: str = "en"


class VerifyForgotOtpBody(BaseModel):
    email: str
    otp: str


class ResetPasswordBody(BaseModel):
    resetToken: str
    newPassword: str
    confirmPassword: str


class DemoLoginBody(BaseModel):
    role: str


class LanguageBody(BaseModel):
    language: str = "en"


class OnboardingBody(BaseModel):
    language: str = "en"
    grade: int = 7
    fullName: str | None = None
    interests: list[str] = Field(default_factory=lambda: ["Mathematics"])
    assessmentAnswers: list[str] = Field(default_factory=list)


class LessonCompleteBody(BaseModel):
    timeSpentSec: int = 120


class QuizSubmitBody(BaseModel):
    answers: dict[str, Any] = Field(default_factory=dict)
    timeTakenSec: int = 60
    clientAttemptId: str | None = None


class TutorChatBody(BaseModel):
    question: str
    language: str = "en"
    mode: str = "explain"
    subjectContext: str | None = None
    chapterContext: str | None = None
    lessonContext: str | None = None
    lessonId: str | None = None


class QuizGenerateBody(BaseModel):
    topic: str = "Fractions"
    subjectId: str = "sub-math"
    subjectName: str | None = None
    difficulty: str = "medium"
    count: int = 4
    language: str = "en"


class GeneratedQuizSubmitBody(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


class AssignmentBody(BaseModel):
    classId: str
    lessonId: str
    title: str
    dueDate: str | None = None


class UpdateRoleBody(BaseModel):
    role: str


class CreateLessonBody(BaseModel):
    subjectId: str
    grade: int = 7
    titleEn: str
    titleHi: str | None = None
    topicKey: str
    difficulty: str = "foundational"
    summaryEn: str | None = None


# ==========================================
# SHARED HELPERS
# ==========================================


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def find_or_provision_user_by_email(
    email: str,
    full_name: str | None = None,
    role: str = "student",
    grade: int = 7,
    preferred_language: str = "en",
) -> tuple[str, str, bool]:
    """
    Finds an existing user or provisions a new user record for passwordless OTP sign-in.
    Returns (user_id, role, is_new_user).
    """
    normalized_email = email.strip().lower()
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id, role FROM users WHERE email = ?", (normalized_email,)
        ).fetchone()
        if existing:
            return existing["id"], existing["role"], False

        safe_role = role if role in {"student", "teacher", "parent"} else "student"
        safe_grade = min(10, max(6, int(grade or 7)))
        safe_lang = "hi" if preferred_language == "hi" else "en"

        fallback_name = (
            normalized_email.split("@")[0].replace(".", " ").replace("-", " ").title()[:60]
            or "Explorer"
        )
        safe_name = full_name.strip()[:80] if full_name and len(full_name.strip()) >= 2 else fallback_name

        user_id = str(uuid.uuid4())
        school_id = "school-saraswati"
        class_id = f"class-{safe_grade}a"

        conn.execute(
            "INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 0)",
            (user_id, normalized_email, "!otp-only!", safe_name, safe_role, school_id, safe_lang),
        )

        if safe_role == "student":
            avatar_seed = "-".join(safe_name.lower().split()) or "student"
            conn.execute(
                "INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, 50, 20, 1, '[]', 0, 0, ?)",
                (user_id, class_id, safe_grade, avatar_seed),
            )
        elif safe_role == "teacher":
            conn.execute(
                "INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)",
                (user_id, json.dumps(["class-7a"]), "General"),
            )
        elif safe_role == "parent":
            conn.execute(
                "INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)",
                (user_id, json.dumps([]), ""),
            )

    return user_id, safe_role, True


def build_user_profile(user_id: str) -> dict[str, Any] | None:
    with get_db() as conn:
        user = conn.execute(
            "SELECT id, email, full_name, role, school_id, preferred_language, is_demo FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if not user:
            return None

        base: dict[str, Any] = {
            "id": user["id"],
            "email": user["email"],
            "fullName": user["full_name"],
            "role": user["role"],
            "schoolId": user["school_id"],
            "preferredLanguage": user["preferred_language"],
            "isDemo": user["is_demo"] == 1,
        }

        if user["role"] == "student":
            sp = conn.execute("SELECT * FROM student_profiles WHERE user_id = ?", (user_id,)).fetchone()
            if sp:
                base["studentProfile"] = {
                    "classId": sp["class_id"],
                    "grade": sp["grade"],
                    "xp": sp["xp"],
                    "coins": sp["coins"],
                    "streakDays": sp["streak_days"],
                    "interests": json.loads(sp["interests_json"] or "[]"),
                    "onboardingCompleted": sp["onboarding_completed"] == 1,
                    "assessmentScore": sp["assessment_score"],
                    "avatarSeed": sp["avatar_seed"],
                    "level": calculate_level(sp["xp"]),
                }
        return base


# ==========================================
# HEALTH & AUTHENTICATION ROUTES
# ==========================================


@app.get("/api/health")
def health_check():
    return {"status": "ok", "backend": "fastapi", "ai": get_configured_ai_provider()}


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterBody, request: Request):
    check_rate_limit("auth", _client_ip(request), 20, 60)

    email = body.email.strip().lower()
    if "@" not in email or len(email) > 120:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(body.password) < 6 or len(body.password) > 100:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    full_name = body.fullName.strip()
    if len(full_name) < 2 or len(full_name) > 80:
        raise HTTPException(status_code=400, detail="Please enter your full name.")

    safe_role = body.role if body.role in {"student", "teacher", "parent"} else "student"
    safe_grade = min(10, max(6, int(body.grade or 7)))
    safe_lang = "hi" if body.preferredLanguage == "hi" else "en"

    with get_db() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

        user_id = str(uuid.uuid4())
        pw_hash = hash_password(body.password)
        school_id = "school-saraswati"
        class_id = f"class-{safe_grade}a"

        conn.execute(
            "INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 0)",
            (user_id, email, pw_hash, full_name, safe_role, school_id, safe_lang),
        )

        if safe_role == "student":
            avatar_seed = "-".join(full_name.lower().split()) or "student"
            conn.execute(
                "INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, 50, 20, 1, '[]', 0, 0, ?)",
                (user_id, class_id, safe_grade, avatar_seed),
            )
        elif safe_role == "teacher":
            conn.execute(
                "INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)",
                (user_id, json.dumps(["class-7a"]), "General"),
            )
        elif safe_role == "parent":
            conn.execute(
                "INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)",
                (user_id, json.dumps([]), ""),
            )

    token = sign_token(user_id, safe_role)
    return {"token": token, "user": build_user_profile(user_id)}


@app.post("/api/auth/login")
def login(body: LoginBody, request: Request):
    check_rate_limit("auth", _client_ip(request), 25, 60)

    email = body.email.strip().lower()
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, role, password_hash FROM users WHERE email = ?", (email,)
        ).fetchone()

    if not row or not verify_password(body.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = sign_token(row["id"], row["role"])
    return {"token": token, "user": build_user_profile(row["id"])}


@app.post("/api/auth/demo-login")
def demo_login(body: DemoLoginBody, request: Request):
    check_rate_limit("auth", _client_ip(request), 30, 60)

    demo_emails = {
        "student": "ravi@gyaanquest.in",
        "teacher": "meena@gyaanquest.in",
        "parent": "suresh@gyaanquest.in",
        "admin": "admin@gyaanquest.in",
    }
    target_email = demo_emails.get(body.role)
    if not target_email:
        raise HTTPException(status_code=400, detail="Invalid demo role requested.")

    with get_db() as conn:
        row = conn.execute(
            "SELECT id, role FROM users WHERE email = ? AND is_demo = 1", (target_email,)
        ).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Demo profile not available.")

    token = sign_token(row["id"], row["role"])
    return {"token": token, "user": build_user_profile(row["id"])}


@app.get("/api/auth/me")
def get_me(user: AuthUser = Depends(require_auth)):
    return {"user": build_user_profile(user.id)}


@app.get("/api/auth/supabase-config")
def get_supabase_config():
    """
    Returns public authentication configuration for frontend clients.
    Exposes SMTP availability and Supabase URL/anonKey if configured.
    Never exposes SMTP credentials or secret keys.
    """
    smtp_cfg = get_smtp_config()
    supa_url = (os.getenv("SUPABASE_URL") or os.getenv("VITE_SUPABASE_URL") or "").strip()
    supa_anon = (os.getenv("SUPABASE_ANON_KEY") or os.getenv("VITE_SUPABASE_ANON_KEY") or "").strip()
    has_supa = bool(supa_url.startswith("http") and len(supa_anon) > 20)

    email_delivery = "smtp" if smtp_cfg.configured else ("supabase" if has_supa else "preview")
    return {
        "configured": has_supa or smtp_cfg.configured,
        "url": supa_url if has_supa else None,
        "anonKey": supa_anon if has_supa else None,
        "mode": "supabase" if has_supa else "preview",
        "emailDelivery": email_delivery,
        "directEmailConfigured": smtp_cfg.configured,
    }


@app.post("/api/auth/otp/send")
def auth_otp_send(body: SendOtpBody, request: Request):
    check_rate_limit("auth-otp-send", _client_ip(request), 10, 60)

    email = body.email.strip().lower()
    if "@" not in email or len(email) > 120:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    result = send_and_record_otp(
        email=email,
        purpose="login",
        language=body.language,
    )
    if not result.get("ok"):
        raise HTTPException(
            status_code=result.get("status", 400),
            detail=result.get("error", "Failed to send OTP."),
        )

    return {
        "ok": True,
        "mode": result["mode"],
        "expiresInSec": result["expiresInSec"],
    }


@app.post("/api/auth/otp/verify")
def auth_otp_verify(body: VerifyOtpBody, request: Request):
    check_rate_limit("auth-otp-verify", _client_ip(request), 15, 60)

    email = body.email.strip().lower()
    otp = body.otp.strip()
    if "@" not in email or not otp:
        raise HTTPException(status_code=400, detail="Email and 6-digit OTP code are required.")

    valid, err = verify_otp(email, otp, purpose="login")
    if not valid:
        raise HTTPException(status_code=401, detail=err)

    user_id, role, is_new = find_or_provision_user_by_email(
        email=email,
        full_name=body.fullName,
        role=body.role,
        grade=body.grade,
        preferred_language=body.preferredLanguage,
    )

    token = sign_token(user_id, role)
    smtp_cfg = get_smtp_config()
    provider = "smtp" if smtp_cfg.configured else "preview-otp"
    return {
        "token": token,
        "user": build_user_profile(user_id),
        "authProvider": provider,
        "isNewUser": is_new,
    }


@app.post("/api/auth/register/send-otp")
def register_send_otp(body: SendSignupOtpBody, request: Request):
    check_rate_limit("auth-reg-otp", _client_ip(request), 8, 60)

    email = body.email.strip().lower()
    if "@" not in email or len(email) > 120:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(body.password) < 6 or len(body.password) > 100:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    full_name = body.fullName.strip()
    if len(full_name) < 2 or len(full_name) > 80:
        raise HTTPException(status_code=400, detail="Please enter your full name.")

    with get_db() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="An account with this email already exists. Please sign in or reset your password.",
            )

    result = send_and_record_otp(
        email=email,
        purpose="signup",
        recipient_name=full_name,
        language=body.language,
    )
    if not result.get("ok"):
        raise HTTPException(
            status_code=result.get("status", 400),
            detail=result.get("error", "Failed to send registration OTP."),
        )

    return {
        "ok": True,
        "mode": result["mode"],
        "expiresInSec": result["expiresInSec"],
    }


@app.post("/api/auth/register/verify-otp", status_code=status.HTTP_201_CREATED)
def register_verify_otp(body: VerifySignupOtpBody, request: Request):
    check_rate_limit("auth-reg-verify", _client_ip(request), 12, 60)

    email = body.email.strip().lower()
    otp = body.otp.strip()
    if "@" not in email or not otp:
        raise HTTPException(status_code=400, detail="Email and 6-digit OTP code are required.")
    if len(body.password) < 6 or len(body.password) > 100:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    full_name = body.fullName.strip()
    if len(full_name) < 2 or len(full_name) > 80:
        raise HTTPException(status_code=400, detail="Please enter your full name.")

    with get_db() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

    valid, err = verify_otp(email, otp, purpose="signup")
    if not valid:
        raise HTTPException(status_code=401, detail=err)

    safe_role = body.role if body.role in {"student", "teacher", "parent"} else "student"
    safe_grade = min(10, max(6, int(body.grade or 7)))
    safe_lang = "hi" if body.preferredLanguage == "hi" else "en"

    user_id = str(uuid.uuid4())
    pw_hash = hash_password(body.password)
    school_id = "school-saraswati"
    class_id = f"class-{safe_grade}a"

    with get_db() as conn:
        conn.execute(
            "INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 0)",
            (user_id, email, pw_hash, full_name, safe_role, school_id, safe_lang),
        )

        if safe_role == "student":
            avatar_seed = "-".join(full_name.lower().split()) or "student"
            conn.execute(
                "INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, 50, 20, 1, '[]', 0, 0, ?)",
                (user_id, class_id, safe_grade, avatar_seed),
            )
        elif safe_role == "teacher":
            conn.execute(
                "INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)",
                (user_id, json.dumps(["class-7a"]), "General"),
            )
        elif safe_role == "parent":
            conn.execute(
                "INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)",
                (user_id, json.dumps([]), ""),
            )

    log_audit(user_id, "REGISTER_OTP", "user", user_id, "Verified via email OTP")
    token = sign_token(user_id, safe_role)
    smtp_cfg = get_smtp_config()
    provider = "smtp" if smtp_cfg.configured else "preview-otp"
    return {
        "token": token,
        "user": build_user_profile(user_id),
        "authProvider": provider,
    }


@app.post("/api/auth/forgot-password/send-otp")
def forgot_password_send_otp(body: SendForgotOtpBody, request: Request):
    check_rate_limit("auth-forgot-send", _client_ip(request), 6, 60)

    email = body.email.strip().lower()
    if "@" not in email or len(email) > 120:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    with get_db() as conn:
        user = conn.execute(
            "SELECT id, full_name, is_demo FROM users WHERE email = ?", (email,)
        ).fetchone()

    if not user:
        raise HTTPException(
            status_code=404,
            detail="No GyaanQuest account found with this email. Please create an account first.",
        )
    if user["is_demo"] == 1:
        raise HTTPException(
            status_code=400,
            detail="Sample demo accounts use 1-click preview. Please register your own email to use password reset.",
        )

    result = send_and_record_otp(
        email=email,
        purpose="reset_password",
        recipient_name=user["full_name"],
        language=body.language,
    )
    if not result.get("ok"):
        raise HTTPException(
            status_code=result.get("status", 400),
            detail=result.get("error", "Failed to send password reset OTP."),
        )

    return {
        "ok": True,
        "mode": result["mode"],
        "expiresInSec": result["expiresInSec"],
    }


@app.post("/api/auth/forgot-password/verify-otp")
def forgot_password_verify_otp(body: VerifyForgotOtpBody, request: Request):
    check_rate_limit("auth-forgot-verify", _client_ip(request), 10, 60)

    email = body.email.strip().lower()
    otp = body.otp.strip()
    if "@" not in email or not otp:
        raise HTTPException(status_code=400, detail="Email and 6-digit OTP code are required.")

    with get_db() as conn:
        user = conn.execute(
            "SELECT id, email, password_hash, is_demo FROM users WHERE email = ?", (email,)
        ).fetchone()

    if not user or user["is_demo"] == 1:
        raise HTTPException(status_code=404, detail="Unable to verify password reset for this account.")

    valid, err = verify_otp(email, otp, purpose="reset_password")
    if not valid:
        raise HTTPException(status_code=401, detail=err)

    reset_token = sign_password_reset_token(user["id"], user["email"], user["password_hash"])
    return {"ok": True, "resetToken": reset_token, "expiresInSec": 600}


@app.post("/api/auth/forgot-password/reset")
def forgot_password_reset(body: ResetPasswordBody, request: Request):
    check_rate_limit("auth-forgot-reset", _client_ip(request), 10, 60)

    if len(body.resetToken) < 20:
        raise HTTPException(status_code=400, detail="Invalid or missing password reset verification.")
    if len(body.newPassword) < 6 or len(body.newPassword) > 100:
        raise HTTPException(status_code=400, detail="New password must be between 6 and 100 characters.")
    if body.newPassword != body.confirmPassword:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    payload = verify_password_reset_token(body.resetToken)
    if not payload:
        raise HTTPException(
            status_code=401,
            detail="Your password reset session has expired. Please request a new OTP.",
        )

    with get_db() as conn:
        user = conn.execute(
            "SELECT id, email, role, password_hash, is_demo FROM users WHERE id = ? AND email = ?",
            (payload["sub"], payload["email"]),
        ).fetchone()

    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")

    new_hash = hash_password(body.newPassword)
    with get_db() as conn:
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, user["id"]))

    log_audit(user["id"], "RESET_PASSWORD", "user", user["id"], "Password reset via OTP")
    token = sign_token(user["id"], user["role"])
    return {
        "ok": True,
        "token": token,
        "user": build_user_profile(user["id"]),
    }


@app.patch("/api/auth/language")
def update_language(body: LanguageBody, user: AuthUser = Depends(require_auth)):
    lang = "hi" if body.language == "hi" else "en"
    with get_db() as conn:
        conn.execute("UPDATE users SET preferred_language = ? WHERE id = ?", (lang, user.id))
    return {"preferredLanguage": lang}


# ==========================================
# STUDENT ONBOARDING & DASHBOARD
# ==========================================


@app.post("/api/student/onboarding")
def student_onboarding(body: OnboardingBody, user: AuthUser = Depends(require_role("student"))):
    safe_lang = "hi" if body.language == "hi" else "en"
    safe_grade = min(10, max(6, int(body.grade or 7)))
    safe_interests = [str(i) for i in (body.interests or ["Mathematics"])[:5]]

    expected = ["1/4", "Oxygen", "wrote"]
    correct = sum(
        1 for i, exp in enumerate(expected) if i < len(body.assessmentAnswers) and body.assessmentAnswers[i] == exp
    )
    score_pct = round((correct / len(expected)) * 100)
    clean_name = body.fullName.strip() if isinstance(body.fullName, str) else ""

    with get_db() as conn:
        conn.execute(
            "UPDATE users SET preferred_language = ?, full_name = COALESCE(NULLIF(?, ''), full_name) WHERE id = ?",
            (safe_lang, clean_name, user.id),
        )
        conn.execute(
            "UPDATE student_profiles SET grade = ?, class_id = ?, interests_json = ?, onboarding_completed = 1, assessment_score = ? WHERE user_id = ?",
            (safe_grade, f"class-{safe_grade}a", json.dumps(safe_interests), score_pct, user.id),
        )

    update_recommendations_for_topic(
        student_id=user.id,
        subject_id="sub-math",
        topic_key="Fractions",
        accuracy=50 if score_pct < 60 else 75,
        grade=safe_grade,
    )

    award_xp_and_coins(
        student_id=user.id,
        xp_amount=30,
        coins_amount=15,
        source_type="onboarding",
        source_id="initial-assessment",
        description="Completed GyaanQuest Onboarding Adventure",
    )

    return {"user": build_user_profile(user.id), "assessmentScore": score_pct}


@app.get("/api/student/dashboard")
def student_dashboard(user: AuthUser = Depends(require_role("student"))):
    student_id = user.id
    profile = build_user_profile(student_id)
    daily = get_or_create_daily_challenge(student_id)

    with get_db() as conn:
        subjects = [dict(r) for r in conn.execute("SELECT * FROM subjects ORDER BY sort_order ASC").fetchall()]
        progress_rows = [
            dict(r) for r in conn.execute("SELECT * FROM learning_progress WHERE student_id = ?", (student_id,)).fetchall()
        ]
        lesson_counts = {
            r["subject_id"]: r["total"]
            for r in conn.execute("SELECT subject_id, COUNT(*) as total FROM lessons GROUP BY subject_id").fetchall()
        }

        subject_cards = []
        for s in subjects:
            total = lesson_counts.get(s["id"], 0)
            sub_progress = [p for p in progress_rows if p["subject_id"] == s["id"]]
            completed = sum(1 for p in sub_progress if p["status"] == "completed")
            avg_acc = (sum(p["best_accuracy"] for p in sub_progress) / len(sub_progress)) if sub_progress else 0
            pct = round((completed / total) * 100) if total > 0 else 0
            subject_cards.append(
                {
                    **s,
                    "totalLessons": total,
                    "completedLessons": completed,
                    "progressPct": pct,
                    "avgAccuracy": round(avg_acc),
                    "currentLevel": "Advanced" if avg_acc > 80 else "Explorer" if avg_acc >= 60 else "Foundation",
                }
            )

        earned_badges = [
            dict(r)
            for r in conn.execute(
                """
                SELECT b.*, sb.earned_at FROM badges b
                JOIN student_badges sb ON sb.badge_id = b.id
                WHERE sb.student_id = ? ORDER BY sb.earned_at DESC
                """,
                (student_id,),
            ).fetchall()
        ]
        all_badges = [dict(r) for r in conn.execute("SELECT * FROM badges").fetchall()]
        leaderboard = [
            dict(r)
            for r in conn.execute(
                """
                SELECT u.id, u.full_name, u.is_demo, sp.xp, sp.streak_days, sp.grade
                FROM users u
                JOIN student_profiles sp ON sp.user_id = u.id
                WHERE u.role = 'student'
                ORDER BY sp.xp DESC LIMIT 8
                """
            ).fetchall()
        ]
        recommendations = [
            dict(r)
            for r in conn.execute(
                """
                SELECT r.*, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi,
                       s.name_en as subject_name_en, s.name_hi as subject_name_hi
                FROM recommendations r
                LEFT JOIN lessons l ON l.id = r.recommended_lesson_id
                JOIN subjects s ON s.id = r.subject_id
                WHERE r.student_id = ?
                ORDER BY r.accuracy_snapshot ASC
                """,
                (student_id,),
            ).fetchall()
        ]
        recent_lessons = [
            dict(r)
            for r in conn.execute(
                """
                SELECT l.id, l.title_en, l.title_hi, l.subject_id, l.topic_key, l.duration_min,
                       s.name_en as subject_en, s.name_hi as subject_hi, lp.status, lp.best_accuracy
                FROM lessons l
                JOIN subjects s ON s.id = l.subject_id
                LEFT JOIN learning_progress lp ON lp.lesson_id = l.id AND lp.student_id = ?
                ORDER BY CASE WHEN lp.updated_at IS NOT NULL THEN 0 ELSE 1 END, lp.updated_at DESC, l.sort_order ASC
                LIMIT 4
                """,
                (student_id,),
            ).fetchall()
        ]
        recent_rewards = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM xp_transactions WHERE student_id = ? ORDER BY created_at DESC LIMIT 6",
                (student_id,),
            ).fetchall()
        ]
        assignments = [
            dict(r)
            for r in conn.execute(
                """
                SELECT a.*, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi, l.subject_id
                FROM assignments a
                JOIN lessons l ON l.id = a.lesson_id
                JOIN student_profiles sp ON sp.class_id = a.class_id
                WHERE sp.user_id = ?
                ORDER BY a.due_date ASC
                """,
                (student_id,),
            ).fetchall()
        ]

    learning_profile = build_personalized_learning_profile(student_id)
    smart_challenges = get_or_create_smart_challenges(student_id)

    return {
        "profile": profile,
        "dailyChallenge": daily,
        "smartChallenges": smart_challenges,
        "learningProfile": learning_profile,
        "subjectCards": subject_cards,
        "earnedBadges": earned_badges,
        "allBadges": all_badges,
        "leaderboard": leaderboard,
        "recommendations": recommendations,
        "recentLessons": recent_lessons,
        "recentRewards": recent_rewards,
        "assignments": assignments,
    }


# ==========================================
# LEARNING MAP, LESSONS & QUIZ ENGINE
# ==========================================


@app.get("/api/learning/subjects/{subject_id}/map")
def get_subject_map(subject_id: str, user: AuthUser = Depends(require_auth)):
    with get_db() as conn:
        subject = conn.execute(
            "SELECT * FROM subjects WHERE id = ? OR slug = ?", (subject_id, subject_id)
        ).fetchone()
        if not subject:
            raise HTTPException(status_code=404, detail="Subject not found")

        chapters = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM chapters WHERE subject_id = ? ORDER BY sort_order ASC", (subject["id"],)
            ).fetchall()
        ]
        lessons = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM lessons WHERE subject_id = ? ORDER BY sort_order ASC", (subject["id"],)
            ).fetchall()
        ]
        progress = conn.execute(
            "SELECT lesson_id, status, best_accuracy FROM learning_progress WHERE student_id = ? AND subject_id = ?",
            (user.id, subject["id"]),
        ).fetchall()

    prog_map = {p["lesson_id"]: dict(p) for p in progress}
    found_current = False
    mapped_chapters = []
    for ch in chapters:
        ch_lessons = []
        raw_ch_lessons = [l for l in lessons if l["chapter_id"] == ch["id"]]
        for idx, l in enumerate(raw_ch_lessons):
            p = prog_map.get(l["id"])
            node_state = "locked"
            if p and p["status"] == "completed":
                node_state = "completed"
            elif not found_current:
                node_state = "current"
                found_current = True
            elif idx == 0:
                node_state = "current"
            ch_lessons.append(
                {
                    **l,
                    "nodeState": node_state,
                    "bestAccuracy": p["best_accuracy"] if p else None,
                }
            )
        mapped_chapters.append({**ch, "lessons": ch_lessons})

    return {"subject": dict(subject), "chapters": mapped_chapters}


@app.get("/api/learning/lessons/{lesson_id}")
def get_lesson(lesson_id: str, user: AuthUser = Depends(require_auth)):
    with get_db() as conn:
        lesson = conn.execute(
            """
            SELECT l.*, c.title_en as chapter_title_en, c.title_hi as chapter_title_hi,
                   s.name_en as subject_name_en, s.name_hi as subject_name_hi
            FROM lessons l
            JOIN chapters c ON c.id = l.chapter_id
            JOIN subjects s ON s.id = l.subject_id
            WHERE l.id = ?
            """,
            (lesson_id,),
        ).fetchone()
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")

        # Never expose correct_answer_json before quiz submission
        questions = conn.execute(
            "SELECT id, lesson_id, q_type, prompt_en, prompt_hi, options_json, sort_order FROM questions WHERE lesson_id = ? ORDER BY sort_order ASC",
            (lesson_id,),
        ).fetchall()
        progress = conn.execute(
            "SELECT status, best_accuracy FROM learning_progress WHERE student_id = ? AND lesson_id = ?",
            (user.id, lesson_id),
        ).fetchone()

    lesson_dict = dict(lesson)
    return {
        "lesson": {**lesson_dict, "content": json.loads(str(lesson_dict["content_json"]))},
        "questions": [
            {
                "id": q["id"],
                "lessonId": q["lesson_id"],
                "qType": q["q_type"],
                "promptEn": q["prompt_en"],
                "promptHi": q["prompt_hi"],
                "options": json.loads(q["options_json"]),
                "sortOrder": q["sort_order"],
            }
            for q in questions
        ],
        "progress": dict(progress) if progress else {"status": "not_started", "best_accuracy": 0},
    }


@app.post("/api/learning/lessons/{lesson_id}/complete")
def complete_lesson(
    lesson_id: str,
    body: LessonCompleteBody | None = None,
    user: AuthUser = Depends(require_role("student")),
):
    student_id = user.id
    time_spent = max(0, min(7200, int((body.timeSpentSec if body else 120) or 120)))

    with get_db() as conn:
        lesson = conn.execute("SELECT * FROM lessons WHERE id = ?", (lesson_id,)).fetchone()
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")

        existing = conn.execute(
            "SELECT status, best_accuracy FROM learning_progress WHERE student_id = ? AND lesson_id = ?",
            (student_id, lesson_id),
        ).fetchone()

        if not existing:
            conn.execute(
                """
                INSERT INTO learning_progress (id, student_id, lesson_id, subject_id, topic_key, status, best_accuracy, attempts_count, time_spent_sec, completed_at)
                VALUES (?, ?, ?, ?, ?, 'completed', 0, 1, ?, datetime('now'))
                """,
                (str(uuid.uuid4()), student_id, lesson_id, lesson["subject_id"], lesson["topic_key"], time_spent),
            )
        else:
            conn.execute(
                """
                UPDATE learning_progress
                SET status = 'completed',
                    time_spent_sec = time_spent_sec + ?,
                    completed_at = COALESCE(completed_at, datetime('now')),
                    updated_at = datetime('now')
                WHERE student_id = ? AND lesson_id = ?
                """,
                (time_spent, student_id, lesson_id),
            )

    reward = award_xp_and_coins(
        student_id=student_id,
        xp_amount=20,
        coins_amount=10,
        source_type="lesson_complete",
        source_id=lesson_id,
        description=f"Completed lesson: {lesson['title_en']}",
    )

    daily_result = (
        {"challengeCompletedNow": False, "bonusXp": 0}
        if reward["duplicate"]
        else increment_daily_challenge(student_id, lessons=1)
    )
    smart_challenges = update_smart_challenge_progress(
        student_id=student_id,
        lesson_id=lesson_id,
        topic_key=lesson["topic_key"],
        subject_id=lesson["subject_id"],
    )
    unlocked_badges = evaluate_and_unlock_badges(student_id)

    return {
        "reward": reward,
        "dailyResult": daily_result,
        "smartChallenges": smart_challenges,
        "unlockedBadges": unlocked_badges,
        "profile": build_user_profile(student_id),
    }


@app.post("/api/learning/quizzes/{lesson_id}/submit")
def submit_quiz(
    lesson_id: str,
    body: QuizSubmitBody,
    user: AuthUser = Depends(require_role("student")),
):
    student_id = user.id
    with get_db() as conn:
        lesson = conn.execute("SELECT * FROM lessons WHERE id = ?", (lesson_id,)).fetchone()
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")

        if body.clientAttemptId:
            dup = conn.execute(
                "SELECT * FROM quiz_attempts WHERE student_id = ? AND client_attempt_id = ?",
                (student_id, body.clientAttemptId),
            ).fetchone()
            if dup:
                return {
                    "alreadySynced": True,
                    "score": dup["score"],
                    "totalQuestions": dup["total_questions"],
                    "accuracy": dup["accuracy"],
                    "xpAwarded": dup["xp_awarded"],
                    "coinsAwarded": dup["coins_awarded"],
                    "profile": build_user_profile(student_id),
                }

        questions = conn.execute(
            "SELECT * FROM questions WHERE lesson_id = ? ORDER BY sort_order ASC", (lesson_id,)
        ).fetchall()
        if not questions:
            raise HTTPException(status_code=400, detail="No quiz questions found for this lesson.")

    score = 0
    breakdown = []
    for q in questions:
        correct_val = json.loads(q["correct_answer_json"])
        user_val = body.answers.get(q["id"])
        is_correct = False

        if q["q_type"] == "fill_blank":
            is_correct = str(user_val or "").strip().lower() == str(correct_val).strip().lower()
        elif q["q_type"] == "match":
            if isinstance(user_val, dict) and isinstance(correct_val, dict) and len(correct_val) > 0:
                is_correct = all(user_val.get(k) == v for k, v in correct_val.items())
        else:
            is_correct = str(user_val if user_val is not None else "") == str(correct_val)

        if is_correct:
            score += 1
        breakdown.append(
            {
                "questionId": q["id"],
                "isCorrect": is_correct,
                "userAnswer": user_val,
                "correctAnswer": correct_val,
                "explanationEn": q["explanation_en"],
                "explanationHi": q["explanation_hi"],
            }
        )

    accuracy = round((score / len(questions)) * 100)
    is_perfect = score == len(questions)

    first_reward = award_xp_and_coins(
        student_id=student_id,
        xp_amount=30,
        coins_amount=15,
        source_type="quiz_complete",
        source_id=lesson_id,
        description=f"Completed quiz: {lesson['title_en']}",
    )
    bonus_reward = {"awardedXp": 0, "awardedCoins": 0, "duplicate": True}
    if is_perfect:
        bonus_reward = award_xp_and_coins(
            student_id=student_id,
            xp_amount=50,
            coins_amount=20,
            source_type="quiz_perfect",
            source_id=lesson_id,
            description=f"Perfect score bonus on {lesson['title_en']}",
        )

    total_xp = first_reward["awardedXp"] + bonus_reward["awardedXp"]
    total_coins = first_reward["awardedCoins"] + bonus_reward["awardedCoins"]
    time_taken = max(1, int(body.timeTakenSec or 60))
    attempt_id = str(uuid.uuid4())

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO quiz_attempts (id, client_attempt_id, student_id, lesson_id, score, total_questions, accuracy, time_taken_sec, xp_awarded, coins_awarded, answers_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                attempt_id,
                body.clientAttemptId,
                student_id,
                lesson_id,
                score,
                len(questions),
                accuracy,
                time_taken,
                total_xp,
                total_coins,
                json.dumps(body.answers),
            ),
        )
        existing_prog = conn.execute(
            "SELECT best_accuracy, attempts_count FROM learning_progress WHERE student_id = ? AND lesson_id = ?",
            (student_id, lesson_id),
        ).fetchone()
        if not existing_prog:
            conn.execute(
                """
                INSERT INTO learning_progress (id, student_id, lesson_id, subject_id, topic_key, status, best_accuracy, attempts_count, time_spent_sec, completed_at)
                VALUES (?, ?, ?, ?, ?, 'completed', ?, 1, ?, datetime('now'))
                """,
                (
                    str(uuid.uuid4()),
                    student_id,
                    lesson_id,
                    lesson["subject_id"],
                    lesson["topic_key"],
                    accuracy,
                    time_taken,
                ),
            )
        else:
            conn.execute(
                """
                UPDATE learning_progress
                SET status = 'completed',
                    best_accuracy = MAX(best_accuracy, ?),
                    attempts_count = attempts_count + 1,
                    time_spent_sec = time_spent_sec + ?,
                    completed_at = COALESCE(completed_at, datetime('now')),
                    updated_at = datetime('now')
                WHERE student_id = ? AND lesson_id = ?
                """,
                (accuracy, time_taken, student_id, lesson_id),
            )
        sp = conn.execute("SELECT grade FROM student_profiles WHERE user_id = ?", (student_id,)).fetchone()
        grade = sp["grade"] if sp else 7

    update_recommendations_for_topic(
        student_id=student_id,
        subject_id=lesson["subject_id"],
        topic_key=lesson["topic_key"],
        accuracy=accuracy,
        grade=grade,
    )
    daily_result = increment_daily_challenge(student_id, questions=len(questions))
    smart_challenges = update_smart_challenge_progress(
        student_id=student_id,
        lesson_id=lesson_id,
        topic_key=lesson["topic_key"],
        subject_id=lesson["subject_id"],
    )
    unlocked_badges = evaluate_and_unlock_badges(student_id)

    return {
        "attemptId": attempt_id,
        "score": score,
        "totalQuestions": len(questions),
        "accuracy": accuracy,
        "isPerfect": is_perfect,
        "xpAwarded": total_xp + daily_result["bonusXp"] + smart_challenges["smartBonusAwardedNow"],
        "coinsAwarded": total_coins,
        "duplicateRewardSkipped": first_reward["duplicate"] and (not is_perfect or bonus_reward["duplicate"]),
        "dailyResult": daily_result,
        "smartChallenges": smart_challenges,
        "unlockedBadges": unlocked_badges,
        "breakdown": breakdown,
        "profile": build_user_profile(student_id),
    }


# ==========================================
# OFFLINE PACKAGE & SYNC ROUTES
# ==========================================


@app.get("/api/offline/lesson-bundle/{lesson_id}")
def get_offline_bundle(lesson_id: str, _user: AuthUser = Depends(require_auth)):
    with get_db() as conn:
        lesson = conn.execute(
            """
            SELECT l.*, c.title_en as chapter_title_en, c.title_hi as chapter_title_hi,
                   s.name_en as subject_name_en, s.name_hi as subject_name_hi
            FROM lessons l
            JOIN chapters c ON c.id = l.chapter_id
            JOIN subjects s ON s.id = l.subject_id
            WHERE l.id = ?
            """,
            (lesson_id,),
        ).fetchone()
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")

        questions = conn.execute(
            "SELECT * FROM questions WHERE lesson_id = ? ORDER BY sort_order ASC", (lesson_id,)
        ).fetchall()

    lesson_dict = dict(lesson)
    return {
        "lesson": {**lesson_dict, "content": json.loads(str(lesson_dict["content_json"]))},
        "questions": [
            {
                "id": q["id"],
                "lessonId": q["lesson_id"],
                "qType": q["q_type"],
                "promptEn": q["prompt_en"],
                "promptHi": q["prompt_hi"],
                "options": json.loads(q["options_json"]),
                "correctAnswer": json.loads(q["correct_answer_json"]),
                "explanationEn": q["explanation_en"],
                "explanationHi": q["explanation_hi"],
                "sortOrder": q["sort_order"],
            }
            for q in questions
        ],
        "downloadedAt": datetime.now(timezone.utc).isoformat(),
    }


# ==========================================
# GYAANMITRA AI TUTOR ROUTES
# ==========================================


@app.get("/api/ai/status")
def ai_status(_user: AuthUser = Depends(require_auth)):
    return get_configured_ai_provider()


@app.get("/api/tutor/history")
def tutor_history(user: AuthUser = Depends(require_role("student"))):
    with get_db() as conn:
        messages = [
            dict(r)
            for r in conn.execute(
                "SELECT id, role, message, language, subject_context, created_at FROM tutor_conversations WHERE student_id = ? ORDER BY created_at ASC LIMIT 40",
                (user.id,),
            ).fetchall()
        ]
    return {"messages": messages}


@app.post("/api/tutor/chat")
def tutor_chat(body: TutorChatBody, user: AuthUser = Depends(require_role("student"))):
    check_rate_limit("tutor", user.id, 20, 60)

    question = body.question.strip()
    if len(question) < 2 or len(body.question) > 600:
        raise HTTPException(status_code=400, detail="Please enter a study question between 2 and 600 characters.")

    student_id = user.id
    lang = "hi" if body.language == "hi" else "en"

    with get_db() as conn:
        sp = conn.execute("SELECT grade FROM student_profiles WHERE user_id = ?", (student_id,)).fetchone()
        raw_history = conn.execute(
            "SELECT role, message FROM tutor_conversations WHERE student_id = ? ORDER BY created_at DESC LIMIT 8",
            (student_id,),
        ).fetchall()
        history = [{"role": r["role"], "message": r["message"]} for r in reversed(raw_history)]
        conn.execute(
            "INSERT INTO tutor_conversations (id, student_id, role, message, language, subject_context) VALUES (?, ?, 'user', ?, ?, ?)",
            (str(uuid.uuid4()), student_id, question, lang, str(body.subjectContext or "")),
        )

    tutor_reply = ask_gyaanmitra(
        student_id=student_id,
        student_name=user.full_name.split(" ")[0],
        grade=sp["grade"] if sp else 7,
        language=lang,
        mode=body.mode,
        subject_context=body.subjectContext,
        chapter_context=body.chapterContext,
        lesson_context=body.lessonContext,
        lesson_id=body.lessonId,
        question=question,
        history=history,
    )

    with get_db() as conn:
        conn.execute(
            "INSERT INTO tutor_conversations (id, student_id, role, message, language, subject_context) VALUES (?, ?, 'assistant', ?, ?, ?)",
            (
                str(uuid.uuid4()),
                student_id,
                tutor_reply["reply"],
                lang,
                str(tutor_reply["contextUsed"].get("subjectContext") or ""),
            ),
        )

    daily_result = increment_daily_challenge(student_id, tutor=1)
    smart_challenges = update_smart_challenge_progress(student_id, tutor_asked=True)
    unlocked_badges = evaluate_and_unlock_badges(student_id)

    return {
        **tutor_reply,
        "dailyResult": daily_result,
        "smartChallenges": smart_challenges,
        "unlockedBadges": unlocked_badges,
        "profile": build_user_profile(student_id),
    }


# ==========================================
# ADAPTIVE AI QUIZ GENERATOR & GRADING
# ==========================================


@app.post("/api/quizzes/generate", status_code=status.HTTP_201_CREATED)
def generate_quiz_route(body: QuizGenerateBody, user: AuthUser = Depends(require_auth)):
    check_rate_limit("quiz-gen", user.id, 15, 60)

    safe_topic = body.topic.strip()[:80] or "Fractions"
    safe_diff = body.difficulty if body.difficulty in {"easy", "medium", "hard"} else "medium"
    safe_lang = "hi" if body.language == "hi" else "en"
    safe_count = min(5, max(3, int(body.count or 4)))

    grade = 7
    with get_db() as conn:
        if user.role == "student":
            sp = conn.execute("SELECT grade FROM student_profiles WHERE user_id = ?", (user.id,)).fetchone()
            if sp:
                grade = sp["grade"]
        sub_row = conn.execute(
            "SELECT id, name_en FROM subjects WHERE id = ? OR slug = ?",
            (body.subjectId, body.subjectId),
        ).fetchone()

    resolved_subject_name = (
        body.subjectName.strip()
        if isinstance(body.subjectName, str) and body.subjectName.strip()
        else (sub_row["name_en"] if sub_row else "Mathematics")
    )

    quiz = generate_adaptive_quiz(
        topic=safe_topic,
        subject_name=resolved_subject_name,
        grade=grade,
        difficulty=safe_diff,
        count=safe_count,
        language=safe_lang,
    )

    quiz_id = str(uuid.uuid4())
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO generated_quizzes (id, creator_id, subject_id, topic_key, grade, difficulty, language, questions_json, provider, validated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """,
            (
                quiz_id,
                user.id,
                sub_row["id"] if sub_row else None,
                quiz["topic"],
                grade,
                quiz["difficulty"],
                quiz["language"],
                json.dumps(quiz["questions"]),
                quiz["provider"],
            ),
        )

    client_questions = [{k: v for k, v in q.items() if k != "correct_answer"} for q in quiz["questions"]]
    return {
        "quizId": quiz_id,
        "topic": quiz["topic"],
        "subjectId": sub_row["id"] if sub_row else None,
        "subjectName": resolved_subject_name,
        "difficulty": quiz["difficulty"],
        "language": quiz["language"],
        "provider": quiz["provider"],
        "isFallback": quiz["isFallback"],
        "questions": client_questions,
    }


@app.post("/api/quizzes/generated/{quiz_id}/submit")
def submit_generated_quiz(
    quiz_id: str,
    body: GeneratedQuizSubmitBody,
    user: AuthUser = Depends(require_role("student")),
):
    check_rate_limit("quiz-submit", user.id, 20, 60)
    student_id = user.id

    with get_db() as conn:
        quiz_row = conn.execute("SELECT * FROM generated_quizzes WHERE id = ?", (quiz_id,)).fetchone()
        if not quiz_row:
            raise HTTPException(status_code=404, detail="Generated quiz not found.")

        existing_attempt = conn.execute(
            "SELECT id FROM generated_quiz_attempts WHERE quiz_id = ? AND student_id = ?",
            (quiz_id, student_id),
        ).fetchone()

    questions = json.loads(quiz_row["questions_json"])
    score = 0
    breakdown = []
    for q in questions:
        user_ans = str(body.answers.get(q["id"], "")).strip()
        is_correct = user_ans == q["correct_answer"]
        if is_correct:
            score += 1
        breakdown.append(
            {
                "questionId": q["id"],
                "question": q["question"],
                "isCorrect": is_correct,
                "userAnswer": user_ans or None,
                "correctAnswer": q["correct_answer"],
                "explanation": q["explanation"],
            }
        )

    accuracy = round((score / len(questions)) * 100) if questions else 0
    xp_awarded = 0
    coins_awarded = 0
    if not existing_attempt:
        base_xp = 35 if accuracy >= 80 else 20
        base_coins = 15 if accuracy >= 80 else 8
        reward = award_xp_and_coins(
            student_id=student_id,
            xp_amount=base_xp,
            coins_amount=base_coins,
            source_type="adaptive_quiz",
            source_id=quiz_id,
            description=f"Completed Adaptive AI Quiz: {quiz_row['topic_key']}",
        )
        xp_awarded = reward["awardedXp"]
        coins_awarded = reward["awardedCoins"]
        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO generated_quiz_attempts (id, quiz_id, student_id, score, total_questions, accuracy, xp_awarded, answers_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    quiz_id,
                    student_id,
                    score,
                    len(questions),
                    accuracy,
                    xp_awarded,
                    json.dumps(body.answers),
                ),
            )

    if quiz_row["subject_id"]:
        update_recommendations_for_topic(
            student_id=student_id,
            subject_id=quiz_row["subject_id"],
            topic_key=quiz_row["topic_key"],
            accuracy=accuracy,
            grade=quiz_row["grade"],
        )

    daily_result = increment_daily_challenge(student_id, questions=len(questions))
    smart_challenges = update_smart_challenge_progress(
        student_id=student_id,
        topic_key=quiz_row["topic_key"],
        subject_id=quiz_row["subject_id"],
        adaptive_quiz_completed=True,
    )
    unlocked_badges = evaluate_and_unlock_badges(student_id)

    return {
        "quizId": quiz_id,
        "score": score,
        "totalQuestions": len(questions),
        "accuracy": accuracy,
        "xpAwarded": xp_awarded + daily_result["bonusXp"] + smart_challenges["smartBonusAwardedNow"],
        "coinsAwarded": coins_awarded,
        "alreadySubmitted": bool(existing_attempt),
        "breakdown": breakdown,
        "dailyResult": daily_result,
        "smartChallenges": smart_challenges,
        "unlockedBadges": unlocked_badges,
        "profile": build_user_profile(student_id),
    }


# ==========================================
# TEACHER DASHBOARD ROUTES (RBAC + OWNERSHIP)
# ==========================================


@app.get("/api/teacher/overview")
def teacher_overview(user: AuthUser = Depends(require_role("teacher"))):
    teacher_id = user.id
    with get_db() as conn:
        tp = conn.execute(
            "SELECT assigned_class_ids_json, subject_specialty FROM teacher_profiles WHERE user_id = ?",
            (teacher_id,),
        ).fetchone()
        assigned_class_ids: list[str] = json.loads(tp["assigned_class_ids_json"]) if tp else []
        if not assigned_class_ids:
            return {
                "classes": [],
                "students": [],
                "subjectAnalytics": [],
                "topicGaps": [],
                "assignments": [],
                "lessons": [],
            }

        placeholders = ",".join("?" for _ in assigned_class_ids)
        classes = [
            dict(r)
            for r in conn.execute(f"SELECT * FROM classes WHERE id IN ({placeholders})", assigned_class_ids).fetchall()
        ]
        students = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT u.id, u.full_name, u.email, u.preferred_language, sp.grade, sp.class_id, sp.xp, sp.coins, sp.streak_days,
                       COALESCE(ROUND(AVG(lp.best_accuracy)), 0) as avg_accuracy,
                       COUNT(CASE WHEN lp.status = 'completed' THEN 1 END) as completed_lessons
                FROM users u
                JOIN student_profiles sp ON sp.user_id = u.id
                LEFT JOIN learning_progress lp ON lp.student_id = u.id
                WHERE u.role = 'student' AND sp.class_id IN ({placeholders})
                GROUP BY u.id
                ORDER BY sp.xp DESC
                """,
                assigned_class_ids,
            ).fetchall()
        ]
        subject_analytics = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT s.id, s.name_en, s.name_hi,
                       COALESCE(ROUND(AVG(lp.best_accuracy)), 0) as avg_accuracy,
                       COUNT(lp.id) as attempts
                FROM subjects s
                LEFT JOIN learning_progress lp ON lp.subject_id = s.id
                AND lp.student_id IN (SELECT user_id FROM student_profiles WHERE class_id IN ({placeholders}))
                GROUP BY s.id
                ORDER BY s.sort_order ASC
                """,
                assigned_class_ids,
            ).fetchall()
        ]
        topic_gaps = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT lp.topic_key, ROUND(AVG(lp.best_accuracy)) as avg_accuracy, COUNT(DISTINCT lp.student_id) as student_count
                FROM learning_progress lp
                JOIN student_profiles sp ON sp.user_id = lp.student_id
                WHERE sp.class_id IN ({placeholders})
                GROUP BY lp.topic_key
                ORDER BY avg_accuracy ASC
                """,
                assigned_class_ids,
            ).fetchall()
        ]
        assignments = [
            dict(r)
            for r in conn.execute(
                """
                SELECT a.*, c.name as class_name, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi
                FROM assignments a
                JOIN classes c ON c.id = a.class_id
                JOIN lessons l ON l.id = a.lesson_id
                WHERE a.teacher_id = ?
                ORDER BY a.created_at DESC
                """,
                (teacher_id,),
            ).fetchall()
        ]
        lessons = [
            dict(r)
            for r in conn.execute(
                "SELECT id, title_en, title_hi, subject_id, topic_key FROM lessons ORDER BY sort_order ASC"
            ).fetchall()
        ]

    return {
        "classes": classes,
        "students": students,
        "subjectAnalytics": subject_analytics,
        "topicGaps": topic_gaps,
        "assignments": assignments,
        "lessons": lessons,
    }


@app.get("/api/teacher/students/{student_id}")
def teacher_student_detail(student_id: str, user: AuthUser = Depends(require_role("teacher"))):
    with get_db() as conn:
        tp = conn.execute(
            "SELECT assigned_class_ids_json FROM teacher_profiles WHERE user_id = ?", (user.id,)
        ).fetchone()
        assigned_class_ids: list[str] = json.loads(tp["assigned_class_ids_json"]) if tp else []
        sp = conn.execute("SELECT class_id FROM student_profiles WHERE user_id = ?", (student_id,)).fetchone()
        if not sp or sp["class_id"] not in assigned_class_ids:
            raise HTTPException(status_code=403, detail="Student is not in your assigned classes.")

        progress = [
            dict(r)
            for r in conn.execute(
                """
                SELECT lp.*, l.title_en, l.title_hi, s.name_en as subject_name_en
                FROM learning_progress lp
                JOIN lessons l ON l.id = lp.lesson_id
                JOIN subjects s ON s.id = lp.subject_id
                WHERE lp.student_id = ?
                """,
                (student_id,),
            ).fetchall()
        ]
        recommendations = [
            dict(r) for r in conn.execute("SELECT * FROM recommendations WHERE student_id = ?", (student_id,)).fetchall()
        ]

    return {
        "profile": build_user_profile(student_id),
        "progress": progress,
        "recommendations": recommendations,
    }


@app.post("/api/teacher/assignments", status_code=status.HTTP_201_CREATED)
def create_assignment(body: AssignmentBody, user: AuthUser = Depends(require_role("teacher"))):
    with get_db() as conn:
        tp = conn.execute(
            "SELECT assigned_class_ids_json FROM teacher_profiles WHERE user_id = ?", (user.id,)
        ).fetchone()
        assigned_class_ids: list[str] = json.loads(tp["assigned_class_ids_json"]) if tp else []
        if body.classId not in assigned_class_ids:
            raise HTTPException(status_code=403, detail="You can only assign work to your assigned classes.")
        if len(body.title.strip()) < 3:
            raise HTTPException(status_code=400, detail="Assignment title and lesson are required.")

        aid = str(uuid.uuid4())
        due = body.dueDate or (datetime.now(timezone.utc) + timedelta(days=3)).date().isoformat()
        conn.execute(
            "INSERT INTO assignments (id, teacher_id, class_id, lesson_id, title, due_date) VALUES (?, ?, ?, ?, ?, ?)",
            (aid, user.id, body.classId, body.lessonId, body.title.strip(), due),
        )
    return {"id": aid}


@app.get("/api/teacher/ai-insights")
def teacher_ai_insights(user: AuthUser = Depends(require_role("teacher"))):
    check_rate_limit("teacher-ai", user.id, 15, 60)

    with get_db() as conn:
        tp = conn.execute(
            "SELECT assigned_class_ids_json FROM teacher_profiles WHERE user_id = ?", (user.id,)
        ).fetchone()
        assigned_class_ids: list[str] = json.loads(tp["assigned_class_ids_json"]) if tp else []
        if not assigned_class_ids:
            return {
                "metrics": {
                    "classNames": [],
                    "totalStudents": 0,
                    "averageAccuracy": 0,
                    "weakTopics": [],
                    "strugglingStudents": [],
                },
                "summary": "No classes are assigned yet.",
                "provider": "fallback",
                "isFallback": True,
            }

        placeholders = ",".join("?" for _ in assigned_class_ids)
        classes = conn.execute(f"SELECT name FROM classes WHERE id IN ({placeholders})", assigned_class_ids).fetchall()
        students = conn.execute(
            f"""
            SELECT u.full_name, COALESCE(ROUND(AVG(CASE WHEN lp.best_accuracy > 0 THEN lp.best_accuracy END)), 0) as avg_accuracy
            FROM users u
            JOIN student_profiles sp ON sp.user_id = u.id
            LEFT JOIN learning_progress lp ON lp.student_id = u.id
            WHERE u.role = 'student' AND sp.class_id IN ({placeholders})
            GROUP BY u.id
            """,
            assigned_class_ids,
        ).fetchall()
        topic_gaps = conn.execute(
            f"""
            SELECT lp.topic_key, ROUND(AVG(lp.best_accuracy)) as avg_accuracy, COUNT(DISTINCT lp.student_id) as student_count
            FROM learning_progress lp
            JOIN student_profiles sp ON sp.user_id = lp.student_id
            WHERE sp.class_id IN ({placeholders}) AND lp.best_accuracy > 0
            GROUP BY lp.topic_key
            HAVING avg_accuracy < 75
            ORDER BY avg_accuracy ASC
            """,
            assigned_class_ids,
        ).fetchall()

    graded = [s for s in students if s["avg_accuracy"] > 0]
    avg_acc = round(sum(s["avg_accuracy"] for s in graded) / len(graded)) if graded else 0
    metrics = {
        "classNames": [c["name"] for c in classes],
        "totalStudents": len(students),
        "averageAccuracy": avg_acc,
        "weakTopics": [
            {
                "topic": t["topic_key"],
                "avgAccuracy": round(t["avg_accuracy"]),
                "studentsCount": t["student_count"],
            }
            for t in topic_gaps
        ],
        "strugglingStudents": [
            {"name": s["full_name"], "avgAccuracy": round(s["avg_accuracy"])}
            for s in students
            if 0 < s["avg_accuracy"] < 68
        ],
    }
    insights = generate_teacher_class_insights(metrics)
    return {"metrics": metrics, **insights}


# ==========================================
# PARENT DASHBOARD ROUTES (OWNERSHIP CHECK)
# ==========================================


@app.get("/api/parent/overview")
def parent_overview(user: AuthUser = Depends(require_role("parent"))):
    with get_db() as conn:
        pp = conn.execute(
            "SELECT linked_student_ids_json FROM parent_profiles WHERE user_id = ?", (user.id,)
        ).fetchone()
        linked_ids: list[str] = json.loads(pp["linked_student_ids_json"]) if pp else []

    if not linked_ids:
        return {"children": []}

    children = []
    for child_id in linked_ids:
        profile = build_user_profile(child_id)
        if not profile:
            continue
        with get_db() as conn:
            progress = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT lp.*, l.title_en, l.title_hi, s.name_en as subject_en, s.name_hi as subject_hi
                    FROM learning_progress lp
                    JOIN lessons l ON l.id = lp.lesson_id
                    JOIN subjects s ON s.id = lp.subject_id
                    WHERE lp.student_id = ?
                    ORDER BY lp.updated_at DESC
                    """,
                    (child_id,),
                ).fetchall()
            ]
            badges = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT b.*, sb.earned_at FROM badges b
                    JOIN student_badges sb ON sb.badge_id = b.id
                    WHERE sb.student_id = ? ORDER BY sb.earned_at DESC
                    """,
                    (child_id,),
                ).fetchall()
            ]
            recommendations = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT r.*, s.name_en as subject_en, s.name_hi as subject_hi
                    FROM recommendations r
                    JOIN subjects s ON s.id = r.subject_id
                    WHERE r.student_id = ?
                    """,
                    (child_id,),
                ).fetchall()
            ]
            recent_xp = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM xp_transactions WHERE student_id = ? ORDER BY created_at DESC LIMIT 6",
                    (child_id,),
                ).fetchall()
            ]
        children.append(
            {
                "profile": profile,
                "progress": progress,
                "badges": badges,
                "recommendations": recommendations,
                "recentXp": recent_xp,
            }
        )
    return {"children": children}


@app.get("/api/parent/ai-report/{student_id}")
def parent_ai_report(
    student_id: str,
    lang: str | None = Query(default=None),
    user: AuthUser = Depends(require_role("parent")),
):
    check_rate_limit("parent-ai", user.id, 15, 60)

    with get_db() as conn:
        pp = conn.execute(
            "SELECT linked_student_ids_json FROM parent_profiles WHERE user_id = ?", (user.id,)
        ).fetchone()
        linked_ids: list[str] = json.loads(pp["linked_student_ids_json"]) if pp else []
        if student_id not in linked_ids:
            raise HTTPException(status_code=403, detail="You are not authorized to view reports for this student.")

        completed_lessons = conn.execute(
            "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND status = 'completed'",
            (student_id,),
        ).fetchone()["c"]

    profile = build_user_profile(student_id)
    if not profile or "studentProfile" not in profile:
        raise HTTPException(status_code=404, detail="Student profile not found.")

    resolved_lang = "hi" if lang == "hi" else "en" if lang == "en" else user.preferred_language
    learning_profile = build_personalized_learning_profile(student_id)
    sp = profile["studentProfile"]

    metrics = {
        "studentName": profile["fullName"],
        "grade": sp["grade"],
        "language": resolved_lang,
        "xp": sp["xp"],
        "streakDays": sp["streakDays"],
        "completedLessons": completed_lessons,
        "averageAccuracy": learning_profile["overallAccuracy"],
        "strongTopics": [f"{s['nameEn']} ({s['avgAccuracy']}%)" for s in learning_profile["strongSubjects"]],
        "weakTopics": [f"{g['topicKey']} ({g['accuracy']}%)" for g in learning_profile["learningGaps"]],
    }
    result = generate_parent_weekly_report(metrics)
    return {"metrics": metrics, **result}


# ==========================================
# ADMIN DASHBOARD ROUTES (RBAC + AUDIT LOGS)
# ==========================================


@app.get("/api/admin/overview")
def admin_overview(_user: AuthUser = Depends(require_role("admin"))):
    with get_db() as conn:
        schools = [dict(r) for r in conn.execute("SELECT * FROM schools").fetchall()]
        classes = [dict(r) for r in conn.execute("SELECT * FROM classes ORDER BY grade ASC").fetchall()]
        subjects = [dict(r) for r in conn.execute("SELECT * FROM subjects ORDER BY sort_order ASC").fetchall()]
        users = [
            dict(r)
            for r in conn.execute(
                "SELECT id, email, full_name, role, school_id, preferred_language, is_demo, created_at FROM users ORDER BY created_at DESC"
            ).fetchall()
        ]
        lessons = [
            dict(r)
            for r in conn.execute(
                """
                SELECT l.id, l.title_en, l.title_hi, l.grade, l.topic_key, l.difficulty, s.name_en as subject_name
                FROM lessons l JOIN subjects s ON s.id = l.subject_id ORDER BY s.sort_order ASC, l.sort_order ASC
                """
            ).fetchall()
        ]
        audit_logs = [
            dict(r) for r in conn.execute("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 20").fetchall()
        ]
        total_students = conn.execute("SELECT COUNT(*) as c FROM users WHERE role = 'student'").fetchone()["c"]
        total_completions = conn.execute(
            "SELECT COUNT(*) as c FROM learning_progress WHERE status = 'completed'"
        ).fetchone()["c"]

    return {
        "schools": schools,
        "classes": classes,
        "subjects": subjects,
        "users": users,
        "lessons": lessons,
        "auditLogs": audit_logs,
        "stats": {
            "totalUsers": len(users),
            "totalStudents": total_students,
            "totalLessons": len(lessons),
            "totalCompletions": total_completions,
        },
    }


@app.patch("/api/admin/users/{user_id}/role")
def admin_update_role(user_id: str, body: UpdateRoleBody, user: AuthUser = Depends(require_role("admin"))):
    if body.role not in {"student", "teacher", "parent", "admin"}:
        raise HTTPException(status_code=400, detail="Invalid role")
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot change your own active admin role.")

    with get_db() as conn:
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (body.role, user_id))
    log_audit(user.id, "UPDATE_ROLE", "user", user_id, f"Changed role to {body.role}")
    return {"ok": True}


@app.post("/api/admin/lessons", status_code=status.HTTP_201_CREATED)
def admin_create_lesson(body: CreateLessonBody, user: AuthUser = Depends(require_role("admin"))):
    if not body.subjectId or not body.titleEn.strip() or not body.topicKey.strip():
        raise HTTPException(status_code=400, detail="Subject, title, and topic are required.")

    safe_grade = min(10, max(6, int(body.grade or 7)))
    safe_diff = body.difficulty if body.difficulty in {"foundational", "practice", "advanced"} else "foundational"
    title_en = body.titleEn.strip()
    title_hi = (body.titleHi or title_en).strip()
    topic_key = body.topicKey.strip()

    content = {
        "image": "/src/assets/images/hero_learning_adventure_1795416849901.jpg",
        "simulationType": "concept-cards",
        "sections": [
            {
                "heading_en": title_en,
                "heading_hi": title_hi,
                "body_en": body.summaryEn or f"Interactive exploration of {topic_key} for Class {safe_grade}.",
                "body_hi": body.summaryEn or f"{topic_key} का संवादात्मक अध्ययन।",
                "example_en": "Explore with real-world examples from Indian daily life.",
                "example_hi": "दैनिक जीवन के उदाहरणों के साथ सीखें।",
            }
        ],
        "checkpoint": {
            "question_en": f"Quick check: Have you reviewed the core idea of {topic_key}?",
            "question_hi": f"त्वरित जाँच: क्या आपने {topic_key} की मुख्य बात समझी?",
            "options_en": ["Yes, ready for quiz", "Need one more look"],
            "options_hi": ["हाँ, प्रश्नोत्तरी के लिए तैयार", "एक बार फिर देखें"],
            "correctIndex": 0,
            "hint_en": "Select Yes once you finish reading.",
            "hint_hi": "पढ़ने के बाद हाँ चुनें।",
        },
    }

    lesson_id = str(uuid.uuid4())
    with get_db() as conn:
        chapter = conn.execute(
            "SELECT id FROM chapters WHERE subject_id = ? LIMIT 1", (body.subjectId,)
        ).fetchone()
        if not chapter:
            ch_id = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO chapters (id, subject_id, grade, title_en, title_hi, description_en, description_hi, sort_order) VALUES (?, ?, ?, ?, ?, '', '', 1)",
                (ch_id, body.subjectId, safe_grade, topic_key, topic_key),
            )
            chapter_id = ch_id
        else:
            chapter_id = chapter["id"]

        conn.execute(
            "INSERT INTO lessons (id, chapter_id, subject_id, grade, title_en, title_hi, topic_key, difficulty, duration_min, xp_reward, sort_order, content_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 8, 20, 99, ?)",
            (
                lesson_id,
                chapter_id,
                body.subjectId,
                safe_grade,
                title_en,
                title_hi,
                topic_key,
                safe_diff,
                json.dumps(content),
            ),
        )

    log_audit(user.id, "CREATE_LESSON", "lesson", lesson_id, f"Created {title_en}")
    return {"id": lesson_id}
