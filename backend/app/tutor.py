from typing import Any

from .ai_service import generate_ai_text, is_unsafe_educational_prompt
from .database import get_db

VALID_MODES = {"explain", "hint", "practice", "mistake", "revision", "challenge"}

MODE_INSTRUCTIONS = {
    "explain": "Explain the concept clearly from scratch in simple words using an everyday Indian example (roti, rupees/paise, cricket, mango, train). End with 1 gentle check question.",
    "hint": "Do NOT give away the final answer. Provide a small, encouraging step-by-step hint so the student can solve it themselves.",
    "practice": "Create 1 short, class-appropriate practice question on the current topic with 4 simple options and invite the student to reply.",
    "mistake": "Gently explain WHY the student might have made a mistake or felt confused, clear up the misconception kindly, and show the right way step-by-step.",
    "revision": "Provide a crisp 3-bullet quick revision summary of the key rules on this topic, followed by 1 quick memory check.",
    "challenge": "Present a fun, slightly trickier real-world word problem tailored to their class level and encourage them to solve it!",
}


def ask_gyaanmitra(
    student_id: str,
    student_name: str,
    grade: int,
    language: str,
    question: str,
    history: list[dict[str, str]],
    mode: str = "explain",
    subject_context: str | None = None,
    chapter_context: str | None = None,
    lesson_context: str | None = None,
    lesson_id: str | None = None,
) -> dict[str, Any]:
    active_mode = mode if mode in VALID_MODES else "explain"
    lang = "hi" if language == "hi" else "en"

    with get_db() as conn:
        progress_rows = conn.execute(
            "SELECT topic_key, status, best_accuracy FROM learning_progress WHERE student_id = ?",
            (student_id,),
        ).fetchall()
        recs = conn.execute(
            "SELECT topic_key, accuracy_snapshot FROM recommendations WHERE student_id = ?",
            (student_id,),
        ).fetchall()
        if lesson_id:
            meta = conn.execute(
                """
                SELECT l.title_en, l.topic_key, c.title_en as chapter_title, s.name_en as subject_name
                FROM lessons l
                JOIN chapters c ON c.id = l.chapter_id
                JOIN subjects s ON s.id = l.subject_id
                WHERE l.id = ?
                """,
                (lesson_id,),
            ).fetchone()
            if meta:
                subject_context = subject_context or meta["subject_name"]
                chapter_context = chapter_context or meta["chapter_title"]
                lesson_context = lesson_context or f"{meta['title_en']} ({meta['topic_key']})"

    completed_count = sum(1 for r in progress_rows if r["status"] == "completed")
    avg_acc = round(sum(r["best_accuracy"] for r in progress_rows) / len(progress_rows)) if progress_rows else 0
    weak_topics = sorted(
        {
            *[r["topic_key"] for r in recs if r["accuracy_snapshot"] < 65],
            *[r["topic_key"] for r in progress_rows if 0 < r["best_accuracy"] < 65],
        }
    )

    context_used = {
        "grade": grade,
        "subjectContext": subject_context or "General Studies",
        "chapterContext": chapter_context,
        "lessonContext": lesson_context,
        "weakTopics": weak_topics,
        "averageAccuracy": avg_acc,
    }

    if is_unsafe_educational_prompt(question):
        return {
            "reply": (
                "मैं केवल आपकी पढ़ाई और स्कूल के विषयों में मदद कर सकता हूँ। आइए गणित या विज्ञान से जुड़ा कोई सवाल पूछें!"
                if lang == "hi"
                else "I am here to help you with school subjects like Mathematics, Science, English, Social Science, and Hindi. Ask me any study question!"
            ),
            "provider": "fallback",
            "model": "gyaanquest-rule-fallback",
            "isFallback": True,
            "mode": active_mode,
            "suggestedFollowUps": (
                ["भिन्न (Fractions) कैसे समझें?", "दशमलव क्या होते हैं?"]
                if lang == "hi"
                else ["Explain fractions with roti", "Give me a practice question"]
            ),
            "contextUsed": context_used,
        }

    lang_label = (
        "Hindi (clear everyday Devanagari हिन्दी, keeping math/science symbols readable)"
        if lang == "hi"
        else "English (simple, warm Indian English)"
    )

    system_instruction = f"""You are GyaanMitra, an encouraging AI personal learning companion for Classes 6–10 in India on GyaanQuest.

Student Profile Context:
- Name: {student_name}
- Class: {grade}
- Preferred Language: {lang_label}
- Current Subject: {context_used['subjectContext']}
- Completed Lessons: {completed_count}
- Average Quiz Accuracy: {avg_acc}%
- Weak Topics Needing Focus: {', '.join(weak_topics) if weak_topics else 'None yet'}

Active Conversation Mode: {active_mode.upper()}
Mode Rule: {MODE_INSTRUCTIONS[active_mode]}

Keep responses concise (under 150 words), warm, accurate, and tailored to Class {grade} using relatable Indian life examples."""

    recent = "\n".join(
        f"{'Student' if m['role'] == 'user' else 'GyaanMitra'}: {m['message']}"
        for m in history[-6:]
    )
    prompt = (
        f"Recent conversation:\n{recent}\n\nStudent ({student_name}, Class {grade}): {question}"
        if recent
        else f"Student ({student_name}, Class {grade}): {question}"
    )

    fallback_reply = (
        f"अच्छा सवाल है, {student_name} (कक्षा {grade})! चलिए इसे रोज़मर्रा के उदाहरण—जैसे रोटी या रुपये-पैसे—से छोटे कदमों में समझते हैं। बताइए, किस खास हिस्से पर हिंट चाहिए?"
        if lang == "hi"
        else f"Good thinking, {student_name} (Class {grade})! Let's break this down step by step using an everyday Indian example like sharing rotis or counting rupees and paise. Which step feels tricky so I can guide you?"
    )

    ai_res = generate_ai_text(system_instruction, prompt, fallback_reply)

    follow_ups = (
        ["एक और उदाहरण दो", "अभ्यास के लिए 1 प्रश्न पूछो", "त्वरित दोहराव कराओ"]
        if lang == "hi"
        else ["Give me another example", "Ask me a practice question", "Give me a quick revision"]
    )

    return {
        "reply": ai_res.text,
        "provider": ai_res.provider,
        "model": ai_res.model,
        "isFallback": ai_res.is_fallback,
        "mode": active_mode,
        "suggestedFollowUps": follow_ups,
        "contextUsed": context_used,
    }
