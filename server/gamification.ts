import crypto from 'crypto';
import { db } from './db';

export interface LevelInfo {
  name: 'Beginner' | 'Explorer' | 'Scholar' | 'Master' | 'Champion';
  minXp: number;
  maxXp: number | null;
  progressPct: number;
  nextLevelXp: number | null;
}

export function calculateLevel(xp: number): LevelInfo {
  if (xp <= 500) {
    return {
      name: 'Beginner',
      minXp: 0,
      maxXp: 500,
      progressPct: Math.min(100, Math.round((xp / 501) * 100)),
      nextLevelXp: 501,
    };
  }
  if (xp <= 1000) {
    return {
      name: 'Explorer',
      minXp: 501,
      maxXp: 1000,
      progressPct: Math.min(100, Math.round(((xp - 501) / 500) * 100)),
      nextLevelXp: 1001,
    };
  }
  if (xp <= 2000) {
    return {
      name: 'Scholar',
      minXp: 1001,
      maxXp: 2000,
      progressPct: Math.min(100, Math.round(((xp - 1001) / 1000) * 100)),
      nextLevelXp: 2001,
    };
  }
  if (xp <= 3500) {
    return {
      name: 'Master',
      minXp: 2001,
      maxXp: 3500,
      progressPct: Math.min(100, Math.round(((xp - 2001) / 1500) * 100)),
      nextLevelXp: 3501,
    };
  }
  return {
    name: 'Champion',
    minXp: 3501,
    maxXp: null,
    progressPct: 100,
    nextLevelXp: null,
  };
}

