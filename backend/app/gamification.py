import json
import uuid
from datetime import date
from typing import Any

from .database import get_db


def calculate_level(xp: int) -> dict[str, Any]:
    if xp <= 500:
        return {
            "name": "Beginner",
            "minXp": 0,
            "maxXp": 500,
            "progressPct": min(100, round((xp / 501) * 100)),
            "nextLevelXp": 501,
        }
    if xp <= 1000:
        return {
            "name": "Explorer",
            "minXp": 501,
            "maxXp": 1000,
            "progressPct": min(100, round(((xp - 501) / 500) * 100)),
            "nextLevelXp": 1001,
        }
    if xp <= 2000:
        return {
            "name": "Scholar",
            "minXp": 1001,
            "maxXp": 2000,
            "progressPct": min(100, round(((xp - 1001) / 1000) * 100)),
            "nextLevelXp": 2001,
        }
    if xp <= 3500:
        return {
            "name": "Master",
            "minXp": 2001,
            "maxXp": 3500,
            "progressPct": min(100, round(((xp - 2001) / 1500) * 100)),
            "nextLevelXp": 3501,
        }
    return {
        "name": "Champion",
        "minXp": 3501,
        "maxXp": None,
        "progressPct": 100,
        "nextLevelXp": None,
    }


def award_xp_and_coins(
    student_id: str,
    xp_amount: int,
    coins_amount: int,
    source_type: str,
    source_id: str,
    description: str,
) -> dict[str, Any]:
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM xp_transactions WHERE student_id = ? AND source_type = ? AND source_id = ?",
            (student_id, source_type, source_id),
        ).fetchone()
        if existing:
            return {"awardedXp": 0, "awardedCoins": 0, "duplicate": True}

        if xp_amount > 0:
            conn.execute(
                "INSERT INTO xp_transactions (id, student_id, amount, source_type, source_id, description) VALUES (?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), student_id, xp_amount, source_type, source_id, description),
            )
        if coins_amount > 0:
            conn.execute(
                "INSERT INTO coins_transactions (id, student_id, amount, source_type, source_id, description) VALUES (?, ?, ?, ?, ?, ?)",
                (str(uuid.uuid4()), student_id, coins_amount, source_type, source_id, description),
            )
        conn.execute(
            "UPDATE student_profiles SET xp = xp + ?, coins = coins + ?, last_active_date = date('now') WHERE user_id = ?",
            (xp_amount, coins_amount, student_id),
        )
    return {"awardedXp": xp_amount, "awardedCoins": coins_amount, "duplicate": False}


def get_or_create_daily_challenge(student_id: str) -> dict[str, Any]:
    today = date.today().isoformat()
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM daily_challenges WHERE student_id = ? AND challenge_date = ?",
            (student_id, today),
        ).fetchone()
        if not row:
            cid = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO daily_challenges (id, student_id, challenge_date, lessons_done, questions_solved, tutor_questions, bonus_claimed) VALUES (?, ?, ?, 0, 0, 0, 0)",
                (cid, student_id, today),
            )
            row = conn.execute("SELECT * FROM daily_challenges WHERE id = ?", (cid,)).fetchone()
        return dict(row)


def increment_daily_challenge(
    student_id: str,
    lessons: int = 0,
    questions: int = 0,
    tutor: int = 0,
) -> dict[str, Any]:
    row = get_or_create_daily_challenge(student_id)
    new_lessons = row["lessons_done"] + lessons
    new_questions = row["questions_solved"] + questions
    new_tutor = row["tutor_questions"] + tutor

    with get_db() as conn:
        conn.execute(
            "UPDATE daily_challenges SET lessons_done = ?, questions_solved = ?, tutor_questions = ? WHERE id = ?",
            (new_lessons, new_questions, new_tutor, row["id"]),
        )

    challenge_completed_now = False
    bonus_xp = 0
    if row["bonus_claimed"] == 0 and new_lessons >= 1 and new_questions >= 5 and new_tutor >= 1:
        res = award_xp_and_coins(
            student_id=student_id,
            xp_amount=100,
            coins_amount=25,
            source_type="daily_challenge",
            source_id=row["challenge_date"],
            description="Completed all 3 Daily Quests",
        )
        if not res["duplicate"]:
            with get_db() as conn:
                conn.execute("UPDATE daily_challenges SET bonus_claimed = 1 WHERE id = ?", (row["id"],))
            challenge_completed_now = True
            bonus_xp = 100

    return {"challengeCompletedNow": challenge_completed_now, "bonusXp": bonus_xp}


