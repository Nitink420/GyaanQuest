import { Award, CheckCircle2, HelpCircle, Sparkles, X, XCircle } from 'lucide-react';
import React, { useState } from 'react';
import { apiFetch } from '../lib/api';
import { t, type Lang } from '../lib/i18n';
import type { TutorMode, UserSession } from '../types';

interface AdaptiveQuestion {
  id: string;
  question: string;
  options: string[];
  hint: string;
  explanation: string;
}

interface GeneratedQuizResponse {
  quizId: string;
  topic: string;
  subjectName: string;
  difficulty: 'easy' | 'medium' | 'hard';
  language: Lang;
  provider: string;
  model?: string;
  isFallback: boolean;
  questions: AdaptiveQuestion[];
}

interface QuizBreakdownItem {
  questionId: string;
  question: string;
  isCorrect: boolean;
  userAnswer: string | null;
  correctAnswer: string;
  explanation: string;
}

interface AdaptiveQuizSubmitResponse {
  quizId: string;
  score: number;
  totalQuestions: number;
  accuracy: number;
  xpAwarded: number;
  coinsAwarded: number;
  alreadySubmitted: boolean;
  breakdown: QuizBreakdownItem[];
  profile: UserSession;
}

interface AdaptiveQuizGeneratorModalProps {
  lang: Lang;
  initialTopic?: string;
  initialSubjectId?: string;
  onClose: () => void;
  onCompleted: (updatedUser?: UserSession) => void;
  onAskMistake: (prompt: string, topic: string, mode: TutorMode) => void;
}

const TOPIC_PRESETS = [
  { topic: 'Fractions', subjectId: 'sub-math', labelEn: 'Fractions (Math)', labelHi: 'भिन्न (गणित)' },
  { topic: 'Decimals', subjectId: 'sub-math', labelEn: 'Decimals (Math)', labelHi: 'दशमलव (गणित)' },
  { topic: 'Plant Nutrition', subjectId: 'sub-science', labelEn: 'Plant Nutrition (Science)', labelHi: 'पादप पोषण (विज्ञान)' },
  { topic: 'Light & Optics', subjectId: 'sub-science', labelEn: 'Light & Optics (Science)', labelHi: 'प्रकाश (विज्ञान)' },
];