export function awardXPAndCoins(params: {
  studentId: string;
  xpAmount: number;
  coinsAmount: number;
  sourceType: string;
  sourceId: string;
  description: string;
}): { awardedXp: number; awardedCoins: number; duplicate: boolean } {
  const { studentId, xpAmount, coinsAmount, sourceType, sourceId, description } = params;

  const existing = db
    .prepare('SELECT id FROM xp_transactions WHERE student_id = ? AND source_type = ? AND source_id = ?')
    .get(studentId, sourceType, sourceId);

  if (existing) {
    return { awardedXp: 0, awardedCoins: 0, duplicate: true };
  }

  const runTx = db.transaction(() => {
    if (xpAmount > 0) {
      db.prepare(
        'INSERT INTO xp_transactions (id, student_id, amount, source_type, source_id, description) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), studentId, xpAmount, sourceType, sourceId, description);
    }
    if (coinsAmount > 0) {
      db.prepare(
        'INSERT INTO coins_transactions (id, student_id, amount, source_type, source_id, description) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), studentId, coinsAmount, sourceType, sourceId, description);
    }
    db.prepare(
      'UPDATE student_profiles SET xp = xp + ?, coins = coins + ?, last_active_date = date(\'now\') WHERE user_id = ?'
    ).run(xpAmount, coinsAmount, studentId);
  });

  runTx();
  return { awardedXp: xpAmount, awardedCoins: coinsAmount, duplicate: false };
}

export function getOrCreateDailyChallenge(studentId: string) {
  const today = new Date().toISOString().slice(0, 10);
  let row = db
    .prepare('SELECT * FROM daily_challenges WHERE student_id = ? AND challenge_date = ?')
    .get(studentId, today) as
    | {
        id: string;
        student_id: string;
        challenge_date: string;
        lessons_done: number;
        questions_solved: number;
        tutor_questions: number;
        bonus_claimed: number;
      }
    | undefined;

  if (!row) {
    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO daily_challenges (id, student_id, challenge_date, lessons_done, questions_solved, tutor_questions, bonus_claimed) VALUES (?, ?, ?, 0, 0, 0, 0)'
    ).run(id, studentId, today);
    row = db.prepare('SELECT * FROM daily_challenges WHERE id = ?').get(id) as typeof row;
  }
  return row!;
}

export function incrementDailyChallenge(
  studentId: string,
  delta: { lessons?: number; questions?: number; tutor?: number }
): { challengeCompletedNow: boolean; bonusXp: number } {
  const row = getOrCreateDailyChallenge(studentId);
  const newLessons = row.lessons_done + (delta.lessons ?? 0);
  const newQuestions = row.questions_solved + (delta.questions ?? 0);
  const newTutor = row.tutor_questions + (delta.tutor ?? 0);

  db.prepare(
    'UPDATE daily_challenges SET lessons_done = ?, questions_solved = ?, tutor_questions = ? WHERE id = ?'
  ).run(newLessons, newQuestions, newTutor, row.id);

  let challengeCompletedNow = false;
  let bonusXp = 0;

  if (
    row.bonus_claimed === 0 &&
    newLessons >= 1 &&
    newQuestions >= 5 &&
    newTutor >= 1
  ) {
    const res = awardXPAndCoins({
      studentId,
      xpAmount: 100,
      coinsAmount: 25,
      sourceType: 'daily_challenge',
      sourceId: row.challenge_date,
      description: 'Completed all 3 Daily Quests',
    });
    if (!res.duplicate) {
      db.prepare('UPDATE daily_challenges SET bonus_claimed = 1 WHERE id = ?').run(row.id);
      challengeCompletedNow = true;
      bonusXp = 100;
    }
  }

  return { challengeCompletedNow, bonusXp };
}

export function evaluateAndUnlockBadges(studentId: string): Array<{
  id: string;
  slug: string;
  name_en: string;
  name_hi: string;
  icon_name: string;
}> {
  const profile = db
    .prepare('SELECT streak_days FROM student_profiles WHERE user_id = ?')
    .get(studentId) as { streak_days: number } | undefined;
  if (!profile) return [];

  const completedLessons = (
    db
      .prepare("SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND status = 'completed'")
      .get(studentId) as { c: number }
  ).c;

  const quizzesCount = (
    db.prepare('SELECT COUNT(*) as c FROM quiz_attempts WHERE student_id = ?').get(studentId) as { c: number }
  ).c;

  const mathCompleted = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND subject_id = 'sub-math' AND status = 'completed'"
      )
      .get(studentId) as { c: number }
  ).c;

  const scienceHigh = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND subject_id = 'sub-science' AND best_accuracy >= 80"
      )
      .get(studentId) as { c: number }
  ).c;

  const langCompleted = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND subject_id IN ('sub-english', 'sub-hindi') AND status = 'completed'"
      )
      .get(studentId) as { c: number }
  ).c;

  const eligibleSlugs: string[] = [];
  if (completedLessons >= 1) eligibleSlugs.push('first-quest');
  if (quizzesCount >= 1) eligibleSlugs.push('quiz-starter');
  if (mathCompleted >= 2) eligibleSlugs.push('math-explorer');
  if (profile.streak_days >= 7) eligibleSlugs.push('7-day-warrior');
  if (scienceHigh >= 1) eligibleSlugs.push('science-master');
  if (langCompleted >= 1) eligibleSlugs.push('reading-champion');
  if (profile.streak_days >= 30) eligibleSlugs.push('30-day-legend');

  const newlyUnlocked: Array<{
    id: string;
    slug: string;
    name_en: string;
    name_hi: string;
    icon_name: string;
  }> = [];

  for (const slug of eligibleSlugs) {
    const badge = db
      .prepare('SELECT id, slug, name_en, name_hi, icon_name FROM badges WHERE slug = ?')
      .get(slug) as
      | { id: string; slug: string; name_en: string; name_hi: string; icon_name: string }
      | undefined;
    if (!badge) continue;

    const already = db
      .prepare('SELECT id FROM student_badges WHERE student_id = ? AND badge_id = ?')
      .get(studentId, badge.id);
    if (!already) {
      db.prepare('INSERT INTO student_badges (id, student_id, badge_id) VALUES (?, ?, ?)').run(
        crypto.randomUUID(),
        studentId,
        badge.id
      );
      newlyUnlocked.push(badge);
    }
  }

  return newlyUnlocked;
}

/**
 * Rule-based Personalized Learning Engine:
 * - accuracy < 60%  -> foundational
 * - 60% <= acc <= 80% -> practice
 * - accuracy > 80% -> advanced
 */