def evaluate_and_unlock_badges(student_id: str) -> list[dict[str, Any]]:
    with get_db() as conn:
        profile = conn.execute(
            "SELECT streak_days FROM student_profiles WHERE user_id = ?", (student_id,)
        ).fetchone()
        if not profile:
            return []

        completed_lessons = conn.execute(
            "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND status = 'completed'",
            (student_id,),
        ).fetchone()["c"]
        quizzes_count = conn.execute(
            "SELECT COUNT(*) as c FROM quiz_attempts WHERE student_id = ?", (student_id,)
        ).fetchone()["c"]
        math_completed = conn.execute(
            "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND subject_id = 'sub-math' AND status = 'completed'",
            (student_id,),
        ).fetchone()["c"]
        science_high = conn.execute(
            "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND subject_id = 'sub-science' AND best_accuracy >= 80",
            (student_id,),
        ).fetchone()["c"]
        lang_completed = conn.execute(
            "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND subject_id IN ('sub-english', 'sub-hindi') AND status = 'completed'",
            (student_id,),
        ).fetchone()["c"]

        eligible: list[str] = []
        if completed_lessons >= 1:
            eligible.append("first-quest")
        if quizzes_count >= 1:
            eligible.append("quiz-starter")
        if math_completed >= 2:
            eligible.append("math-explorer")
        if profile["streak_days"] >= 7:
            eligible.append("7-day-warrior")
        if science_high >= 1:
            eligible.append("science-master")
        if lang_completed >= 1:
            eligible.append("reading-champion")
        if profile["streak_days"] >= 30:
            eligible.append("30-day-legend")

        unlocked: list[dict[str, Any]] = []
        for slug in eligible:
            badge = conn.execute(
                "SELECT id, slug, name_en, name_hi, icon_name FROM badges WHERE slug = ?", (slug,)
            ).fetchone()
            if not badge:
                continue
            already = conn.execute(
                "SELECT id FROM student_badges WHERE student_id = ? AND badge_id = ?",
                (student_id, badge["id"]),
            ).fetchone()
            if not already:
                conn.execute(
                    "INSERT INTO student_badges (id, student_id, badge_id) VALUES (?, ?, ?)",
                    (str(uuid.uuid4()), student_id, badge["id"]),
                )
                unlocked.append(dict(badge))
        return unlocked


def update_recommendations_for_topic(
    student_id: str,
    subject_id: str,
    topic_key: str,
    accuracy: float,
    grade: int,
) -> None:
    rounded = round(accuracy)
    if accuracy < 60:
        tier = "foundational"
        reason_en = f"Your recent {topic_key} score was {rounded}%. Let's strengthen the core concept with step-by-step visual examples."
        reason_hi = f"{topic_key} में आपका हालिया स्कोर {rounded}% रहा। आइए आसान उदाहरणों से बुनियादी समझ मजबूत करें।"
    elif accuracy <= 80:
        tier = "practice"
        reason_en = f"Good progress in {topic_key} ({rounded}%). A little extra practice will push you past 80%!"
        reason_hi = f"{topic_key} में अच्छी प्रगति ({rounded}%)! थोड़ा और अभ्यास आपको 80% से ऊपर ले जाएगा।"
    else:
        tier = "advanced"
        reason_en = f"Strong mastery in {topic_key} ({rounded}%)! You are ready for an advanced challenge."
        reason_hi = f"{topic_key} में शानदार प्रदर्शन ({rounded}%)! अब आप कठिन चुनौती के लिए तैयार हैं।"

    with get_db() as conn:
        rec = conn.execute(
            "SELECT id FROM lessons WHERE subject_id = ? AND topic_key = ? AND difficulty = ? ORDER BY grade ASC LIMIT 1",
            (subject_id, topic_key, tier),
        ).fetchone()
        if not rec:
            rec = conn.execute(
                "SELECT id FROM lessons WHERE subject_id = ? AND grade = ? AND difficulty = ? ORDER BY sort_order ASC LIMIT 1",
                (subject_id, grade, tier),
            ).fetchone()
        if not rec:
            rec = conn.execute(
                "SELECT id FROM lessons WHERE subject_id = ? ORDER BY sort_order ASC LIMIT 1",
                (subject_id,),
            ).fetchone()

        conn.execute(
            """
            INSERT INTO recommendations (id, student_id, subject_id, topic_key, recommended_lesson_id, tier, accuracy_snapshot, reason_en, reason_hi, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(student_id, topic_key) DO UPDATE SET
              recommended_lesson_id = excluded.recommended_lesson_id,
              tier = excluded.tier,
              accuracy_snapshot = excluded.accuracy_snapshot,
              reason_en = excluded.reason_en,
              reason_hi = excluded.reason_hi,
              updated_at = datetime('now')
            """,
            (
                str(uuid.uuid4()),
                student_id,
                subject_id,
                topic_key,
                rec["id"] if rec else None,
                tier,
                accuracy,
                reason_en,
                reason_hi,
            ),
        )