export const AdaptiveQuizGeneratorModal: React.FC<AdaptiveQuizGeneratorModalProps> = ({
  lang,
  initialTopic = 'Fractions',
  initialSubjectId = 'sub-math',
  onClose,
  onCompleted,
  onAskMistake,
}) => {
  const [topic, setTopic] = useState(initialTopic);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [count, setCount] = useState(3);
  const [quizLang, setQuizLang] = useState<Lang>(lang);
  const [selectedModel, setSelectedModel] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>('gemini-4-hydrogen');

  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<GeneratedQuizResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [visibleHints, setVisibleHints] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<AdaptiveQuizSubmitResponse | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setQuiz(null);
    setResult(null);
    setAnswers({});
    setVisibleHints({});
    try {
      const generated = await apiFetch<GeneratedQuizResponse>('/api/quizzes/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic,
          subjectId,
          difficulty,
          count,
          language: quizLang,
          model: selectedModel,
        }),
      });
      setQuiz(generated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate adaptive quiz');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!quiz) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<AdaptiveQuizSubmitResponse>(`/api/quizzes/generated/${quiz.quizId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      setResult(res);
      onCompleted(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit quiz');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-white border border-[#20243A]/10 shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#20243A]/10 bg-[#FAFAF7] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#5146E5] text-white flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold font-display text-[#20243A]">
                {quizLang === 'hi' ? 'अडेप्टिव AI अभ्यास क्विज़' : 'Adaptive AI Practice Quiz'}
              </h2>
              <p className="text-xs text-[#777B8C]">
                {quizLang === 'hi'
                  ? 'विषय और कठिनाई चुनें · सर्वर द्वारा सत्यापित अंक और XP'
                  : 'Choose topic & difficulty · Server-validated scoring & XP'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-xl border border-[#20243A]/12 bg-white flex items-center justify-center text-[#777B8C] hover:text-[#20243A]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {!quiz && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#777B8C] mb-1.5">
                  {quizLang === 'hi' ? 'विषय चुनें' : 'Select Focus Topic'}
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {TOPIC_PRESETS.map((preset) => {
                    const selected = topic === preset.topic;
                    return (
                      <button
                        key={preset.topic}
                        type="button"
                        onClick={() => {
                          setTopic(preset.topic);
                          setSubjectId(preset.subjectId);
                        }}
                        className={`p-3 rounded-xl border text-left text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[#5146E5] bg-[#5146E5]/8 text-[#5146E5]'
                            : 'border-[#20243A]/12 bg-[#FAFAF7] text-[#20243A]'
                        }`}
                      >
                        {quizLang === 'hi' ? preset.labelHi : preset.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#777B8C] mb-1">
                    {quizLang === 'hi' ? 'कठिनाई' : 'Difficulty'}
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2.5 text-sm font-semibold"
                  >
                    <option value="easy">{quizLang === 'hi' ? 'आसान (Easy)' : 'Easy'}</option>
                    <option value="medium">{quizLang === 'hi' ? 'मध्यम (Medium)' : 'Medium'}</option>
                    <option value="hard">{quizLang === 'hi' ? 'चुनौतीपूर्ण (Hard)' : 'Hard'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#777B8C] mb-1">
                    {quizLang === 'hi' ? 'प्रश्नों की संख्या' : 'Questions'}
                  </label>
                  <select
                    value={count}
                    onChange={(e) => setCount(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2.5 text-sm font-semibold"
                  >
                    <option value={3}>3 Questions</option>
                    <option value={4}>4 Questions</option>
                    <option value={5}>5 Questions</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#777B8C] mb-1">
                    {quizLang === 'hi' ? 'भाषा' : 'Language'}
                  </label>
                  <select
                    value={quizLang}
                    onChange={(e) => setQuizLang(e.target.value as Lang)}
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2.5 text-sm font-semibold"
                  >
                    <option value="en">English</option>
                    <option value="hi">हिन्दी</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#777B8C] mb-1">
                  {quizLang === 'hi' ? 'AI मॉडल (GoogleGenAI / Gemini)' : 'AI Model (GoogleGenAI / Gemini)'}
                </label>
                <select
                  aria-label="AI Model (GoogleGenAI / Gemini)"
                  value={selectedModel}
                  onChange={(e) =>
                    setSelectedModel(e.target.value as 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite')
                  }
                  className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2.5 text-sm font-semibold"
                >
                  <option value="gemini-4-hydrogen">
                    Gemini 4 Hydrogen (Smart · @google/genai)
                  </option>
                  <option value="gemini-3.1-flash-lite">
                    Gemini 3.1 Flash Lite (Fast · @google/genai)
                  </option>
                </select>
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="w-full rounded-xl bg-[#5146E5] py-3 text-sm font-bold text-white hover:bg-[#4338CA] disabled:opacity-50"
              >
                {generating
                  ? quizLang === 'hi'
                    ? 'प्रश्न तैयार किए जा रहे हैं...'
                    : 'Generating validated quiz...'
                  : quizLang === 'hi'
                    ? 'अभ्यास क्विज़ बनाएँ'
                    : 'Generate Practice Quiz'}
              </button>
            </div>
          )}

          {quiz && !result && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#777B8C]">
                <span>
                  {quiz.topic} · {quiz.difficulty.toUpperCase()} · {quiz.questions.length} Questions
                </span>
                <span>
                  {quiz.isFallback
                    ? 'Verified Study Bank (Fallback Mode)'
                    : quiz.provider === 'gemini'
                      ? `GoogleGenAI · ${quiz.model || 'gemini-4-hydrogen'}`
                      : `AI Provider: ${quiz.provider.toUpperCase()}`}
                </span>
              </div>

              {quiz.questions.map((q, idx) => (
                <div key={q.id} className="p-4 rounded-2xl bg-[#FAFAF7] border border-[#20243A]/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#5146E5]">Question {idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => setVisibleHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#777B8C] hover:text-[#5146E5]"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>{quizLang === 'hi' ? 'हिंट' : 'Hint'}</span>
                    </button>
                  </div>

                  <p className="text-sm font-bold text-[#20243A]">{q.question}</p>

                  {visibleHints[q.id] && (
                    <div className="p-2.5 rounded-xl bg-white border border-[#5146E5]/20 text-xs text-[#5146E5]">
                      {q.hint}
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                        className={`p-3 rounded-xl border text-xs font-semibold text-left transition-colors min-h-[42px] ${
                          answers[q.id] === opt
                            ? 'border-[#5146E5] bg-[#5146E5] text-white'
                            : 'border-[#20243A]/12 bg-white text-[#20243A] hover:border-[#5146E5]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setQuiz(null)}
                  className="rounded-xl border border-[#20243A]/15 px-4 py-2.5 text-xs font-semibold text-[#20243A]"
                >
                  Change Topic
                </button>
                <button
                  type="button"
                  disabled={submitting || Object.keys(answers).length < quiz.questions.length}
                  onClick={handleSubmit}
                  className="rounded-xl bg-[#5146E5] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#4338CA] disabled:opacity-50"
                >
                  {submitting ? 'Checking...' : t(quizLang, 'submitQuiz')}
                </button>
              </div>
            </div>
          )}

          {result && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[#5146E5]/6 border border-[#5146E5]/20 p-5 text-center space-y-2">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FFC857] text-[#20243A] flex items-center justify-center">
                  <Award className="w-6 h-6" />
                </div>
                <div className="text-xl font-extrabold font-display text-[#20243A] tabular-nums">
                  {result.score} / {result.totalQuestions} ({result.accuracy}%)
                </div>
                <div className="flex items-center justify-center gap-4 text-xs font-bold tabular-nums">
                  <span className="text-[#36B879]">+{result.xpAwarded} XP</span>
                  <span className="text-[#D97706]">+{result.coinsAwarded} Coins</span>
                </div>
              </div>

              <div className="space-y-3">
                {result.breakdown.map((b, idx) => (
                  <div
                    key={b.questionId}
                    className={`p-4 rounded-2xl border space-y-2 ${
                      b.isCorrect ? 'border-[#36B879]/30 bg-[#36B879]/8' : 'border-red-200 bg-red-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        {b.isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 text-[#36B879]" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600" />
                        )}
                        Question {idx + 1}
                      </span>
                      {!b.isCorrect && (
                        <span className="text-red-700">Correct: {b.correctAnswer}</span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#20243A]">{b.question}</p>
                    <p className="text-xs text-[#777B8C]">{b.explanation}</p>
                    {!b.isCorrect && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskMistake(
                            `I got this question wrong: "${b.question}". I answered "${b.userAnswer || 'nothing'}", and the right answer is "${b.correctAnswer}". Can you explain why gently?`,
                            topic,
                            'mistake'
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#5146E5]/30 px-3 py-1.5 text-xs font-bold text-[#5146E5] hover:bg-[#5146E5] hover:text-white transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t(quizLang, 'explainMistakeBtn')}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setQuiz(null);
                    setResult(null);
                  }}
                  className="rounded-xl border border-[#20243A]/15 px-4 py-2.5 text-xs font-bold text-[#20243A]"
                >
                  New AI Quiz
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-[#5146E5] px-5 py-2.5 text-xs font-bold text-white"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