export function updateRecommendationsForTopic(params: {
  studentId: string;
  subjectId: string;
  topicKey: string;
  accuracy: number;
  grade: number;
}): void {
  const { studentId, subjectId, topicKey, accuracy, grade } = params;

  let tier: 'foundational' | 'practice' | 'advanced';
  let reasonEn: string;
  let reasonHi: string;

  if (accuracy < 60) {
    tier = 'foundational';
    reasonEn = `Your recent ${topicKey} score was ${Math.round(accuracy)}%. Let's strengthen the core concept with step-by-step visual examples.`;
    reasonHi = `${topicKey} में आपका हालिया स्कोर ${Math.round(accuracy)}% रहा। आइए आसान उदाहरणों से बुनियादी समझ मजबूत करें।`;
  } else if (accuracy <= 80) {
    tier = 'practice';
    reasonEn = `Good progress in ${topicKey} (${Math.round(accuracy)}%). A little extra practice will push you past 80%!`;
    reasonHi = `${topicKey} में अच्छी प्रगति (${Math.round(accuracy)}%)! थोड़ा और अभ्यास आपको 80% से ऊपर ले जाएगा।`;
  } else {
    tier = 'advanced';
    reasonEn = `Strong mastery in ${topicKey} (${Math.round(accuracy)}%)! You are ready for an advanced challenge.`;
    reasonHi = `${topicKey} में शानदार प्रदर्शन (${Math.round(accuracy)}%)! अब आप कठिन चुनौती के लिए तैयार हैं।`;
  }

  // Find matching lesson in the same subject & grade (or fallback to same subject)
  let recLesson = db
    .prepare(
      'SELECT id FROM lessons WHERE subject_id = ? AND topic_key = ? AND difficulty = ? ORDER BY grade ASC LIMIT 1'
    )
    .get(subjectId, topicKey, tier) as { id: string } | undefined;

  if (!recLesson) {
    recLesson = db
      .prepare(
        'SELECT id FROM lessons WHERE subject_id = ? AND grade = ? AND difficulty = ? ORDER BY sort_order ASC LIMIT 1'
      )
      .get(subjectId, grade, tier) as { id: string } | undefined;
  }

  if (!recLesson) {
    recLesson = db
      .prepare('SELECT id FROM lessons WHERE subject_id = ? ORDER BY sort_order ASC LIMIT 1')
      .get(subjectId) as { id: string } | undefined;
  }

  db.prepare(`
    INSERT INTO recommendations (id, student_id, subject_id, topic_key, recommended_lesson_id, tier, accuracy_snapshot, reason_en, reason_hi, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(student_id, topic_key) DO UPDATE SET
      recommended_lesson_id = excluded.recommended_lesson_id,
      tier = excluded.tier,
      accuracy_snapshot = excluded.accuracy_snapshot,
      reason_en = excluded.reason_en,
      reason_hi = excluded.reason_hi,
      updated_at = datetime('now')
  `).run(
    crypto.randomUUID(),
    studentId,
    subjectId,
    topicKey,
    recLesson?.id ?? null,
    tier,
    accuracy,
    reasonEn,
    reasonHi
  );
}

export interface PersonalizedLearningProfile {
  overallAccuracy: number;
  totalAttempts: number;
  totalTimeMinutes: number;
  difficultyLevel: 'Foundational' | 'Intermediate' | 'Advanced';
  strongSubjects: Array<{ subjectId: string; nameEn: string; nameHi: string; avgAccuracy: number }>;
  weakSubjects: Array<{ subjectId: string; nameEn: string; nameHi: string; avgAccuracy: number }>;
  learningGaps: Array<{
    topicKey: string;
    subjectId: string;
    subjectNameEn: string;
    subjectNameHi: string;
    accuracy: number;
    attempts: number;
    summaryEn: string;
    summaryHi: string;
  }>;
  recommendedNextLesson: {
    lessonId: string;
    titleEn: string;
    titleHi: string;
    subjectEn: string;
    subjectHi: string;
    topicKey: string;
    reasonEn: string;
    reasonHi: string;
  } | null;
  recommendedRevision: {
    topicKey: string;
    lessonId: string;
    titleEn: string;
    titleHi: string;
    reasonEn: string;
    reasonHi: string;
  } | null;
  progressTrends: Array<{ label: string; accuracy: number; date: string }>;
}

