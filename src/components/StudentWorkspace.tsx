import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Compass,
  Flame,
  Gamepad2,
  LogOut,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { apiFetch } from '../lib/api';
import { t, type Lang } from '../lib/i18n';
import {
  deleteSyncItem,
  getDashboardSnapshot,
  getPendingSyncItems,
  saveDashboardSnapshot,
} from '../lib/offlineDb';
import type { StudentDashboardPayload, TutorMode, UserSession } from '../types';
import { AdaptiveQuizGeneratorModal } from './AdaptiveQuizGeneratorModal';
import { AdventureMap } from './AdventureMap';
import { GyaanMitraTutor } from './GyaanMitraTutor';
import { KnowledgeDiorama3D } from './KnowledgeDiorama3D';
import { LessonAndQuizView } from './LessonAndQuizView';
import { AnimatedProgressFill, MotionReveal, TiltCard3D } from './MotionUI';

const GyaanQuest3DGame = React.lazy(() =>
  import('./GyaanQuest3DGame').then((m) => ({ default: m.GyaanQuest3DGame })),
);
import { OfflineVault } from './OfflineVault';
import { OfflineIndicator, PWAInstallButton } from './PWAControls';
import { SafeImage } from './SafeImage';

interface StudentWorkspaceProps {
  user: UserSession;
  lang: Lang;
  onLanguageChange: (lang: Lang) => void;
  onUserUpdated: (user: UserSession) => void;
  onSignOut: () => void;
}

type StudentTab = 'dashboard' | 'map' | 'tutor' | 'offline';