def build_personalized_learning_profile(student_id: str) -> dict[str, Any]:
    with get_db() as conn:
        sp = conn.execute("SELECT grade FROM student_profiles WHERE user_id = ?", (student_id,)).fetchone()
        user_row = conn.execute("SELECT full_name FROM users WHERE id = ?", (student_id,)).fetchone()
        first_name = (user_row["full_name"].split(" ")[0]) if user_row else "Student"
        grade = sp["grade"] if sp else 7

        progress_rows = conn.execute(
            """
            SELECT lp.*, s.name_en as subject_en, s.name_hi as subject_hi,
                   l.title_en as lesson_title_en, l.title_hi as lesson_title_hi
            FROM learning_progress lp
            JOIN subjects s ON s.id = lp.subject_id
            JOIN lessons l ON l.id = lp.lesson_id
            WHERE lp.student_id = ?
            ORDER BY lp.best_accuracy ASC
            """,
            (student_id,),
        ).fetchall()

        attempts = conn.execute(
            """
            SELECT qa.accuracy, qa.created_at, l.topic_key
            FROM quiz_attempts qa
            JOIN lessons l ON l.id = qa.lesson_id
            WHERE qa.student_id = ?
            ORDER BY qa.created_at ASC LIMIT 8
            """,
            (student_id,),
        ).fetchall()

        top_rec = conn.execute(
            """
            SELECT r.*, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi,
                   s.name_en as subject_en, s.name_hi as subject_hi
            FROM recommendations r
            JOIN lessons l ON l.id = r.recommended_lesson_id
            JOIN subjects s ON s.id = r.subject_id
            WHERE r.student_id = ?
            ORDER BY r.accuracy_snapshot ASC LIMIT 1
            """,
            (student_id,),
        ).fetchone()

        next_unfinished = None
        if not top_rec:
            next_unfinished = conn.execute(
                """
                SELECT l.id, l.title_en, l.title_hi, l.topic_key, s.name_en as subject_en, s.name_hi as subject_hi
                FROM lessons l
                JOIN subjects s ON s.id = l.subject_id
                LEFT JOIN learning_progress lp ON lp.lesson_id = l.id AND lp.student_id = ?
                WHERE lp.id IS NULL
                ORDER BY CASE WHEN l.grade = ? THEN 0 ELSE 1 END, l.sort_order ASC LIMIT 1
                """,
                (student_id, grade),
            ).fetchone()

    total_attempts = sum(r["attempts_count"] for r in progress_rows) + len(attempts)
    total_time_minutes = max(1, round(sum(r["time_spent_sec"] or 0 for r in progress_rows) / 60))
    graded = [r for r in progress_rows if r["best_accuracy"] > 0]
    overall_accuracy = round(sum(r["best_accuracy"] for r in graded) / len(graded)) if graded else 0

    difficulty_level = (
        "Advanced" if overall_accuracy > 80 else "Intermediate" if overall_accuracy >= 60 else "Foundational"
    )

    by_subject: dict[str, dict[str, Any]] = {}
    for r in graded:
        entry = by_subject.setdefault(
            r["subject_id"],
            {
                "subjectId": r["subject_id"],
                "nameEn": r["subject_en"],
                "nameHi": r["subject_hi"],
                "sum": 0.0,
                "count": 0,
            },
        )
        entry["sum"] += r["best_accuracy"]
        entry["count"] += 1

    subject_summaries = [
        {
            "subjectId": s["subjectId"],
            "nameEn": s["nameEn"],
            "nameHi": s["nameHi"],
            "avgAccuracy": round(s["sum"] / s["count"]),
        }
        for s in by_subject.values()
    ]

    strong_subjects = [s for s in subject_summaries if s["avgAccuracy"] >= 75]
    weak_subjects = [s for s in subject_summaries if s["avgAccuracy"] < 70]
    learning_gaps = [
        {
            "topicKey": r["topic_key"],
            "subjectId": r["subject_id"],
            "subjectNameEn": r["subject_en"],
            "subjectNameHi": r["subject_hi"],
            "accuracy": round(r["best_accuracy"]),
            "attempts": r["attempts_count"],
            "summaryEn": f"{first_name} needs extra practice with {r['topic_key']} ({round(r['best_accuracy'])}% accuracy). Start with visual examples before advanced exercises.",
            "summaryHi": f"{first_name} को {r['topic_key']} ({round(r['best_accuracy'])}% सटीकता) में अतिरिक्त अभ्यास की आवश्यकता है।",
        }
        for r in graded
        if r["best_accuracy"] < 70
    ]

    recommended_next = None
    if top_rec:
        recommended_next = {
            "lessonId": top_rec["recommended_lesson_id"],
            "titleEn": top_rec["lesson_title_en"],
            "titleHi": top_rec["lesson_title_hi"],
            "subjectEn": top_rec["subject_en"],
            "subjectHi": top_rec["subject_hi"],
            "topicKey": top_rec["topic_key"],
            "reasonEn": top_rec["reason_en"],
            "reasonHi": top_rec["reason_hi"],
        }
    elif next_unfinished:
        recommended_next = {
            "lessonId": next_unfinished["id"],
            "titleEn": next_unfinished["title_en"],
            "titleHi": next_unfinished["title_hi"],
            "subjectEn": next_unfinished["subject_en"],
            "subjectHi": next_unfinished["subject_hi"],
            "topicKey": next_unfinished["topic_key"],
            "reasonEn": f"Recommended next quest for Class {grade} to expand your skills.",
            "reasonHi": f"कक्षा {grade} के लिए आपका अगला सुझाया गया पाठ।",
        }

    recommended_revision = None
    if graded:
        weakest = graded[0]
        recommended_revision = {
            "topicKey": weakest["topic_key"],
            "lessonId": weakest["lesson_id"],
            "titleEn": weakest["lesson_title_en"],
            "titleHi": weakest["lesson_title_hi"],
            "reasonEn": f"Review {weakest['topic_key']} ({round(weakest['best_accuracy'])}%) to strengthen your core foundation.",
            "reasonHi": f"अपनी बुनियादी समझ मजबूत करने के लिए {weakest['topic_key']} ({round(weakest['best_accuracy'])}%) दोहराएँ।",
        }

    progress_trends = (
        [
            {
                "label": a["topic_key"],
                "accuracy": round(a["accuracy"]),
                "date": str(a["created_at"])[:10],
            }
            for a in attempts
        ]
        if attempts
        else [
            {
                "label": r["topic_key"],
                "accuracy": round(r["best_accuracy"]),
                "date": f"Step {i + 1}",
            }
            for i, r in enumerate(graded[:4])
        ]
    )

    return {
        "overallAccuracy": overall_accuracy,
        "totalAttempts": total_attempts,
        "totalTimeMinutes": total_time_minutes,
        "difficultyLevel": difficulty_level,
        "strongSubjects": strong_subjects,
        "weakSubjects": weak_subjects,
        "learningGaps": learning_gaps,
        "recommendedNextLesson": recommended_next,
        "recommendedRevision": recommended_revision,
        "progressTrends": progress_trends,
    }


