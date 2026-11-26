import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Download,
  HelpCircle,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { apiFetch } from '../lib/api';
import { t, type Lang } from '../lib/i18n';
import {
  enqueueOfflineSync,
  getOfflineLesson,
  saveOfflineLesson,
  type OfflineLessonBundle,
} from '../lib/offlineDb';
import type { UserSession } from '../types';
import { InteractiveSimulation } from './InteractiveSimulations';
import { SafeImage } from './SafeImage';

interface LessonAndQuizViewProps {
  lessonId: string;
  studentId: string;
  lang: Lang;
  onBack: () => void;
  onProgressUpdated: (updatedUser?: UserSession) => void;
  onAskTutorMistake?: (questionText: string, subjectName: string) => void;
}

interface QuizBreakdownItem {
  questionId: string;
  isCorrect: boolean;
  userAnswer: unknown;
  correctAnswer: unknown;
  explanationEn: string;
  explanationHi: string;
}

interface QuizResult {
  score: number;
  totalQuestions: number;
  accuracy: number;
  isPerfect: boolean;
  xpAwarded: number;
  coinsAwarded: number;
  offlineSaved?: boolean;
  unlockedBadges?: Array<{ name_en: string; name_hi: string }>;
  breakdown: QuizBreakdownItem[];
}

