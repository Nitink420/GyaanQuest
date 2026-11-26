import json
import os
import re
import time
from dataclasses import dataclass
from typing import Any

try:
    from google import genai
    from google.genai import types
    _HAS_GENAI = True
except Exception:
    genai = None  # type: ignore
    types = None  # type: ignore
    _HAS_GENAI = False

UNSAFE_INPUT_RE = re.compile(
    r"\b(suicide|self-harm|kill myself|weapon|bomb|explosive|porn|nude|drug abuse|cocaine|gambling|credit card|aadhaar|password)\b",
    re.IGNORECASE,
)


@dataclass
class AITextResult:
    text: str
    provider: str
    model: str
    is_fallback: bool


@dataclass
class AIJsonResult:
    data: dict[str, Any] | None
    provider: str
    model: str
    is_fallback: bool


def is_unsafe_educational_prompt(text: str) -> bool:
    return bool(UNSAFE_INPUT_RE.search(text))


def sanitize_ai_output(text: str) -> str:
    return re.sub(r"<script[\s\S]*?>[\s\S]*?</script>", "", text, flags=re.IGNORECASE).strip()


def _get_gemini_api_key() -> str | None:
    key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if not key or key == "MY_GEMINI_API_KEY" or len(key) < 10:
        return None
    return key


AVAILABLE_GEMINI_MODELS = [
    {"id": "gemini-4-hydrogen", "label": "Gemini 4 Hydrogen (Smart)"},
    {"id": "gemini-3.1-flash-lite", "label": "Gemini 3.1 Flash Lite (Fast)"},
]
_ALLOWED_MODELS = {m["id"] for m in AVAILABLE_GEMINI_MODELS}


def resolve_gemini_model(requested: str | None = None) -> str:
    if requested and requested.strip() in _ALLOWED_MODELS:
        return requested.strip()
    env_model = (os.getenv("AI_MODEL") or "").strip()
    if env_model in _ALLOWED_MODELS:
        return env_model
    return "gemini-4-hydrogen"


def get_configured_ai_provider() -> dict[str, Any]:
    api_key = _get_gemini_api_key()
    if api_key:
        model = resolve_gemini_model()
        return {
            "provider": "gemini",
            "providerLabel": "GoogleGenAI (Gemini)",
            "sdk": "google-genai",
            "model": model,
            "configured": True,
            "availableModels": AVAILABLE_GEMINI_MODELS,
        }
    return {
        "provider": "fallback",
        "providerLabel": "Study Guide Fallback",
        "sdk": "rule-fallback",
        "model": "gyaanquest-rule-fallback",
        "configured": False,
        "availableModels": AVAILABLE_GEMINI_MODELS,
    }


def _get_gemini_client() -> Any | None:
    if not _HAS_GENAI or genai is None:
        return None
    api_key = _get_gemini_api_key()
    if not api_key:
        return None
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(headers={"User-Agent": "aistudio-build"}),
    )


def generate_ai_text(
    system_instruction: str,
    prompt: str,
    fallback_text: str,
    preferred_model: str | None = None,
) -> AITextResult:
    cfg = get_configured_ai_provider()
    client = _get_gemini_client()
    if not cfg["configured"] or not client:
        return AITextResult(
            text=fallback_text,
            provider="fallback",
            model=cfg["model"],
            is_fallback=True,
        )

    model_name = resolve_gemini_model(preferred_model or cfg["model"])
    thinking_level = (
        types.ThinkingLevel.MINIMAL if model_name == "gemini-3.1-flash-lite" else types.ThinkingLevel.LOW
    )

    for attempt in range(2):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    thinking_config=types.ThinkingConfig(thinking_level=thinking_level),
                ),
            )
            text = (response.text or "").strip()
            if text:
                return AITextResult(
                    text=sanitize_ai_output(text),
                    provider="gemini",
                    model=model_name,
                    is_fallback=False,
                )
        except Exception:
            if attempt == 0:
                time.sleep(0.4)
                continue
    return AITextResult(
        text=fallback_text,
        provider="fallback",
        model="gyaanquest-rule-fallback",
        is_fallback=True,
    )


def generate_ai_json(
    system_instruction: str,
    prompt: str,
    response_schema: Any,
    preferred_model: str | None = None,
) -> AIJsonResult:
    cfg = get_configured_ai_provider()
    client = _get_gemini_client()
    if not cfg["configured"] or not client:
        return AIJsonResult(
            data=None,
            provider="fallback",
            model=cfg["model"],
            is_fallback=True,
        )

    model_name = resolve_gemini_model(preferred_model or cfg["model"])
    thinking_level = (
        types.ThinkingLevel.MINIMAL if model_name == "gemini-3.1-flash-lite" else types.ThinkingLevel.LOW
    )

    try:
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=response_schema,
                thinking_config=types.ThinkingConfig(thinking_level=thinking_level),
            ),
        )
        raw = (response.text or "").strip()
        if raw:
            return AIJsonResult(
                data=json.loads(raw),
                provider="gemini",
                model=model_name,
                is_fallback=False,
            )
    except Exception:
        pass

    return AIJsonResult(
        data=None,
        provider="fallback",
        model="gyaanquest-rule-fallback",
        is_fallback=True,
    )