export function buildPersonalizedLearningProfile(studentId: string): PersonalizedLearningProfile {
  const sp = db.prepare('SELECT grade FROM student_profiles WHERE user_id = ?').get(studentId) as
    | { grade: number }
    | undefined;
  const studentNameRow = db.prepare('SELECT full_name FROM users WHERE id = ?').get(studentId) as
    | { full_name: string }
    | undefined;
  const firstName = studentNameRow?.full_name.split(' ')[0] || 'Student';

  const progressRows = db
    .prepare(
      `SELECT lp.*, s.name_en as subject_en, s.name_hi as subject_hi, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi
       FROM learning_progress lp
       JOIN subjects s ON s.id = lp.subject_id
       JOIN lessons l ON l.id = lp.lesson_id
       WHERE lp.student_id = ?
       ORDER BY lp.best_accuracy ASC`
    )
    .all(studentId) as Array<{
    lesson_id: string;
    subject_id: string;
    topic_key: string;
    status: string;
    best_accuracy: number;
    attempts_count: number;
    time_spent_sec: number;
    subject_en: string;
    subject_hi: string;
    lesson_title_en: string;
    lesson_title_hi: string;
  }>;

  const attempts = db
    .prepare(
      `SELECT qa.accuracy, qa.created_at, l.topic_key
       FROM quiz_attempts qa
       JOIN lessons l ON l.id = qa.lesson_id
       WHERE qa.student_id = ?
       ORDER BY qa.created_at ASC LIMIT 8`
    )
    .all(studentId) as Array<{ accuracy: number; created_at: string; topic_key: string }>;

  const totalAttempts = progressRows.reduce((acc, r) => acc + r.attempts_count, 0) + attempts.length;
  const totalTimeMinutes = Math.max(
    1,
    Math.round(progressRows.reduce((acc, r) => acc + (r.time_spent_sec || 0), 0) / 60)
  );

  const gradedRows = progressRows.filter((r) => r.best_accuracy > 0);
  const overallAccuracy =
    gradedRows.length > 0
      ? Math.round(gradedRows.reduce((acc, r) => acc + r.best_accuracy, 0) / gradedRows.length)
      : 0;

  const difficultyLevel: 'Foundational' | 'Intermediate' | 'Advanced' =
    overallAccuracy > 80 ? 'Advanced' : overallAccuracy >= 60 ? 'Intermediate' : 'Foundational';

  const bySubject = new Map<
    string,
    { subjectId: string; nameEn: string; nameHi: string; sum: number; count: number }
  >();
  for (const r of gradedRows) {
    const cur = bySubject.get(r.subject_id) ?? {
      subjectId: r.subject_id,
      nameEn: r.subject_en,
      nameHi: r.subject_hi,
      sum: 0,
      count: 0,
    };
    cur.sum += r.best_accuracy;
    cur.count += 1;
    bySubject.set(r.subject_id, cur);
  }

  const subjectSummaries = Array.from(bySubject.values()).map((s) => ({
    subjectId: s.subjectId,
    nameEn: s.nameEn,
    nameHi: s.nameHi,
    avgAccuracy: Math.round(s.sum / s.count),
  }));

  const strongSubjects = subjectSummaries.filter((s) => s.avgAccuracy >= 75);
  const weakSubjects = subjectSummaries.filter((s) => s.avgAccuracy < 70);

  const learningGaps = gradedRows
    .filter((r) => r.best_accuracy < 70)
    .map((r) => ({
      topicKey: r.topic_key,
      subjectId: r.subject_id,
      subjectNameEn: r.subject_en,
      subjectNameHi: r.subject_hi,
      accuracy: Math.round(r.best_accuracy),
      attempts: r.attempts_count,
      summaryEn: `${firstName} needs extra practice with ${r.topic_key} (${Math.round(r.best_accuracy)}% accuracy). Start with visual examples before advanced exercises.`,
      summaryHi: `${firstName} को ${r.topic_key} (${Math.round(r.best_accuracy)}% सटीकता) में अतिरिक्त अभ्यास की आवश्यकता है। कठिन प्रश्नों से पहले सरल उदाहरण दोहराएँ।`,
    }));

  const topRec = db
    .prepare(
      `SELECT r.*, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi, s.name_en as subject_en, s.name_hi as subject_hi
       FROM recommendations r
       JOIN lessons l ON l.id = r.recommended_lesson_id
       JOIN subjects s ON s.id = r.subject_id
       WHERE r.student_id = ?
       ORDER BY r.accuracy_snapshot ASC LIMIT 1`
    )
    .get(studentId) as
    | {
        recommended_lesson_id: string;
        topic_key: string;
        reason_en: string;
        reason_hi: string;
        lesson_title_en: string;
        lesson_title_hi: string;
        subject_en: string;
        subject_hi: string;
      }
    | undefined;

  let recommendedNextLesson = topRec
    ? {
        lessonId: topRec.recommended_lesson_id,
        titleEn: topRec.lesson_title_en,
        titleHi: topRec.lesson_title_hi,
        subjectEn: topRec.subject_en,
        subjectHi: topRec.subject_hi,
        topicKey: topRec.topic_key,
        reasonEn: topRec.reason_en,
        reasonHi: topRec.reason_hi,
      }
    : null;

  if (!recommendedNextLesson) {
    const nextUnfinished = db
      .prepare(
        `SELECT l.id, l.title_en, l.title_hi, l.topic_key, s.name_en as subject_en, s.name_hi as subject_hi
         FROM lessons l
         JOIN subjects s ON s.id = l.subject_id
         LEFT JOIN learning_progress lp ON lp.lesson_id = l.id AND lp.student_id = ?
         WHERE lp.id IS NULL
         ORDER BY CASE WHEN l.grade = ? THEN 0 ELSE 1 END, l.sort_order ASC LIMIT 1`
      )
      .get(studentId, sp?.grade ?? 7) as
      | {
          id: string;
          title_en: string;
          title_hi: string;
          topic_key: string;
          subject_en: string;
          subject_hi: string;
        }
      | undefined;

    if (nextUnfinished) {
      recommendedNextLesson = {
        lessonId: nextUnfinished.id,
        titleEn: nextUnfinished.title_en,
        titleHi: nextUnfinished.title_hi,
        subjectEn: nextUnfinished.subject_en,
        subjectHi: nextUnfinished.subject_hi,
        topicKey: nextUnfinished.topic_key,
        reasonEn: `Recommended next quest for Class ${sp?.grade ?? 7} to expand your skills.`,
        reasonHi: `कक्षा ${sp?.grade ?? 7} के लिए आपका अगला सुझाया गया पाठ।`,
      };
    }
  }

  const weakestRow = gradedRows[0];
  const recommendedRevision = weakestRow
    ? {
        topicKey: weakestRow.topic_key,
        lessonId: weakestRow.lesson_id,
        titleEn: weakestRow.lesson_title_en,
        titleHi: weakestRow.lesson_title_hi,
        reasonEn: `Review ${weakestRow.topic_key} (${Math.round(weakestRow.best_accuracy)}%) to strengthen your core foundation.`,
        reasonHi: `अपनी बुनियादी समझ मजबूत करने के लिए ${weakestRow.topic_key} (${Math.round(weakestRow.best_accuracy)}%) दोहराएँ।`,
      }
    : null;

  const progressTrends =
    attempts.length > 0
      ? attempts.map((a) => ({
          label: a.topic_key,
          accuracy: Math.round(a.accuracy),
          date: a.created_at.slice(0, 10),
        }))
      : gradedRows.slice(0, 4).map((r, i) => ({
          label: r.topic_key,
          accuracy: Math.round(r.best_accuracy),
          date: `Step ${i + 1}`,
        }));

  return {
    overallAccuracy,
    totalAttempts,
    totalTimeMinutes,
    difficultyLevel,
    strongSubjects,
    weakSubjects,
    learningGaps,
    recommendedNextLesson,
    recommendedRevision,
    progressTrends,
  };
}

