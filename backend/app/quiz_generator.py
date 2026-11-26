import time
from typing import Any

try:
    from google.genai import types
except Exception:
    types = None  # type: ignore

from .ai_service import generate_ai_json

FALLBACK_EN: dict[str, list[dict[str, Any]]] = {
    "Fractions": [
        {
            "id": "fb-frac-1",
            "question": "What is 1/2 + 1/2?",
            "options": ["1", "2", "1/4", "2/4"],
            "correct_answer": "1",
            "hint": "Two halves of a roti put together make how many whole rotis?",
            "explanation": "Two halves (1/2 + 1/2 = 2/2) make 1 whole.",
        },
        {
            "id": "fb-frac-2",
            "question": "Which fraction is equivalent to 2/4?",
            "options": ["1/2", "3/4", "1/4", "2/3"],
            "correct_answer": "1/2",
            "hint": "Divide both numerator and denominator of 2/4 by 2.",
            "explanation": "Dividing numerator and denominator of 2/4 by 2 gives 1/2.",
        },
        {
            "id": "fb-frac-3",
            "question": "A guava is cut into 6 equal pieces. If you share 2 pieces, what fraction remains?",
            "options": ["4/6", "2/6", "3/6", "5/6"],
            "correct_answer": "4/6",
            "hint": "Subtract 2 shared pieces from 6 total pieces.",
            "explanation": "6 - 2 = 4 pieces left out of 6, which is 4/6.",
        },
    ],
    "Decimals": [
        {
            "id": "fb-dec-1",
            "question": "How is 4 Rupees and 50 Paise written as a decimal?",
            "options": ["₹4.50", "₹4.05", "₹45.0", "₹0.45"],
            "correct_answer": "₹4.50",
            "hint": "50 paise is half a rupee (50/100).",
            "explanation": "4 whole rupees and 50 paise equals ₹4.50.",
        },
        {
            "id": "fb-dec-2",
            "question": "What is 1.5 + 2.5?",
            "options": ["4.0", "3.10", "3.5", "4.5"],
            "correct_answer": "4.0",
            "hint": "Add 0.5 + 0.5 first to make 1 whole.",
            "explanation": "1.5 + 2.5 = 4.0.",
        },
        {
            "id": "fb-dec-3",
            "question": "Which decimal is the largest?",
            "options": ["0.75", "0.57", "0.09", "0.7"],
            "correct_answer": "0.75",
            "hint": "Compare tenths first, then hundredths (0.7 = 0.70).",
            "explanation": "0.75 is greater than 0.70, 0.57, and 0.09.",
        },
    ],
}

FALLBACK_HI: dict[str, list[dict[str, Any]]] = {
    "Fractions": [
        {
            "id": "fb-hi-frac-1",
            "question": "1/2 + 1/2 का मान क्या होगा?",
            "options": ["1", "2", "1/4", "2/4"],
            "correct_answer": "1",
            "hint": "दो आधी रोटियाँ मिलकर कितनी पूरी रोटी बनाती हैं?",
            "explanation": "दो आधे हिस्से मिलकर 1 पूरा हिस्सा (2/2 = 1) बनाते हैं।",
        },
        {
            "id": "fb-hi-frac-2",
            "question": "इनमें से कौन सा भिन्न 2/4 के बराबर है?",
            "options": ["1/2", "3/4", "1/4", "2/3"],
            "correct_answer": "1/2",
            "hint": "अंश और हर दोनों को 2 से भाग देकर देखें।",
            "explanation": "2/4 को 2 से सरल करने पर 1/2 प्राप्त होता है।",
        },
        {
            "id": "fb-hi-frac-3",
            "question": "एक अमरूद के 6 बराबर टुकड़े हैं। यदि आप 2 टुकड़े बाँट दें, तो कितना हिस्सा बचेगा?",
            "options": ["4/6", "2/6", "3/6", "5/6"],
            "correct_answer": "4/6",
            "hint": "कुल 6 टुकड़ों में से 2 टुकड़े घटाएँ।",
            "explanation": "6 में से 2 बाँटने पर 4 टुकड़े बचे, यानी 4/6।",
        },
    ]
}


def validate_ai_questions(raw: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not raw or not isinstance(raw.get("questions"), list):
        return []
    valid: list[dict[str, Any]] = []
    ts = int(time.time() * 1000)
    for idx, q in enumerate(raw["questions"]):
        if not isinstance(q, dict):
            continue
        text = str(q.get("question") or "").strip()
        opts = q.get("options")
        answer = str(q.get("correct_answer") or "").strip()
        explanation = str(q.get("explanation") or "").strip()
        if len(text) < 8 or not isinstance(opts, list):
            continue
        clean_opts = list(dict.fromkeys(str(o).strip() for o in opts if str(o).strip()))
        if len(clean_opts) != 4 or answer not in clean_opts or len(explanation) < 6:
            continue
        valid.append(
            {
                "id": f"aiq-{ts}-{idx}",
                "question": text,
                "options": clean_opts,
                "correct_answer": answer,
                "hint": str(q.get("hint") or "Break the problem into small steps.").strip(),
                "explanation": explanation,
            }
        )
    return valid


def generate_adaptive_quiz(
    topic: str,
    subject_name: str,
    grade: int,
    difficulty: str,
    count: int,
    language: str,
) -> dict[str, Any]:
    safe_count = min(5, max(3, count))
    lang = "hi" if language == "hi" else "en"
    lang_label = "Hindi (Devanagari)" if lang == "hi" else "English"

    prompt = f"""Generate {safe_count} multiple-choice quiz questions for a Class {grade} student in India.
Subject: {subject_name}
Topic: {topic}
Difficulty: {difficulty}
Language: {lang_label}

Requirements:
- Each question must have exactly 4 distinct options.
- "correct_answer" MUST match one of the 4 strings in "options" verbatim.
- Include a short helpful "hint" and a clear 1-2 sentence "explanation"."""

    if types is None:
        schema = None
    else:
        schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                "questions": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "question": types.Schema(type=types.Type.STRING),
                            "options": types.Schema(
                                type=types.Type.ARRAY,
                                items=types.Schema(type=types.Type.STRING),
                            ),
                            "correct_answer": types.Schema(type=types.Type.STRING),
                            "hint": types.Schema(type=types.Type.STRING),
                            "explanation": types.Schema(type=types.Type.STRING),
                        },
                    ),
                )
            },
        )

    ai_res = generate_ai_json(
        system_instruction=f"You are an expert Indian NCERT curriculum quiz author for Class {grade}.",
        prompt=prompt,
        response_schema=schema,
    )
    validated = validate_ai_questions(ai_res.data)
    if len(validated) >= 3:
        return {
            "topic": topic,
            "difficulty": difficulty,
            "language": lang,
            "provider": ai_res.provider,
            "isFallback": ai_res.is_fallback,
            "questions": validated[:safe_count],
        }

    bank = FALLBACK_HI if lang == "hi" else FALLBACK_EN
    items = bank.get(topic) or bank["Fractions"]
    ts = int(time.time() * 1000)
    return {
        "topic": topic,
        "difficulty": difficulty,
        "language": lang,
        "provider": "fallback",
        "isFallback": True,
        "questions": [{**q, "id": f"fb-{ts}-{i}"} for i, q in enumerate(items[:safe_count])],
    }