export const StudentWorkspace: React.FC<StudentWorkspaceProps> = ({
  user,
  lang,
  onLanguageChange,
  onUserUpdated,
  onSignOut,
}) => {
  const isOnline = useOnlineStatus();
  const [tab, setTab] = useState<StudentTab>('dashboard');
  const [game3dOpen, setGame3dOpen] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('sub-math');
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<StudentDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [questView, setQuestView] = useState<'smart' | 'daily'>('smart');
  const [quizModalConfig, setQuizModalConfig] = useState<{ topic: string; subjectId: string } | null>(null);
  const [tutorInitialPrompt, setTutorInitialPrompt] = useState<{
    question: string;
    mode: TutorMode;
    subject?: string;
    nonce: number;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      if (navigator.onLine) {
        const data = await apiFetch<StudentDashboardPayload>('/api/student/dashboard');
        setDashboard(data);
        if (data.profile) onUserUpdated(data.profile);
        await saveDashboardSnapshot(user.id, data);
      } else {
        const cached = await getDashboardSnapshot<StudentDashboardPayload>(user.id);
        if (cached) setDashboard(cached);
      }
    } catch {
      const cached = await getDashboardSnapshot<StudentDashboardPayload>(user.id);
      if (cached) setDashboard(cached);
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  const syncPendingQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    let pending: Awaited<ReturnType<typeof getPendingSyncItems>> = [];
    try {
      pending = await getPendingSyncItems(user.id);
      setPendingCount(pending.length);
    } catch {
      return;
    }
    if (pending.length === 0) return;

    setSyncing(true);
    try {
      for (const item of pending) {
        if (item.type === 'lesson_complete') {
          await apiFetch(`/api/learning/lessons/${item.lessonId}/complete`, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        } else if (item.type === 'quiz_submit') {
          await apiFetch(`/api/learning/quizzes/${item.lessonId}/submit`, {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        }
        await deleteSyncItem(item.id);
      }
      await loadDashboard();
    } catch {
      // Keep remaining items in queue for the next reconnect/sync attempt
    } finally {
      try {
        const remaining = await getPendingSyncItems(user.id);
        setPendingCount(remaining.length);
      } catch {
        // Ignore IndexedDB unavailability
      }
      setSyncing(false);
    }
  }, [user.id, loadDashboard]);

  useEffect(() => {
    loadDashboard();
    getPendingSyncItems(user.id)
      .then((items) => setPendingCount(items.length))
      .catch(() => {});
  }, [loadDashboard, user.id]);

  useEffect(() => {
    if (isOnline) {
      syncPendingQueue();
    }
  }, [isOnline, syncPendingQueue]);

  const sp = dashboard?.profile.studentProfile || user.studentProfile;
  const firstName = user.fullName.split(' ')[0];

  const openLesson = (lessonId: string) => {
    setActiveLessonId(lessonId);
  };

  const openMapForSubject = (subjectId: string) => {
    setSelectedSubjectId(subjectId);
    setActiveLessonId(null);
    setTab('map');
  };

  const handleAskTutorMistake = (questionText: string, subjectName: string, mode: TutorMode = 'mistake') => {
    setQuizModalConfig(null);
    setActiveLessonId(null);
    setTutorInitialPrompt({
      question: questionText,
      mode,
      subject: subjectName,
      nonce: Date.now(),
    });
    setTab('tutor');
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#20243A] flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#20243A]/8 bg-white/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveLessonId(null);
              setTab('dashboard');
            }}
            className="text-xl font-extrabold tracking-tight text-[#5146E5] font-display whitespace-nowrap shrink-0"
          >
            GyaanQuest
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            {(
              [
                ['dashboard', t(lang, 'navDashboard')],
                ['map', t(lang, 'navMap')],
                ['tutor', t(lang, 'navTutor')],
                ['offline', t(lang, 'navOffline')],
              ] as Array<[StudentTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActiveLessonId(null);
                  setTab(key);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  tab === key && !activeLessonId
                    ? 'border-[#5146E5] text-[#5146E5]'
                    : 'border-transparent text-[#777B8C] hover:text-[#20243A]'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setGame3dOpen(true)}
              className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-[#777B8C] hover:text-[#5146E5] transition-colors inline-flex items-center gap-1.5"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{t(lang, 'navGame3D')}</span>
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/12 bg-white px-4 py-2 text-xs font-semibold text-[#20243A] hover:bg-[#FAFAF7] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t(lang, 'signOut')}</span>
            </button>
          </div>
        </div>

        {/* Mobile Secondary Tab Bar */}
        <div className="md:hidden border-t border-[#20243A]/8 px-4 py-2 flex items-center justify-around gap-1 bg-white">
          {(
            [
              ['dashboard', t(lang, 'navDashboard')],
              ['map', t(lang, 'navMap')],
              ['tutor', t(lang, 'navTutor')],
              ['offline', t(lang, 'navOffline')],
            ] as Array<[StudentTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveLessonId(null);
                setTab(key);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === key && !activeLessonId
                  ? 'bg-[#5146E5]/10 text-[#5146E5]'
                  : 'text-[#777B8C]'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setGame3dOpen(true)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap text-[#5146E5] bg-[#5146E5]/8"
          >
            {t(lang, 'navGame3D')}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Workspace Status & Controls Strip (Greeting, XP, Coins, Streak, Language, Install) */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#20243A]/8">
          <div>
            <div className="text-xs font-medium text-[#777B8C]">
              Class {sp?.grade ?? 7} · {user.isDemo ? t(lang, 'demoBadge') : 'Explorer'}
            </div>
            <h2 className="text-lg sm:text-xl font-bold font-display text-[#20243A]">
              {t(lang, 'greetingPrefix')} {firstName}! {t(lang, 'greetingSuffix')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <div className="flex items-center gap-4 text-sm font-bold tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-[#5146E5]">
                <Sparkles className="w-4 h-4" />
                {sp?.xp ?? 0} {t(lang, 'xp')}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#D97706]">
                <Coins className="w-4 h-4" />
                {sp?.coins ?? 0} {t(lang, 'coins')}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#E05A2B]">
                <Flame className="w-4 h-4" />
                {sp?.streakDays ?? 1} {t(lang, 'streak')}
              </span>
            </div>

            <div className="flex items-center p-1 rounded-xl bg-white border border-[#20243A]/10">
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  lang === 'en' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('hi')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  lang === 'hi' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
                }`}
              >
                हिन्दी
              </button>
            </div>

            <PWAInstallButton lang={lang} />
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeLessonId ? `lesson-${activeLessonId}` : tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
        {/* Active Lesson Override View */}
        {activeLessonId ? (
          <LessonAndQuizView
            lessonId={activeLessonId}
            studentId={user.id}
            lang={lang}
            onBack={() => {
              setActiveLessonId(null);
              loadDashboard();
            }}
            onProgressUpdated={(updated) => {
              if (updated) onUserUpdated(updated);
              loadDashboard();
              getPendingSyncItems(user.id)
                .then((items) => setPendingCount(items.length))
                .catch(() => {});
            }}
            onAskTutorMistake={(questionText, subjectName) =>
              handleAskTutorMistake(questionText, subjectName, 'mistake')
            }
          />
        ) : tab === 'map' ? (
          <AdventureMap
            lang={lang}
            subjects={dashboard?.subjectCards || []}
            initialSubjectId={selectedSubjectId}
            onOpenLesson={openLesson}
            onBack={() => setTab('dashboard')}
          />
        ) : tab === 'tutor' ? (
          <GyaanMitraTutor
            studentId={user.id}
            lang={lang}
            grade={sp?.grade ?? 7}
            studentName={user.fullName}
            learningProfile={dashboard?.learningProfile}
            initialPrompt={tutorInitialPrompt}
            onLanguageChange={onLanguageChange}
            onUserUpdated={(u) => {
              onUserUpdated(u);
              loadDashboard();
            }}
          />
        ) : tab === 'offline' ? (
          <OfflineVault
            studentId={user.id}
            lang={lang}
            onOpenLesson={openLesson}
            onSyncNow={syncPendingQueue}
            syncing={syncing}
          />
        ) : loading && !dashboard ? (
          <div className="p-12 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
            Loading your adventure world...
          </div>
        ) : dashboard ? (
          /* MAIN STUDENT DASHBOARD */
          <div className="space-y-8">
            {/* Hero Adventure Card + Daily Quest */}
            <MotionReveal className="grid lg:grid-cols-12 gap-6 items-stretch">
              <section className="lg:col-span-8 rounded-3xl bg-white border border-[#20243A]/10 overflow-hidden grid sm:grid-cols-12 items-stretch shadow-sm">
                <div className="sm:col-span-6 p-6 sm:p-8 flex flex-col justify-between space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#5146E5]">
                      {t(lang, 'currentLevel')}: {sp?.level.name || 'Beginner'}
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-[#20243A] text-balance">
                      {t(lang, 'heroTitle')}
                    </h1>
                    <p className="text-sm text-[#777B8C]">
                      {sp?.level.nextLevelXp
                        ? `${sp.xp} / ${sp.level.nextLevelXp} XP to next rank`
                        : `${sp?.xp ?? 0} XP — Champion Rank!`}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-[#777B8C]">
                      <span>{t(lang, 'dailyGoal')}</span>
                      <span className="tabular-nums">{sp?.level.progressPct ?? 0}%</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#20243A]/8 overflow-hidden">
                      <AnimatedProgressFill percent={sp?.level.progressPct ?? 0} color="#5146E5" />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <motion.button
                      type="button"
                      whileHover={{ y: -1.5 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        const nextLesson =
                          dashboard.learningProfile?.recommendedNextLesson?.lessonId ||
                          dashboard.recommendations[0]?.recommended_lesson_id ||
                          dashboard.recentLessons[0]?.id ||
                          'les-math-frac-1';
                        openLesson(nextLesson);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3 text-sm font-bold text-white hover:bg-[#4338CA] transition-colors min-h-[46px] whitespace-nowrap"
                    >
                      <span>{t(lang, 'continueLearning')}</span>
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={{ y: -1.5 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => setGame3dOpen(true)}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/15 bg-[#FFC857] px-4 py-3 text-sm font-extrabold text-[#20243A] hover:bg-[#ffd57e] transition-colors min-h-[46px] whitespace-nowrap"
                    >
                      <Gamepad2 className="w-4 h-4" />
                      <span>{t(lang, 'playGame3D')}</span>
                    </motion.button>

                    {isOnline && (
                      <motion.button
                        type="button"
                        whileHover={{ y: -1.5 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() =>
                          setQuizModalConfig({
                            topic: dashboard.learningProfile?.learningGaps[0]?.topicKey || 'Fractions',
                            subjectId: dashboard.learningProfile?.learningGaps[0]?.subjectId || 'sub-math',
                          })
                        }
                        className="inline-flex items-center gap-2 rounded-xl border border-[#5146E5]/30 bg-[#5146E5]/6 px-4 py-3 text-sm font-bold text-[#5146E5] hover:bg-[#5146E5]/12 transition-colors min-h-[46px] whitespace-nowrap"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>{t(lang, 'aiPracticeQuiz')}</span>
                      </motion.button>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-6 h-60 sm:h-auto min-h-[240px]">
                  <KnowledgeDiorama3D
                    variant="dashboard"
                    lang={lang}
                    className="w-full h-full"
                    fallbackAlt="GyaanQuest Hero Adventure"
                    onSelectSubject={(key) => {
                      if (key === 'math') openMapForSubject('sub-math');
                      else if (key === 'science') openMapForSubject('sub-science');
                      else if (key === 'logic') setTab('tutor');
                      else if (key === 'trophy') setGame3dOpen(true);
                    }}
                  />
                </div>
              </section>

              {/* Daily Quest & Smart AI Challenges Card */}
              <section className="lg:col-span-4 rounded-3xl bg-white border border-[#20243A]/10 p-6 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center p-1 rounded-xl bg-[#FAFAF7] border border-[#20243A]/10">
                      <button
                        type="button"
                        onClick={() => setQuestView('smart')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap ${
                          questView === 'smart' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
                        }`}
                      >
                        {t(lang, 'smartChallenges')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuestView('daily')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap ${
                          questView === 'daily' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
                        }`}
                      >
                        {t(lang, 'dailyQuest')}
                      </button>
                    </div>
                    <span className="text-xs font-bold text-[#D97706] tabular-nums">+100 XP</span>
                  </div>
                  <p className="text-xs text-[#777B8C]">
                    {questView === 'smart'
                      ? lang === 'hi'
                        ? 'आपकी प्रगति के अनुसार बनाए गए दैनिक लक्ष्य।'
                        : 'Tailored daily goals built from your learning profile.'
                      : lang === 'hi'
                        ? 'तीनों मिशन पूरे करके बोनस XP पाएँ।'
                        : 'Complete all 3 today to claim the Daily Quest reward.'}
                  </p>
                </div>

                {questView === 'smart' && dashboard.smartChallenges ? (
                  <div className="space-y-3">
                    {dashboard.smartChallenges.challenges.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          if (ch.type === 'tutor_question') setTab('tutor');
                          else if (ch.type === 'weak_topic_quiz' && isOnline) {
                            setQuizModalConfig({
                              topic: ch.targetTopic || 'Fractions',
                              subjectId: ch.targetSubjectId || 'sub-math',
                            });
                          } else if (ch.targetLessonId) {
                            openLesson(ch.targetLessonId);
                          }
                        }}
                        className={`w-full text-left flex items-center justify-between gap-2 p-3.5 rounded-2xl border transition-colors ${
                          ch.completed
                            ? 'border-[#36B879]/30 bg-[#36B879]/8'
                            : 'border-[#20243A]/10 bg-[#FAFAF7] hover:border-[#5146E5]/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${ch.completed ? 'text-[#36B879]' : 'text-[#777B8C]/40'}`}
                          />
                          <span className="text-xs font-semibold text-[#20243A] truncate">
                            {lang === 'hi' ? ch.titleHi : ch.titleEn}
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold text-[#777B8C] tabular-nums shrink-0">
                          {ch.current}/{ch.target}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[
                      {
                        label: t(lang, 'questLesson'),
                        done: dashboard.dailyChallenge.lessons_done >= 1,
                        progress: `${Math.min(1, dashboard.dailyChallenge.lessons_done)}/1`,
                      },
                      {
                        label: t(lang, 'questQuestions'),
                        done: dashboard.dailyChallenge.questions_solved >= 5,
                        progress: `${Math.min(5, dashboard.dailyChallenge.questions_solved)}/5`,
                      },
                      {
                        label: t(lang, 'questTutor'),
                        done: dashboard.dailyChallenge.tutor_questions >= 1,
                        progress: `${Math.min(1, dashboard.dailyChallenge.tutor_questions)}/1`,
                        action: () => setTab('tutor'),
                      },
                    ].map((q, i) => (
                      <div
                        key={i}
                        onClick={q.action}
                        className={`flex items-center justify-between p-3.5 rounded-2xl border ${
                          q.done
                            ? 'border-[#36B879]/30 bg-[#36B879]/8'
                            : 'border-[#20243A]/10 bg-[#FAFAF7]'
                        } ${q.action ? 'cursor-pointer hover:border-[#5146E5]/40' : ''}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${q.done ? 'text-[#36B879]' : 'text-[#777B8C]/40'}`}
                          />
                          <span className="text-xs font-semibold text-[#20243A]">{q.label}</span>
                        </div>
                        <span className="text-xs font-mono font-bold text-[#777B8C] tabular-nums">
                          {q.progress}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </MotionReveal>

            {/* Personalized AI Learning Engine */}
            {(dashboard.learningProfile || dashboard.recommendations.length > 0) && (
              <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold font-display text-[#20243A]">
                      {t(lang, 'personalizedPath')}
                    </h2>
                    <p className="text-sm text-[#777B8C]">
                      {lang === 'hi'
                        ? 'आपकी क्विज़ सटीकता, अभ्यास समय और विषयवार प्रगति का विश्लेषण।'
                        : 'Deterministic insights built from your quiz accuracy, attempts, and topic progress.'}
                    </p>
                  </div>
                  {dashboard.learningProfile && (
                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[#777B8C] tabular-nums">
                      <span>
                        {t(lang, 'difficultyLevel')}:{' '}
                        <strong className="text-[#5146E5]">{dashboard.learningProfile.difficultyLevel}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Accuracy:{' '}
                        <strong className="text-[#20243A]">{dashboard.learningProfile.overallAccuracy}%</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Time: <strong className="text-[#20243A]">{dashboard.learningProfile.totalTimeMinutes}m</strong>
                      </span>
                    </div>
                  )}
                </div>

                {dashboard.learningProfile && (
                  <div className="grid md:grid-cols-3 gap-4">
                    <div className="rounded-2xl border border-[#36B879]/25 bg-[#36B879]/6 p-4 space-y-2">
                      <div className="text-xs font-bold text-[#1F7A4D]">{t(lang, 'strengths')}</div>
                      {dashboard.learningProfile.strongSubjects.length === 0 ? (
                        <p className="text-xs text-[#777B8C]">Complete a quiz to highlight your strongest subjects.</p>
                      ) : (
                        dashboard.learningProfile.strongSubjects.map((s) => (
                          <div key={s.subjectId} className="flex justify-between text-xs font-semibold text-[#20243A]">
                            <span>{lang === 'hi' ? s.nameHi : s.nameEn}</span>
                            <span className="font-mono tabular-nums text-[#1F7A4D]">{s.avgAccuracy}%</span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="rounded-2xl border border-[#FFC857]/45 bg-[#FFC857]/12 p-4 space-y-2">
                      <div className="text-xs font-bold text-[#9A6700]">{t(lang, 'needsFocus')}</div>
                      {dashboard.learningProfile.learningGaps.length === 0 ? (
                        <p className="text-xs text-[#777B8C]">No learning gaps detected right now!</p>
                      ) : (
                        dashboard.learningProfile.learningGaps.slice(0, 2).map((gap) => (
                          <div key={gap.topicKey} className="space-y-1">
                            <div className="flex justify-between text-xs font-bold text-[#20243A]">
                              <span>{gap.topicKey}</span>
                              <span className="font-mono tabular-nums text-[#9A6700]">{gap.accuracy}%</span>
                            </div>
                            <p className="text-xs text-[#777B8C] leading-snug">
                              {lang === 'hi' ? gap.summaryHi : gap.summaryEn}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="rounded-2xl border border-[#20243A]/10 bg-[#FAFAF7] p-4 space-y-2">
                      <div className="text-xs font-bold text-[#5146E5]">{t(lang, 'progressTrends')}</div>
                      {dashboard.learningProfile.progressTrends.length === 0 ? (
                        <p className="text-xs text-[#777B8C]">Recent quiz trends will show here.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {dashboard.learningProfile.progressTrends.slice(-3).map((pt, idx) => (
                            <div key={`${pt.label}-${idx}`} className="space-y-0.5">
                              <div className="flex justify-between text-[11px] font-semibold text-[#20243A]">
                                <span className="truncate">{pt.label}</span>
                                <span className="font-mono tabular-nums">{pt.accuracy}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[#20243A]/10 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#5146E5]"
                                  style={{ width: `${Math.min(100, pt.accuracy)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid md:grid-cols-3 gap-4">
                  {dashboard.recommendations.map((rec) => {
                    const isNeedsFocus = rec.accuracy_snapshot < 60;
                    const isStrength = rec.accuracy_snapshot > 80;
                    return (
                      <TiltCard3D key={rec.id} maxTilt={4.5} lift={-3.5}>
                        <div className="h-full rounded-2xl border border-[#20243A]/10 bg-[#FAFAF7] hover:bg-white hover:border-[#5146E5]/30 hover:shadow-md p-5 flex flex-col justify-between gap-4 transition-all">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span
                                className={
                                  isNeedsFocus
                                    ? 'text-[#D97706]'
                                    : isStrength
                                      ? 'text-[#36B879]'
                                      : 'text-[#5146E5]'
                                }
                              >
                                {isNeedsFocus
                                  ? t(lang, 'recommendedRevision')
                                  : isStrength
                                    ? t(lang, 'strengths')
                                    : t(lang, 'recommendedNext')}
                              </span>
                              <span className="font-mono tabular-nums text-[#20243A]">
                                {Math.round(rec.accuracy_snapshot)}%
                              </span>
                            </div>
                            <h3 className="text-base font-bold text-[#20243A]">
                              {rec.topic_key} · {lang === 'hi' ? rec.subject_name_hi : rec.subject_name_en}
                            </h3>
                            <p className="text-xs text-[#777B8C] leading-relaxed">
                              {lang === 'hi' ? rec.reason_hi : rec.reason_en}
                            </p>
                          </div>

                          <div className="space-y-2">
                            {rec.recommended_lesson_id && (
                              <button
                                type="button"
                                onClick={() => openLesson(rec.recommended_lesson_id!)}
                                className="inline-flex items-center justify-between w-full rounded-xl bg-white border border-[#20243A]/12 px-3.5 py-2.5 text-xs font-bold text-[#5146E5] hover:border-[#5146E5] transition-colors"
                              >
                                <span className="truncate">
                                  {lang === 'hi' ? rec.lesson_title_hi : rec.lesson_title_en}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                              </button>
                            )}
                            {isOnline && (
                              <button
                                type="button"
                                onClick={() =>
                                  setQuizModalConfig({
                                    topic: rec.topic_key,
                                    subjectId: rec.subject_id,
                                  })
                                }
                                className="inline-flex items-center justify-center gap-1.5 w-full rounded-xl bg-[#5146E5]/8 border border-[#5146E5]/20 px-3 py-2 text-xs font-bold text-[#5146E5] hover:bg-[#5146E5]/15 transition-colors"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>{t(lang, 'aiPracticeQuiz')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </TiltCard3D>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Learning World — 5 Subject Islands */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold font-display text-[#20243A]">
                  {t(lang, 'learningWorld')}
                </h2>
                <button
                  type="button"
                  onClick={() => openMapForSubject('sub-math')}
                  className="text-xs font-bold text-[#5146E5] hover:underline"
                >
                  Open Full Adventure Map →
                </button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {dashboard.subjectCards.map((sub, idx) => (
                  <MotionReveal key={sub.id} delay={idx * 0.04}>
                    <TiltCard3D maxTilt={4.5} lift={-4}>
                      <div className="h-full rounded-3xl bg-white border border-[#20243A]/10 overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-md transition-shadow">
                        <div className="h-40 w-full overflow-hidden border-b border-[#20243A]/8">
                          <SafeImage
                            src={sub.image_url}
                            alt={sub.name_en}
                            className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
                            fallbackLabel={sub.name_en}
                          />
                        </div>
                        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs text-[#777B8C]">
                              <span className="font-semibold text-[#5146E5]">{sub.currentLevel}</span>
                              <span className="tabular-nums">
                                {sub.completedLessons}/{sub.totalLessons} {t(lang, 'completedLessons')}
                              </span>
                            </div>
                            <h3 className="text-lg font-bold font-display text-[#20243A]">
                              {lang === 'hi' ? sub.name_hi : sub.name_en}
                            </h3>
                            <p className="text-xs text-[#777B8C] line-clamp-2">
                              {lang === 'hi' ? sub.description_hi : sub.description_en}
                            </p>
                          </div>

                          <div className="space-y-3">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className="text-[#777B8C]">Progress</span>
                              <span className="tabular-nums text-[#20243A]">{sub.progressPct}%</span>
                            </div>
                            <div className="h-2 rounded-full bg-[#20243A]/8 overflow-hidden">
                              <AnimatedProgressFill percent={sub.progressPct} color={sub.color_hex} />
                            </div>
                            <button
                              type="button"
                              onClick={() => openMapForSubject(sub.id)}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FAFAF7] border border-[#20243A]/12 py-2.5 text-xs font-bold text-[#20243A] hover:bg-[#5146E5] hover:text-white hover:border-[#5146E5] transition-colors min-h-[42px]"
                            >
                              <Compass className="w-4 h-4" />
                              <span>{t(lang, 'exploreIsland')}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </TiltCard3D>
                  </MotionReveal>
                ))}
              </div>
            </section>

            {/* Continue Learning + Teacher Assignments */}
            <div className="grid lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <h2 className="text-lg font-bold font-display text-[#20243A]">
                  {t(lang, 'recentActivity')}
                </h2>
                <div className="space-y-3">
                  {dashboard.recentLessons.map((les) => (
                    <TiltCard3D key={les.id} maxTilt={3.8} lift={-2.5}>
                      <button
                        type="button"
                        onClick={() => openLesson(les.id)}
                        className="w-full flex items-center justify-between gap-4 p-4 rounded-2xl border border-[#20243A]/10 bg-[#FAFAF7] hover:bg-white hover:border-[#5146E5]/40 hover:shadow-sm text-left transition-all"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-[#777B8C]">
                            {lang === 'hi' ? les.subject_hi : les.subject_en} · {les.topic_key} ·{' '}
                            {les.duration_min} min
                          </div>
                          <div className="text-sm font-bold text-[#20243A] truncate mt-0.5">
                            {lang === 'hi' ? les.title_hi : les.title_en}
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[#5146E5] shrink-0">
                          {les.status === 'completed' ? `${Math.round(les.best_accuracy ?? 100)}%` : 'Start →'}
                        </span>
                      </button>
                    </TiltCard3D>
                  ))}
                </div>
              </section>

              <section className="lg:col-span-5 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <h2 className="text-lg font-bold font-display text-[#20243A]">
                  {t(lang, 'assignmentsTitle')}
                </h2>
                {dashboard.assignments.length === 0 ? (
                  <p className="text-sm text-[#777B8C]">No pending assignments from your teacher.</p>
                ) : (
                  <div className="space-y-3">
                    {dashboard.assignments.map((a) => (
                      <TiltCard3D key={a.id} maxTilt={3.8} lift={-2.5}>
                        <button
                          type="button"
                          onClick={() => openLesson(a.lesson_id)}
                          className="w-full flex items-center justify-between gap-3 p-4 rounded-2xl border border-[#20243A]/10 bg-[#FAFAF7] hover:bg-white hover:border-[#5146E5]/40 hover:shadow-sm text-left transition-all"
                        >
                          <div className="min-w-0">
                            <div className="text-xs text-[#777B8C]">Due {a.due_date}</div>
                            <div className="text-sm font-bold text-[#20243A] truncate">{a.title}</div>
                          </div>
                          <BookOpen className="w-4 h-4 text-[#5146E5] shrink-0" />
                        </button>
                      </TiltCard3D>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Achievements & Class Leaderboard */}
            <div className="grid lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold font-display text-[#20243A]">
                    {t(lang, 'achievements')}
                  </h2>
                  <span className="text-xs font-semibold text-[#777B8C] tabular-nums">
                    {dashboard.earnedBadges.length}/{dashboard.allBadges.length} unlocked
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {dashboard.allBadges.map((b) => {
                    const earned = dashboard.earnedBadges.some((eb) => eb.id === b.id);
                    return (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                          earned
                            ? 'border-[#FFC857] bg-[#FFC857]/12'
                            : 'border-[#20243A]/8 bg-[#FAFAF7] opacity-60'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            earned ? 'bg-[#FFC857] text-[#20243A]' : 'bg-[#20243A]/10 text-[#777B8C]'
                          }`}
                        >
                          <Award className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[#20243A]">
                            {lang === 'hi' ? b.name_hi : b.name_en}
                          </div>
                          <div className="text-xs text-[#777B8C]">
                            {lang === 'hi' ? b.description_hi : b.description_en}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="lg:col-span-5 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-[#FFC857]" />
                  <h2 className="text-lg font-bold font-display text-[#20243A]">
                    {t(lang, 'leaderboard')}
                  </h2>
                </div>
                <div className="divide-y divide-[#20243A]/8">
                  {dashboard.leaderboard.map((row, idx) => {
                    const isMe = row.id === user.id;
                    return (
                      <div
                        key={row.id}
                        className={`py-3 px-2 flex items-center justify-between text-sm ${
                          isMe ? 'bg-[#5146E5]/8 rounded-xl font-bold' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 text-xs font-mono font-bold text-[#777B8C] tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className="truncate text-[#20243A]">
                            {row.full_name} {isMe ? '(You)' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 tabular-nums font-mono text-xs">
                          <span className="text-[#5146E5] font-bold">{row.xp} XP</span>
                          <span className="text-[#777B8C]">{row.streak_days}d</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        ) : (
          <div className="p-10 text-center rounded-3xl bg-white border border-[#20243A]/10 space-y-4">
            <p className="text-sm text-[#777B8C]">
              Unable to load your learning dashboard right now. Check your connection or open downloaded lessons in Offline Vault.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  loadDashboard();
                }}
                className="rounded-xl bg-[#5146E5] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4338CA]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => setTab('offline')}
                className="rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-5 py-2.5 text-xs font-bold text-[#20243A]"
              >
                {t(lang, 'navOffline')}
              </button>
            </div>
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {quizModalConfig && (
        <AdaptiveQuizGeneratorModal
          lang={lang}
          initialTopic={quizModalConfig.topic}
          initialSubjectId={quizModalConfig.subjectId}
          onClose={() => setQuizModalConfig(null)}
          onCompleted={(updated) => {
            if (updated) onUserUpdated(updated);
            loadDashboard();
          }}
          onAskMistake={(prompt, topicName, tutorMode) =>
            handleAskTutorMistake(prompt, topicName, tutorMode)
          }
        />
      )}

      <OfflineIndicator
        lang={lang}
        pendingCount={pendingCount}
        onSyncNow={syncPendingQueue}
        syncing={syncing}
      />

      {game3dOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181C30] text-white text-sm font-semibold">
              Loading 3D Arena...
            </div>
          }
        >
          <GyaanQuest3DGame
            lang={lang}
            studentName={firstName}
            onExit={() => setGame3dOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