export interface SmartChallengeItem {
  id: string;
  type: 'weak_topic_quiz' | 'tutor_question' | 'subject_lesson';
  titleEn: string;
  titleHi: string;
  target: number;
  current: number;
  completed: boolean;
  rewardXp: number;
  targetTopic?: string;
  targetLessonId?: string;
  targetSubjectId?: string;
}

export function getOrCreateSmartChallenges(studentId: string): {
  date: string;
  challenges: SmartChallengeItem[];
  allCompleted: boolean;
  bonusClaimed: boolean;
} {
  const today = new Date().toISOString().slice(0, 10);
  const existing = db
    .prepare('SELECT id, challenges_json FROM smart_challenges WHERE student_id = ? AND challenge_date = ?')
    .get(studentId, today) as { id: string; challenges_json: string } | undefined;

  const bonusAlready = Boolean(
    db
      .prepare('SELECT id FROM xp_transactions WHERE student_id = ? AND source_type = ? AND source_id = ?')
      .get(studentId, 'smart_daily_challenge', today)
  );

  if (existing) {
    const challenges = JSON.parse(existing.challenges_json) as SmartChallengeItem[];
    return {
      date: today,
      challenges,
      allCompleted: challenges.every((c) => c.completed),
      bonusClaimed: bonusAlready,
    };
  }

  const profile = buildPersonalizedLearningProfile(studentId);
  const focusTopic = profile.learningGaps[0]?.topicKey || 'Fractions';
  const focusSubjectId = profile.learningGaps[0]?.subjectId || 'sub-math';
  const nextLessonId = profile.recommendedNextLesson?.lessonId || 'les-sci-photo-1';
  const nextLessonTopic = profile.recommendedNextLesson?.topicKey || 'Plant Nutrition';

  const challenges: SmartChallengeItem[] = [
    {
      id: 'sc-weak-practice',
      type: 'weak_topic_quiz',
      titleEn: `Practice 1 AI or lesson quiz on ${focusTopic}`,
      titleHi: `${focusTopic} पर 1 अभ्यास क्विज़ पूरा करें`,
      target: 1,
      current: 0,
      completed: false,
      rewardXp: 40,
      targetTopic: focusTopic,
      targetSubjectId: focusSubjectId,
    },
    {
      id: 'sc-tutor-ask',
      type: 'tutor_question',
      titleEn: `Ask GyaanMitra 1 question about ${focusTopic}`,
      titleHi: `ज्ञानमित्र से ${focusTopic} पर 1 सवाल पूछें`,
      target: 1,
      current: 0,
      completed: false,
      rewardXp: 30,
      targetTopic: focusTopic,
    },
    {
      id: 'sc-next-lesson',
      type: 'subject_lesson',
      titleEn: `Complete recommended lesson (${nextLessonTopic})`,
      titleHi: `सुझाया गया पाठ (${nextLessonTopic}) पूरा करें`,
      target: 1,
      current: 0,
      completed: false,
      rewardXp: 30,
      targetLessonId: nextLessonId,
      targetTopic: nextLessonTopic,
    },
  ];

  db.prepare(
    'INSERT INTO smart_challenges (id, student_id, challenge_date, challenges_json) VALUES (?, ?, ?, ?)'
  ).run(crypto.randomUUID(), studentId, today, JSON.stringify(challenges));

  return {
    date: today,
    challenges,
    allCompleted: false,
    bonusClaimed: bonusAlready,
  };
}

