import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

DEFAULT_DB_PATH = Path(__file__).resolve().parents[2] / "gyaanquest.db"


def get_db_path() -> str:
    env_path = os.getenv("DB_PATH")
    return str(Path(env_path).resolve()) if env_path else str(DEFAULT_DB_PATH)


def create_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    conn = create_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_schema() -> None:
    with get_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS schools (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              district TEXT NOT NULL,
              state TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS classes (
              id TEXT PRIMARY KEY,
              school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
              grade INTEGER NOT NULL CHECK (grade BETWEEN 6 AND 10),
              section TEXT NOT NULL DEFAULT 'A',
              name TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
              id TEXT PRIMARY KEY,
              email TEXT NOT NULL UNIQUE,
              password_hash TEXT NOT NULL,
              full_name TEXT NOT NULL,
              role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'parent', 'admin')),
              school_id TEXT REFERENCES schools(id),
              preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi')),
              is_demo INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS student_profiles (
              user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
              class_id TEXT NOT NULL REFERENCES classes(id),
              grade INTEGER NOT NULL CHECK (grade BETWEEN 6 AND 10),
              xp INTEGER NOT NULL DEFAULT 0,
              coins INTEGER NOT NULL DEFAULT 0,
              streak_days INTEGER NOT NULL DEFAULT 1,
              last_active_date TEXT NOT NULL DEFAULT (date('now')),
              interests_json TEXT NOT NULL DEFAULT '[]',
              onboarding_completed INTEGER NOT NULL DEFAULT 0,
              assessment_score INTEGER NOT NULL DEFAULT 0,
              avatar_seed TEXT NOT NULL DEFAULT 'ravi'
            );

            CREATE TABLE IF NOT EXISTS teacher_profiles (
              user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
              assigned_class_ids_json TEXT NOT NULL DEFAULT '[]',
              subject_specialty TEXT NOT NULL DEFAULT 'Mathematics'
            );

            CREATE TABLE IF NOT EXISTS parent_profiles (
              user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
              linked_student_ids_json TEXT NOT NULL DEFAULT '[]',
              phone TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS subjects (
              id TEXT PRIMARY KEY,
              slug TEXT NOT NULL UNIQUE,
              name_en TEXT NOT NULL,
              name_hi TEXT NOT NULL,
              description_en TEXT NOT NULL,
              description_hi TEXT NOT NULL,
              color_hex TEXT NOT NULL,
              image_url TEXT NOT NULL,
              sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS chapters (
              id TEXT PRIMARY KEY,
              subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              grade INTEGER NOT NULL CHECK (grade BETWEEN 6 AND 10),
              title_en TEXT NOT NULL,
              title_hi TEXT NOT NULL,
              description_en TEXT NOT NULL,
              description_hi TEXT NOT NULL,
              sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS lessons (
              id TEXT PRIMARY KEY,
              chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
              subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              grade INTEGER NOT NULL CHECK (grade BETWEEN 6 AND 10),
              title_en TEXT NOT NULL,
              title_hi TEXT NOT NULL,
              topic_key TEXT NOT NULL,
              difficulty TEXT NOT NULL CHECK (difficulty IN ('foundational', 'practice', 'advanced')),
              duration_min INTEGER NOT NULL DEFAULT 10,
              xp_reward INTEGER NOT NULL DEFAULT 20,
              sort_order INTEGER NOT NULL DEFAULT 0,
              content_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS questions (
              id TEXT PRIMARY KEY,
              lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
              q_type TEXT NOT NULL CHECK (q_type IN ('mcq', 'true_false', 'fill_blank', 'match')),
              prompt_en TEXT NOT NULL,
              prompt_hi TEXT NOT NULL,
              options_json TEXT NOT NULL,
              correct_answer_json TEXT NOT NULL,
              explanation_en TEXT NOT NULL,
              explanation_hi TEXT NOT NULL,
              sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS learning_progress (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
              subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              topic_key TEXT NOT NULL,
              status TEXT NOT NULL CHECK (status IN ('not_started', 'in_progress', 'completed')),
              best_accuracy REAL NOT NULL DEFAULT 0,
              attempts_count INTEGER NOT NULL DEFAULT 0,
              time_spent_sec INTEGER NOT NULL DEFAULT 0,
              completed_at TEXT,
              updated_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, lesson_id)
            );

            CREATE TABLE IF NOT EXISTS quiz_attempts (
              id TEXT PRIMARY KEY,
              client_attempt_id TEXT,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
              score INTEGER NOT NULL,
              total_questions INTEGER NOT NULL,
              accuracy REAL NOT NULL,
              time_taken_sec INTEGER NOT NULL DEFAULT 0,
              xp_awarded INTEGER NOT NULL DEFAULT 0,
              coins_awarded INTEGER NOT NULL DEFAULT 0,
              answers_json TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, client_attempt_id)
            );

            CREATE TABLE IF NOT EXISTS xp_transactions (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              amount INTEGER NOT NULL,
              source_type TEXT NOT NULL,
              source_id TEXT NOT NULL,
              description TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, source_type, source_id)
            );

            CREATE TABLE IF NOT EXISTS coins_transactions (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              amount INTEGER NOT NULL,
              source_type TEXT NOT NULL,
              source_id TEXT NOT NULL,
              description TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, source_type, source_id)
            );

            CREATE TABLE IF NOT EXISTS badges (
              id TEXT PRIMARY KEY,
              slug TEXT NOT NULL UNIQUE,
              name_en TEXT NOT NULL,
              name_hi TEXT NOT NULL,
              description_en TEXT NOT NULL,
              description_hi TEXT NOT NULL,
              icon_name TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS student_badges (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              badge_id TEXT NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
              earned_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, badge_id)
            );

            CREATE TABLE IF NOT EXISTS daily_challenges (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              challenge_date TEXT NOT NULL,
              lessons_done INTEGER NOT NULL DEFAULT 0,
              questions_solved INTEGER NOT NULL DEFAULT 0,
              tutor_questions INTEGER NOT NULL DEFAULT 0,
              bonus_claimed INTEGER NOT NULL DEFAULT 0,
              UNIQUE(student_id, challenge_date)
            );

            CREATE TABLE IF NOT EXISTS assignments (
              id TEXT PRIMARY KEY,
              teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
              lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
              title TEXT NOT NULL,
              due_date TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS recommendations (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
              topic_key TEXT NOT NULL,
              recommended_lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
              tier TEXT NOT NULL CHECK (tier IN ('foundational', 'practice', 'advanced')),
              accuracy_snapshot REAL NOT NULL,
              reason_en TEXT NOT NULL,
              reason_hi TEXT NOT NULL,
              updated_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, topic_key)
            );

            CREATE TABLE IF NOT EXISTS tutor_conversations (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
              message TEXT NOT NULL,
              language TEXT NOT NULL DEFAULT 'en',
              subject_context TEXT DEFAULT '',
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
              id TEXT PRIMARY KEY,
              actor_id TEXT NOT NULL,
              action TEXT NOT NULL,
              target_type TEXT NOT NULL,
              target_id TEXT NOT NULL,
              details TEXT NOT NULL DEFAULT '',
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS generated_quizzes (
              id TEXT PRIMARY KEY,
              creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              subject_id TEXT,
              topic_key TEXT NOT NULL,
              grade INTEGER NOT NULL CHECK (grade BETWEEN 6 AND 10),
              difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
              language TEXT NOT NULL DEFAULT 'en',
              questions_json TEXT NOT NULL,
              provider TEXT NOT NULL DEFAULT 'fallback',
              validated INTEGER NOT NULL DEFAULT 1,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS generated_quiz_attempts (
              id TEXT PRIMARY KEY,
              quiz_id TEXT NOT NULL REFERENCES generated_quizzes(id) ON DELETE CASCADE,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              score INTEGER NOT NULL,
              total_questions INTEGER NOT NULL,
              accuracy REAL NOT NULL,
              xp_awarded INTEGER NOT NULL DEFAULT 0,
              answers_json TEXT NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(quiz_id, student_id)
            );

            CREATE TABLE IF NOT EXISTS smart_challenges (
              id TEXT PRIMARY KEY,
              student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              challenge_date TEXT NOT NULL,
              challenges_json TEXT NOT NULL,
              updated_at TEXT NOT NULL DEFAULT (datetime('now')),
              UNIQUE(student_id, challenge_date)
            );

            CREATE TABLE IF NOT EXISTS email_otps (
              id TEXT PRIMARY KEY,
              email TEXT NOT NULL,
              purpose TEXT NOT NULL DEFAULT 'login',
              code_hash TEXT NOT NULL,
              attempts INTEGER NOT NULL DEFAULT 0,
              expires_at TEXT NOT NULL,
              consumed INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        cols = [row[1] for row in conn.execute("PRAGMA table_info(email_otps)").fetchall()]
        if "purpose" not in cols:
            conn.execute("ALTER TABLE email_otps ADD COLUMN purpose TEXT NOT NULL DEFAULT 'login'")