def get_or_create_smart_challenges(student_id: str) -> dict[str, Any]:
    today = date.today().isoformat()
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id, challenges_json FROM smart_challenges WHERE student_id = ? AND challenge_date = ?",
            (student_id, today),
        ).fetchone()
        bonus_already = bool(
            conn.execute(
                "SELECT id FROM xp_transactions WHERE student_id = ? AND source_type = ? AND source_id = ?",
                (student_id, "smart_daily_challenge", today),
            ).fetchone()
        )

    if existing:
        challenges = json.loads(existing["challenges_json"])
        return {
            "date": today,
            "challenges": challenges,
            "allCompleted": all(c.get("completed") for c in challenges),
            "bonusClaimed": bonus_already,
        }

    profile = build_personalized_learning_profile(student_id)
    focus_topic = profile["learningGaps"][0]["topicKey"] if profile["learningGaps"] else "Fractions"
    focus_sub = profile["learningGaps"][0]["subjectId"] if profile["learningGaps"] else "sub-math"
    next_lesson_id = (
        profile["recommendedNextLesson"]["lessonId"]
        if profile["recommendedNextLesson"]
        else "les-sci-photo-1"
    )
    next_lesson_topic = (
        profile["recommendedNextLesson"]["topicKey"]
        if profile["recommendedNextLesson"]
        else "Plant Nutrition"
    )

    challenges = [
        {
            "id": "sc-weak-practice",
            "type": "weak_topic_quiz",
            "titleEn": f"Practice 1 AI or lesson quiz on {focus_topic}",
            "titleHi": f"{focus_topic} पर 1 अभ्यास क्विज़ पूरा करें",
            "target": 1,
            "current": 0,
            "completed": False,
            "rewardXp": 40,
            "targetTopic": focus_topic,
            "targetSubjectId": focus_sub,
        },
        {
            "id": "sc-tutor-ask",
            "type": "tutor_question",
            "titleEn": f"Ask GyaanMitra 1 question about {focus_topic}",
            "titleHi": f"ज्ञानमित्र से {focus_topic} पर 1 सवाल पूछें",
            "target": 1,
            "current": 0,
            "completed": False,
            "rewardXp": 30,
            "targetTopic": focus_topic,
        },
        {
            "id": "sc-next-lesson",
            "type": "subject_lesson",
            "titleEn": f"Complete recommended lesson ({next_lesson_topic})",
            "titleHi": f"सुझाया गया पाठ ({next_lesson_topic}) पूरा करें",
            "target": 1,
            "current": 0,
            "completed": False,
            "rewardXp": 30,
            "targetLessonId": next_lesson_id,
            "targetTopic": next_lesson_topic,
        },
    ]

    with get_db() as conn:
        conn.execute(
            "INSERT INTO smart_challenges (id, student_id, challenge_date, challenges_json) VALUES (?, ?, ?, ?)",
            (str(uuid.uuid4()), student_id, today, json.dumps(challenges)),
        )

    return {
        "date": today,
        "challenges": challenges,
        "allCompleted": False,
        "bonusClaimed": bonus_already,
    }


