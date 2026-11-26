import json
from typing import Any

from .ai_service import generate_ai_text


def generate_teacher_class_insights(metrics: dict[str, Any]) -> dict[str, Any]:
    weak_list = (
        ", ".join(f"{w['topic']} ({w['avgAccuracy']}% avg)" for w in metrics["weakTopics"])
        if metrics["weakTopics"]
        else "none identified yet"
    )
    struggling_list = (
        ", ".join(f"{s['name']} ({s['avgAccuracy']}%)" for s in metrics["strugglingStudents"])
        if metrics["strugglingStudents"]
        else "none currently below 68%"
    )
    top_weak = metrics["weakTopics"][0]["topic"] if metrics["weakTopics"] else "core foundational topics"

    fallback = (
        f"Class Summary ({', '.join(metrics['classNames']) or 'Assigned Classes'}): "
        f"Across {metrics['totalStudents']} student(s), average quiz accuracy is {metrics['averageAccuracy']}%. "
        f"Topics needing attention: {weak_list}.\n\n"
        f"Suggested Teaching Interventions:\n"
        f"1. Start the next session with a 10-minute visual recap of {top_weak} using everyday examples.\n"
        f"2. Assign a foundational practice quest and check in individually with: {struggling_list}.\n"
        f"3. Pair peer learners for guided quiz revision before moving to advanced problems."
    )

    prompt = (
        "You are an educational analytics assistant for a school teacher in India.\n"
        "Using ONLY the verified classroom data below (do NOT invent any numbers, names, or topics):\n"
        f"{json.dumps(metrics, indent=2)}\n\n"
        "Write a concise 2-sentence classroom summary and 3 specific teaching interventions under 140 words."
    )

    res = generate_ai_text(
        system_instruction="Only cite facts present in the verified metrics JSON.",
        prompt=prompt,
        fallback_text=fallback,
    )
    return {
        "summary": res.text,
        "provider": res.provider,
        "model": res.model,
        "isFallback": res.is_fallback,
    }


def generate_parent_weekly_report(metrics: dict[str, Any]) -> dict[str, Any]:
    is_hi = metrics["language"] == "hi"
    strong_text = ", ".join(metrics["strongTopics"]) or (
        "नई नींव बन रही है" if is_hi else "building steady foundations"
    )
    weak_text = ", ".join(metrics["weakTopics"]) or (
        "सभी विषय संतुलित हैं" if is_hi else "all active topics are on track"
    )

    fallback = (
        f"{metrics['studentName']} (कक्षा {metrics['grade']}) ने अब तक {metrics['completedLessons']} पाठ पूरे किए हैं "
        f"और {metrics['xp']} XP के साथ {metrics['streakDays']} दिन की सीखने की लकीर बनाई है। "
        f"औसत सटीकता {metrics['averageAccuracy']}% रही है। मज़बूत विषय: {strong_text}। "
        f"अगले सप्ताह {weak_text} पर छोटे अभ्यास करने से आत्मविश्वास और बढ़ेगा!"
        if is_hi
        else f"{metrics['studentName']} (Class {metrics['grade']}) has completed {metrics['completedLessons']} lesson(s) "
        f"with {metrics['xp']} XP and a {metrics['streakDays']}-day learning streak, averaging {metrics['averageAccuracy']}% in quizzes. "
        f"Strong areas include {strong_text}. Practicing {weak_text} for 10 minutes next week will build even stronger confidence!"
    )

    lang_label = "simple, warm Hindi (Devanagari)" if is_hi else "simple, warm English"
    prompt = (
        f"You are writing a short weekly learning update for a parent in India in {lang_label}.\n"
        f"Use ONLY these real facts:\n{json.dumps(metrics, indent=2)}\n\n"
        "Write a warm, reassuring 3-4 sentence report under 110 words."
    )

    res = generate_ai_text(
        system_instruction="Never invent numbers or subjects not provided in the verified data.",
        prompt=prompt,
        fallback_text=fallback,
    )
    return {
        "report": res.text,
        "provider": res.provider,
        "model": res.model,
        "isFallback": res.is_fallback,
    }
