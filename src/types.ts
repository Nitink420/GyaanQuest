import type { Lang } from './lib/i18n';

export type UserRole = 'student' | 'teacher' | 'parent' | 'admin';

export type TutorMode = 'explain' | 'hint' | 'practice' | 'mistake' | 'revision' | 'challenge';

export interface LevelInfo {
  name: 'Beginner' | 'Explorer' | 'Scholar' | 'Master' | 'Champion';
  minXp: number;
  maxXp: number | null;
  progressPct: number;
  nextLevelXp: number | null;
}

export interface StudentProfile {
  classId: string;
  grade: number;
  xp: number;
  coins: number;
  streakDays: number;
  interests: string[];
  onboardingCompleted: boolean;
  assessmentScore: number;
  avatarSeed: string;
  level: LevelInfo;
}

export interface UserSession {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  schoolId: string | null;
  preferredLanguage: Lang;
  isDemo: boolean;
  studentProfile?: StudentProfile;
}

export interface SubjectCardData {
  id: string;
  slug: string;
  name_en: string;
  name_hi: string;
  description_en: string;
  description_hi: string;
  color_hex: string;
  image_url: string;
  totalLessons: number;
  completedLessons: number;
  progressPct: number;
  avgAccuracy: number;
  currentLevel: string;
}

export interface BadgeData {
  id: string;
  slug: string;
  name_en: string;
  name_hi: string;
  description_en: string;
  description_hi: string;
  icon_name: string;
  earned_at?: string;
}

export interface RecommendationData {
  id: string;
  subject_id: string;
  topic_key: string;
  recommended_lesson_id: string | null;
  tier: 'foundational' | 'practice' | 'advanced';
  accuracy_snapshot: number;
  reason_en: string;
  reason_hi: string;
  lesson_title_en: string | null;
  lesson_title_hi: string | null;
  subject_name_en: string;
  subject_name_hi: string;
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

export interface SmartChallengesState {
  date: string;
  challenges: SmartChallengeItem[];
  allCompleted: boolean;
  bonusClaimed: boolean;
}

export interface StudentDashboardPayload {
  profile: UserSession;
  dailyChallenge: {
    challenge_date: string;
    lessons_done: number;
    questions_solved: number;
    tutor_questions: number;
    bonus_claimed: number;
  };
  smartChallenges?: SmartChallengesState;
  learningProfile?: PersonalizedLearningProfile;
  subjectCards: SubjectCardData[];
  earnedBadges: BadgeData[];
  allBadges: BadgeData[];
  leaderboard: Array<{
    id: string;
    full_name: string;
    is_demo: number;
    xp: number;
    streak_days: number;
    grade: number;
  }>;
  recommendations: RecommendationData[];
  recentLessons: Array<{
    id: string;
    title_en: string;
    title_hi: string;
    subject_id: string;
    topic_key: string;
    duration_min: number;
    subject_en: string;
    subject_hi: string;
    status: string | null;
    best_accuracy: number | null;
  }>;
  recentRewards: Array<{
    id: string;
    amount: number;
    description: string;
    created_at: string;
  }>;
  assignments: Array<{
    id: string;
    title: string;
    due_date: string;
    lesson_id: string;
    lesson_title_en: string;
    lesson_title_hi: string;
    subject_id: string;
  }>;
}