def update_smart_challenge_progress(
    student_id: str,
    lesson_id: str | None = None,
    topic_key: str | None = None,
    subject_id: str | None = None,
    tutor_asked: bool = False,
    adaptive_quiz_completed: bool = False,
) -> dict[str, Any]:
    state = get_or_create_smart_challenges(student_id)
    changed = False
    updated = []
    for ch in state["challenges"]:
        if ch.get("completed"):
            updated.append(ch)
            continue
        matched = False
        if ch["type"] == "tutor_question" and tutor_asked:
            matched = True
        elif ch["type"] == "weak_topic_quiz" and (
            adaptive_quiz_completed
            or (topic_key and ch.get("targetTopic", "").lower() == topic_key.lower())
        ):
            matched = True
        elif ch["type"] == "subject_lesson" and (
            lesson_id == ch.get("targetLessonId")
            or (topic_key and ch.get("targetTopic", "").lower() == topic_key.lower())
        ):
            matched = True

        if matched:
            changed = True
            next_count = min(ch["target"], ch["current"] + 1)
            ch = {**ch, "current": next_count, "completed": next_count >= ch["target"]}
        updated.append(ch)

    if changed:
        with get_db() as conn:
            conn.execute(
                "UPDATE smart_challenges SET challenges_json = ?, updated_at = datetime('now') WHERE student_id = ? AND challenge_date = ?",
                (json.dumps(updated), student_id, state["date"]),
            )

    all_completed = all(c.get("completed") for c in updated)
    bonus_claimed = state["bonusClaimed"]
    bonus_now = 0
    if all_completed and not bonus_claimed:
        res = award_xp_and_coins(
            student_id=student_id,
            xp_amount=100,
            coins_amount=25,
            source_type="smart_daily_challenge",
            source_id=state["date"],
            description="Completed all Smart Daily Challenges",
        )
        if not res["duplicate"]:
            bonus_now = 100
            bonus_claimed = True

    return {
        "date": state["date"],
        "challenges": updated,
        "allCompleted": all_completed,
        "bonusClaimed": bonus_claimed,
        "smartBonusAwardedNow": bonus_now,
    }