export function updateSmartChallengeProgress(
  studentId: string,
  event: {
    lessonId?: string;
    topicKey?: string;
    subjectId?: string;
    tutorAsked?: boolean;
    adaptiveQuizCompleted?: boolean;
  }
): {
  date: string;
  challenges: SmartChallengeItem[];
  allCompleted: boolean;
  bonusClaimed: boolean;
  smartBonusAwardedNow: number;
} {
  const currentState = getOrCreateSmartChallenges(studentId);
  let changed = false;

  const updated = currentState.challenges.map((ch) => {
    if (ch.completed) return ch;
    let matched = false;
    if (ch.type === 'tutor_question' && event.tutorAsked) {
      matched = true;
    } else if (
      ch.type === 'weak_topic_quiz' &&
      (event.adaptiveQuizCompleted ||
        (event.topicKey && ch.targetTopic && event.topicKey.toLowerCase() === ch.targetTopic.toLowerCase()))
    ) {
      matched = true;
    } else if (
      ch.type === 'subject_lesson' &&
      (event.lessonId === ch.targetLessonId ||
        (event.topicKey && ch.targetTopic && event.topicKey.toLowerCase() === ch.targetTopic.toLowerCase()))
    ) {
      matched = true;
    }

    if (matched) {
      changed = true;
      const nextCount = Math.min(ch.target, ch.current + 1);
      return { ...ch, current: nextCount, completed: nextCount >= ch.target };
    }
    return ch;
  });

  if (changed) {
    db.prepare(
      "UPDATE smart_challenges SET challenges_json = ?, updated_at = datetime('now') WHERE student_id = ? AND challenge_date = ?"
    ).run(JSON.stringify(updated), studentId, currentState.date);
  }

  const allCompleted = updated.every((c) => c.completed);
  let smartBonusAwardedNow = 0;
  let bonusClaimed = currentState.bonusClaimed;

  if (allCompleted && !bonusClaimed) {
    const res = awardXPAndCoins({
      studentId,
      xpAmount: 100,
      coinsAmount: 25,
      sourceType: 'smart_daily_challenge',
      sourceId: currentState.date,
      description: 'Completed all Smart Daily Challenges',
    });
    if (!res.duplicate) {
      smartBonusAwardedNow = 100;
      bonusClaimed = true;
    }
  }

  return {
    date: currentState.date,
    challenges: updated,
    allCompleted,
    bonusClaimed,
    smartBonusAwardedNow,
  };
}