export const LessonAndQuizView: React.FC<LessonAndQuizViewProps> = ({
  lessonId,
  studentId,
  lang,
  onBack,
  onProgressUpdated,
  onAskTutorMistake,
}) => {
  const isOnline = useOnlineStatus();
  const [bundle, setBundle] = useState<OfflineLessonBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'lesson' | 'quiz'>('lesson');
  const [sectionIdx, setSectionIdx] = useState(0);
  const [checkpointPick, setCheckpointPick] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [lessonCompletedBanner, setLessonCompletedBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Quiz state
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [quizStartTime, setQuizStartTime] = useState<number>(Date.now());
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMode('lesson');
    setSectionIdx(0);
    setCheckpointPick(null);
    setAnswers({});
    setQuizResult(null);
    setLessonCompletedBanner(null);

    async function load() {
      const local = await getOfflineLesson(lessonId).catch(() => null);
      if (local && !cancelled) {
        setSavedOffline(true);
      }

      if (navigator.onLine) {
        try {
          const data = await apiFetch<{
            lesson: OfflineLessonBundle['lesson'];
            questions: OfflineLessonBundle['questions'];
          }>(`/api/learning/lessons/${lessonId}`);
          if (!cancelled) {
            setBundle({
              lesson: data.lesson,
              questions: data.questions,
              downloadedAt: new Date().toISOString(),
            });
          }
          return;
        } catch {
          // Fall through to offline bundle if cached
        }
      }

      if (local && !cancelled) {
        setBundle(local);
      } else if (!cancelled) {
        setError('This lesson is not downloaded for offline viewing yet. Connect to the internet to open it.');
      }
    }

    load().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  const handleSaveOffline = async () => {
    if (!isOnline) return;
    setActionError(null);
    try {
      const fullBundle = await apiFetch<OfflineLessonBundle>(`/api/offline/lesson-bundle/${lessonId}`);
      await saveOfflineLesson(fullBundle);
      setSavedOffline(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save lesson for offline viewing.');
    }
  };

  const handleMarkLessonComplete = async () => {
    setActionError(null);
    if (isOnline) {
      try {
        const res = await apiFetch<{
          reward: { awardedXp: number; duplicate: boolean };
          profile: UserSession;
        }>(`/api/learning/lessons/${lessonId}/complete`, {
          method: 'POST',
          body: JSON.stringify({ timeSpentSec: 180 }),
        });
        setLessonCompletedBanner(
          res.reward.duplicate
            ? lang === 'hi'
              ? 'पाठ दोहराया गया! अब अपनी समझ जाँचने के लिए क्विज़ दें।'
              : 'Lesson reviewed! Take the quiz below to test your mastery.'
            : lang === 'hi'
              ? `शाबाश! +${res.reward.awardedXp} XP और +10 सिक्के मिले।`
              : `Great work! +${res.reward.awardedXp} XP and +10 Coins earned.`
        );
        onProgressUpdated(res.profile);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to save progress.');
      }
    } else {
      try {
        await enqueueOfflineSync({
          id: `sync-les-${Date.now()}`,
          studentId,
          type: 'lesson_complete',
          lessonId,
          payload: { timeSpentSec: 180 },
          createdAt: new Date().toISOString(),
        });
        setLessonCompletedBanner(
          lang === 'hi'
            ? 'ऑफ़लाइन सहेजा गया! इंटरनेट आने पर XP अपने आप जुड़ जाएगा।'
            : 'Saved offline! XP will sync automatically when connectivity returns.'
        );
        onProgressUpdated();
      } catch {
        setActionError('Unable to save offline progress in browser storage.');
      }
    }
  };

  const handleStartQuiz = () => {
    setMode('quiz');
    setQuizResult(null);
    setAnswers({});
    setQuizStartTime(Date.now());
  };

  const handleSubmitQuiz = async () => {
    if (!bundle) return;
    setSubmittingQuiz(true);
    const timeTakenSec = Math.max(5, Math.round((Date.now() - quizStartTime) / 1000));
    const clientAttemptId = `att-${studentId}-${lessonId}-${Date.now()}`;

    if (isOnline) {
      setActionError(null);
      try {
        const res = await apiFetch<QuizResult & { profile: UserSession }>(
          `/api/learning/quizzes/${lessonId}/submit`,
          {
            method: 'POST',
            body: JSON.stringify({ answers, timeTakenSec, clientAttemptId }),
          }
        );
        setQuizResult(res);
        onProgressUpdated(res.profile);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Quiz submission failed.');
      } finally {
        setSubmittingQuiz(false);
      }
      return;
    }

    // Offline grading using downloaded bundle + enqueue sync
    let score = 0;
    const breakdown: QuizBreakdownItem[] = bundle.questions.map((q) => {
      const userVal = answers[q.id];
      let isCorrect = false;
      if (q.qType === 'fill_blank') {
        isCorrect =
          String(userVal ?? '').trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase();
      } else if (q.qType === 'match' && userVal && typeof userVal === 'object' && typeof q.correctAnswer === 'object') {
        const ansObj = q.correctAnswer as Record<string, string>;
        const userObj = userVal as Record<string, string>;
        const keys = Object.keys(ansObj);
        isCorrect = keys.length > 0 && keys.every((k) => userObj[k] === ansObj[k]);
      } else {
        isCorrect = String(userVal ?? '') === String(q.correctAnswer);
      }
      if (isCorrect) score++;
      return {
        questionId: q.id,
        isCorrect,
        userAnswer: userVal ?? null,
        correctAnswer: q.correctAnswer,
        explanationEn: q.explanationEn,
        explanationHi: q.explanationHi,
      };
    });

    try {
      await enqueueOfflineSync({
        id: clientAttemptId,
        studentId,
        type: 'quiz_submit',
        lessonId,
        payload: { answers, timeTakenSec, clientAttemptId },
        createdAt: new Date().toISOString(),
      });
    } catch {
      setActionError('Graded locally, but offline sync queue could not save to browser storage.');
    }

    const accuracy = Math.round((score / bundle.questions.length) * 100);
    setQuizResult({
      score,
      totalQuestions: bundle.questions.length,
      accuracy,
      isPerfect: score === bundle.questions.length,
      xpAwarded: 0,
      coinsAwarded: 0,
      offlineSaved: true,
      breakdown,
    });
    setSubmittingQuiz(false);
    onProgressUpdated();
  };

  if (loading) {
    return (
      <div className="p-12 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
        Loading interactive lesson...
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="p-8 rounded-3xl bg-white border border-[#20243A]/10 space-y-4">
        <p className="text-sm font-semibold text-red-700">{error || 'Lesson unavailable'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-4 py-2 text-sm font-bold text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t(lang, 'backToMap')}</span>
        </button>
      </div>
    );
  }

  const { lesson, questions } = bundle;
  const sections = lesson.content.sections || [];
  const activeSection = sections[sectionIdx] || sections[0];
  const checkpoint = lesson.content.checkpoint;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/12 bg-white px-4 py-2 text-sm font-semibold text-[#20243A] hover:bg-[#FAFAF7] min-h-[42px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t(lang, 'backToMap')}</span>
        </button>

        <div className="flex items-center gap-2">
          {isOnline && (
            <button
              type="button"
              onClick={handleSaveOffline}
              disabled={savedOffline}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border min-h-[40px] ${
                savedOffline
                  ? 'border-[#36B879]/30 bg-[#36B879]/10 text-[#1F7A4D]'
                  : 'border-[#20243A]/15 bg-white text-[#20243A] hover:bg-[#FAFAF7]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{savedOffline ? t(lang, 'downloadedReady') : t(lang, 'downloadOffline')}</span>
            </button>
          )}

          <div className="flex items-center p-1 rounded-xl bg-white border border-[#20243A]/10">
            <button
              type="button"
              onClick={() => setMode('lesson')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                mode === 'lesson' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
              }`}
            >
              {lang === 'hi' ? 'पाठ' : 'Lesson'}
            </button>
            <button
              type="button"
              onClick={handleStartQuiz}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                mode === 'quiz' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
              }`}
            >
              {lang === 'hi' ? 'क्विज़' : 'Quiz'} ({questions.length})
            </button>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
          {actionError}
        </div>
      )}

      {/* LESSON MODE */}
      {mode === 'lesson' && (
        <article className="rounded-3xl bg-white border border-[#20243A]/10 overflow-hidden shadow-sm">
          {lesson.content.image && (
            <div className="h-56 sm:h-64 w-full overflow-hidden border-b border-[#20243A]/8">
              <SafeImage
                src={lesson.content.image}
                alt={lesson.title_en}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="p-6 sm:p-8 space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#777B8C] mb-2">
                <span className="font-semibold text-[#5146E5]">
                  {lang === 'hi' ? lesson.subject_name_hi : lesson.subject_name_en}
                </span>
                <span aria-hidden="true">·</span>
                <span>{lang === 'hi' ? lesson.chapter_title_hi : lesson.chapter_title_en}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" /> {lesson.duration_min} min
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-[#20243A]">
                {lang === 'hi' ? lesson.title_hi : lesson.title_en}
              </h1>
            </div>

            {lessonCompletedBanner && (
              <div className="rounded-2xl bg-[#36B879]/12 border border-[#36B879]/30 p-4 text-sm font-semibold text-[#1F7A4D]">
                {lessonCompletedBanner}
              </div>
            )}

            {/* Section Content */}
            {activeSection && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#777B8C]">
                  <span>
                    Concept {sectionIdx + 1} of {sections.length}
                  </span>
                </div>
                <h2 className="text-xl font-bold font-display text-[#20243A]">
                  {lang === 'hi' ? activeSection.heading_hi : activeSection.heading_en}
                </h2>
                <p className="text-base text-[#20243A]/90 leading-relaxed">
                  {lang === 'hi' ? activeSection.body_hi : activeSection.body_en}
                </p>

                <div className="rounded-2xl bg-[#FFC857]/16 border border-[#FFC857]/40 p-4">
                  <div className="text-xs font-bold text-[#9A6700] mb-1">
                    {lang === 'hi' ? 'रोज़मर्रा के जीवन का उदाहरण' : 'Everyday Indian Example'}
                  </div>
                  <p className="text-sm text-[#20243A]">
                    {lang === 'hi' ? activeSection.example_hi : activeSection.example_en}
                  </p>
                </div>
              </div>
            )}

            {/* Interactive Simulation */}
            {lesson.content.simulationType && lesson.content.simulationType !== 'concept-cards' && (
              <InteractiveSimulation type={lesson.content.simulationType} lang={lang} />
            )}

            {/* Knowledge Checkpoint */}
            {checkpoint && (
              <div className="rounded-2xl border border-[#20243A]/12 bg-[#FAFAF7] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#5146E5]">
                    {lang === 'hi' ? 'समझ जाँच (Checkpoint)' : 'Quick Knowledge Checkpoint'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHint((h) => !h)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#777B8C] hover:text-[#5146E5]"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'हिंट देखें' : 'Show Hint'}</span>
                  </button>
                </div>

                <p className="text-sm font-bold text-[#20243A]">
                  {lang === 'hi' ? checkpoint.question_hi : checkpoint.question_en}
                </p>

                {showHint && (
                  <p className="text-xs text-[#5146E5] bg-white p-3 rounded-xl border border-[#5146E5]/20">
                    {lang === 'hi' ? checkpoint.hint_hi : checkpoint.hint_en}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  {(lang === 'hi' ? checkpoint.options_hi : checkpoint.options_en).map((opt, idx) => {
                    const picked = checkpointPick === idx;
                    const correct = idx === checkpoint.correctIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setCheckpointPick(idx)}
                        className={`p-3 rounded-xl border text-xs font-semibold text-left transition-colors min-h-[44px] ${
                          picked
                            ? correct
                              ? 'border-[#36B879] bg-[#36B879]/15 text-[#1F7A4D]'
                              : 'border-red-400 bg-red-50 text-red-700'
                            : 'border-[#20243A]/12 bg-white text-[#20243A] hover:border-[#5146E5]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Navigation & Completion Footer */}
            <div className="pt-4 border-t border-[#20243A]/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sectionIdx === 0}
                  onClick={() => setSectionIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/15 px-4 py-2.5 text-xs font-semibold disabled:opacity-40 min-h-[42px]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t(lang, 'previous')}</span>
                </button>
                <button
                  type="button"
                  disabled={sectionIdx >= sections.length - 1}
                  onClick={() => setSectionIdx((i) => Math.min(sections.length - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/15 px-4 py-2.5 text-xs font-semibold disabled:opacity-40 min-h-[42px]"
                >
                  <span>{t(lang, 'next')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleMarkLessonComplete}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#36B879] bg-[#36B879]/10 px-4 py-2.5 text-xs font-bold text-[#1F7A4D] hover:bg-[#36B879]/20 min-h-[42px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t(lang, 'markComplete')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartQuiz}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#5146E5] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4338CA] min-h-[42px]"
                >
                  <span>{t(lang, 'startQuiz')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </article>
      )}

      {/* QUIZ MODE */}
      {mode === 'quiz' && (
        <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 sm:p-8 space-y-6 shadow-sm">
          {!quizResult ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#20243A]/8">
                <div>
                  <div className="text-xs font-semibold text-[#5146E5]">
                    {lang === 'hi' ? 'ज्ञान प्रश्नोत्तरी' : 'Mastery Quiz'}
                  </div>
                  <h2 className="text-xl font-bold font-display text-[#20243A]">
                    {lang === 'hi' ? lesson.title_hi : lesson.title_en}
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[#777B8C] tabular-nums">
                  {Object.keys(answers).length} / {questions.length} answered
                </span>
              </div>

              <div className="space-y-6">
                {questions.map((q, idx) => (
                  <div key={q.id} className="p-5 rounded-2xl bg-[#FAFAF7] border border-[#20243A]/10 space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#777B8C]">
                      <span>Question {idx + 1}</span>
                      <span className="capitalize">{q.qType.replace('_', ' ')}</span>
                    </div>
                    <p className="text-base font-bold text-[#20243A]">
                      {lang === 'hi' ? q.promptHi : q.promptEn}
                    </p>

                    {(q.qType === 'mcq' || q.qType === 'true_false') && Array.isArray(q.options) && (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {(q.options as string[]).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                            className={`p-3.5 rounded-xl border text-sm font-semibold text-left transition-colors min-h-[44px] ${
                              answers[q.id] === opt
                                ? 'border-[#5146E5] bg-[#5146E5] text-white'
                                : 'border-[#20243A]/12 bg-white text-[#20243A] hover:border-[#5146E5]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}

                    {q.qType === 'fill_blank' && (
                      <input
                        type="text"
                        value={String(answers[q.id] ?? '')}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder={lang === 'hi' ? 'अपना उत्तर लिखें...' : 'Type your answer...'}
                        className="w-full max-w-xs rounded-xl border border-[#20243A]/15 bg-white px-4 py-3 text-sm font-semibold focus:outline-none focus:border-[#5146E5]"
                      />
                    )}

                    {q.qType === 'match' &&
                      typeof q.options === 'object' &&
                      q.options !== null &&
                      'left' in q.options && (
                        <div className="space-y-2.5">
                          {(q.options as { left: string[]; right: string[] }).left.map((leftItem) => {
                            const currentMap = (answers[q.id] as Record<string, string>) || {};
                            return (
                              <div
                                key={leftItem}
                                className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-[#20243A]/10"
                              >
                                <span className="text-sm font-semibold text-[#20243A]">{leftItem}</span>
                                <select
                                  value={currentMap[leftItem] || ''}
                                  onChange={(e) =>
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: {
                                        ...((prev[q.id] as Record<string, string>) || {}),
                                        [leftItem]: e.target.value,
                                      },
                                    }))
                                  }
                                  className="rounded-lg border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2 text-sm font-semibold"
                                >
                                  <option value="">Select match...</option>
                                  {(q.options as { left: string[]; right: string[] }).right.map((rOpt) => (
                                    <option key={rOpt} value={rOpt}>
                                      {rOpt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-[#20243A]/10 flex justify-end">
                <button
                  type="button"
                  disabled={submittingQuiz || Object.keys(answers).length < questions.length}
                  onClick={handleSubmitQuiz}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-6 py-3 text-sm font-bold text-white hover:bg-[#4338CA] disabled:opacity-50 min-h-[46px]"
                >
                  <span>{submittingQuiz ? 'Checking...' : t(lang, 'submitQuiz')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            /* Quiz Celebration & Explanations */
            <div className="space-y-6">
              <div className="rounded-2xl bg-[#5146E5]/6 border border-[#5146E5]/20 p-6 text-center space-y-3">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FFC857] text-[#20243A] flex items-center justify-center">
                  <Award className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-extrabold font-display text-[#20243A]">
                  {quizResult.isPerfect
                    ? lang === 'hi'
                      ? 'अद्भुत! शत-प्रतिशत सही!'
                      : 'Perfect Score! Amazing Quest!'
                    : lang === 'hi'
                      ? 'बहुत बढ़िया प्रयास!'
                      : 'Quiz Completed!'}
                </h3>
                <p className="text-base font-bold text-[#5146E5] tabular-nums">
                  Score: {quizResult.score}/{quizResult.totalQuestions} ({quizResult.accuracy}%)
                </p>

                {quizResult.offlineSaved ? (
                  <p className="text-xs font-semibold text-[#B45309]">
                    Saved to Offline Queue — XP & Coins will be awarded securely when online sync completes.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-4 text-sm font-bold">
                    <span className="inline-flex items-center gap-1.5 text-[#36B879] tabular-nums">
                      <Sparkles className="w-4 h-4" /> +{quizResult.xpAwarded} XP
                    </span>
                    <span className="text-[#D97706] tabular-nums">+{quizResult.coinsAwarded} Coins</span>
                  </div>
                )}

                {quizResult.unlockedBadges && quizResult.unlockedBadges.length > 0 && (
                  <div className="pt-2 text-xs font-bold text-[#5146E5]">
                    New Badge Unlocked:{' '}
                    {quizResult.unlockedBadges
                      .map((b) => (lang === 'hi' ? b.name_hi : b.name_en))
                      .join(', ')}
                  </div>
                )}
              </div>

              {/* Answer Breakdown & Explanations */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-[#20243A]">
                  {lang === 'hi' ? 'उत्तर और स्पष्टीकरण' : 'Answer Review & Explanations'}
                </h4>
                {quizResult.breakdown.map((item, idx) => {
                  const qObj = questions.find((q) => q.id === item.questionId);
                  return (
                    <div
                      key={item.questionId}
                      className={`p-4 rounded-2xl border space-y-2 ${
                        item.isCorrect ? 'border-[#36B879]/30 bg-[#36B879]/6' : 'border-red-200 bg-red-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-bold">
                        {item.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-[#36B879]" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600" />
                        )}
                        <span>
                          Question {idx + 1}: {item.isCorrect ? 'Correct' : 'Needs Review'}
                        </span>
                      </div>
                      <p className="text-sm text-[#20243A]">
                        {lang === 'hi' ? item.explanationHi : item.explanationEn}
                      </p>
                      {!item.isCorrect && onAskTutorMistake && isOnline && (
                        <button
                          type="button"
                          onClick={() =>
                            onAskTutorMistake(
                              `In lesson "${lesson.title_en}", I answered "${String(item.userAnswer ?? 'blank')}" for "${qObj?.promptEn || 'this question'}", while the correct answer is "${String(item.correctAnswer)}". Explain why gently!`,
                              lesson.subject_name_en
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#5146E5]/30 px-3 py-1.5 text-xs font-bold text-[#5146E5] hover:bg-[#5146E5] hover:text-white transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{t(lang, 'explainMistakeBtn')}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStartQuiz}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/15 px-4 py-2.5 text-sm font-semibold text-[#20243A] hover:bg-[#FAFAF7]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t(lang, 'retryQuiz')}</span>
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#4338CA]"
                >
                  <span>{t(lang, 'backToMap')}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
