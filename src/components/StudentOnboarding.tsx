import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import React, { useState } from 'react';
import { apiFetch } from '../lib/api';
import type { Lang } from '../lib/i18n';
import type { UserSession } from '../types';
import { SafeImage } from './SafeImage';

interface StudentOnboardingProps {
  user: UserSession;
  onLanguageChange: (lang: Lang) => void;
  onComplete: (updatedUser: UserSession) => void;
}

const INTEREST_OPTIONS = [
  { key: 'Mathematics', labelEn: 'Mathematics & Puzzles', labelHi: 'गणित और पहेलियाँ' },
  { key: 'Science', labelEn: 'Science Experiments', labelHi: 'विज्ञान के प्रयोग' },
  { key: 'English', labelEn: 'English Stories', labelHi: 'अंग्रेज़ी कहानियाँ' },
  { key: 'Social Science', labelEn: 'History & Villages', labelHi: 'इतिहास और समाज' },
  { key: 'Hindi', labelEn: 'Hindi Literature', labelHi: 'हिन्दी साहित्य' },
];

export const StudentOnboarding: React.FC<StudentOnboardingProps> = ({
  user,
  onLanguageChange,
  onComplete,
}) => {
  const [step, setStep] = useState(1);
  const [lang, setLang] = useState<Lang>(user.preferredLanguage || 'en');
  const [grade, setGrade] = useState<number>(user.studentProfile?.grade || 7);
  const [fullName, setFullName] = useState<string>(user.fullName);
  const [interests, setInterests] = useState<string[]>(['Mathematics', 'Science']);
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [assessmentScore, setAssessmentScore] = useState<number | null>(null);
  const [completedUser, setCompletedUser] = useState<UserSession | null>(null);

  const selectLang = (l: Lang) => {
    setLang(l);
    onLanguageChange(l);
  };

  const toggleInterest = (key: string) => {
    setInterests((prev) =>
      prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key]
    );
  };

  const finishAssessment = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiFetch<{ user: UserSession; assessmentScore: number }>('/api/student/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          language: lang,
          grade,
          fullName,
          interests,
          assessmentAnswers: answers,
        }),
      });
      setAssessmentScore(res.assessmentScore);
      setCompletedUser(res.user);
      setStep(7);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save setup right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const assessmentQuestions = [
    {
      qEn: '1. If a roti is cut into 4 equal pieces and you eat 1 piece, what fraction is that?',
      qHi: '1. यदि एक रोटी को 4 बराबर टुकड़ों में काटकर 1 टुकड़ा खाया जाए, तो वह कौन सा भिन्न है?',
      options: ['1/4', '3/4', '1/2', '4/1'],
    },
    {
      qEn: '2. Which gas do green plants release during photosynthesis?',
      qHi: '2. प्रकाश संश्लेषण के समय हरे पौधे कौन सी गैस छोड़ते हैं?',
      options: ['Carbon Dioxide', 'Oxygen', 'Nitrogen', 'Argon'],
    },
    {
      qEn: '3. Complete the sentence: "Yesterday, Asha ____ a new story."',
      qHi: '3. वाक्य पूरा करें: "Yesterday, Asha ____ a new story."',
      options: ['writes', 'wrote', 'writing', 'write'],
    },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAF7] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl rounded-3xl bg-white border border-[#20243A]/10 shadow-sm p-6 sm:p-10">
        {/* Progress bar */}
        <div className="mb-8">
          <div className="flex items-center justify-between text-xs font-semibold text-[#777B8C] mb-2">
            <span>GyaanQuest Adventure Setup</span>
            <span className="tabular-nums">Step {step} of 7</span>
          </div>
          <div className="h-2 rounded-full bg-[#20243A]/8 overflow-hidden">
            <div
              className="h-full bg-[#5146E5] transition-all duration-300 rounded-full"
              style={{ width: `${Math.round((step / 7) * 100)}%` }}
            />
          </div>
        </div>

        {/* Step 1: Welcome */}
        {step === 1 && (
          <div className="space-y-6 text-center">
            <div className="mx-auto w-28 h-28 rounded-3xl overflow-hidden border border-[#20243A]/10">
              <SafeImage
                src="/src/assets/images/mascot_gyaanmitra_1795416849468.jpg"
                alt="GyaanMitra mascot"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-3xl font-extrabold font-display text-[#20243A]">
                Welcome to GyaanQuest!
              </h1>
              <p className="mt-2 text-base text-[#777B8C] max-w-md mx-auto">
                Learn · Play · Grow. Let’s personalize your learning world in less than a minute.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-7 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] min-h-[48px]"
            >
              <span>Let’s Begin</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Step 2: Preferred Language */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold font-display text-[#20243A]">
                Choose your preferred language
              </h2>
              <p className="mt-1 text-sm text-[#777B8C]">अपनी पसंदीदा भाषा चुनें (आप इसे कभी भी बदल सकते हैं)</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {[
                { code: 'en' as Lang, title: 'English', sub: 'Learn in simple English' },
                { code: 'hi' as Lang, title: 'हिन्दी', sub: 'आसान हिन्दी में सीखें' },
              ].map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => selectLang(opt.code)}
                  className={`p-5 rounded-2xl border text-left transition-all min-h-[100px] ${
                    lang === opt.code
                      ? 'border-[#5146E5] bg-[#5146E5]/6 ring-2 ring-[#5146E5]/20'
                      : 'border-[#20243A]/12 bg-[#FAFAF7] hover:bg-white'
                  }`}
                >
                  <div className="text-lg font-bold text-[#20243A]">{opt.title}</div>
                  <div className="text-xs text-[#777B8C] mt-1">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 3: Select Class */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold font-display text-[#20243A]">
                {lang === 'hi' ? 'अपनी कक्षा चुनें' : 'Which class are you in?'}
              </h2>
              <p className="mt-1 text-sm text-[#777B8C]">
                {lang === 'hi' ? 'पाठ और प्रश्न आपकी कक्षा के अनुसार होंगे।' : 'We tailor lessons and GyaanMitra explanations to your class.'}
              </p>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
              {[6, 7, 8, 9, 10].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGrade(g)}
                  className={`py-4 px-3 rounded-2xl border font-bold text-center transition-all min-h-[68px] ${
                    grade === g
                      ? 'border-[#5146E5] bg-[#5146E5] text-white'
                      : 'border-[#20243A]/12 bg-[#FAFAF7] text-[#20243A] hover:bg-white'
                  }`}
                >
                  <div className="text-lg tabular-nums">{g}</div>
                  <div className="text-xs opacity-80">{lang === 'hi' ? 'कक्षा' : 'Class'}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Student Details */}
        {step === 4 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold font-display text-[#20243A]">
                {lang === 'hi' ? 'आपका नाम क्या है?' : 'Confirm your explorer name'}
              </h2>
              <p className="mt-1 text-sm text-[#777B8C]">
                {lang === 'hi' ? 'हम आपको इसी नाम से बुलाएँगे।' : 'This appears on your adventure map and class leaderboard.'}
              </p>
            </div>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-4 py-3.5 text-base font-medium focus:outline-none focus:border-[#5146E5] focus:bg-white"
              placeholder="Enter your name"
            />
          </div>
        )}

        {/* Step 5: Learning Interests */}
        {step === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold font-display text-[#20243A]">
                {lang === 'hi' ? 'आपको कौन से विषय पसंद हैं?' : 'What excites you most?'}
              </h2>
              <p className="mt-1 text-sm text-[#777B8C]">
                {lang === 'hi' ? 'एक या अधिक विषय चुनें।' : 'Pick one or more favourite subjects.'}
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {INTEREST_OPTIONS.map((item) => {
                const active = interests.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleInterest(item.key)}
                    className={`flex items-center justify-between p-4 rounded-2xl border text-left transition-all min-h-[56px] ${
                      active
                        ? 'border-[#5146E5] bg-[#5146E5]/8 text-[#5146E5]'
                        : 'border-[#20243A]/12 bg-[#FAFAF7] text-[#20243A]'
                    }`}
                  >
                    <span className="text-sm font-semibold">
                      {lang === 'hi' ? item.labelHi : item.labelEn}
                    </span>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 6: Initial Assessment */}
        {step === 6 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold font-display text-[#20243A]">
                {lang === 'hi' ? 'छोटी सी शुरुआत जाँच (3 प्रश्न)' : 'Quick Warm-Up Check (3 Questions)'}
              </h2>
              <p className="mt-1 text-sm text-[#777B8C]">
                {lang === 'hi'
                  ? 'इससे हमें आपके लिए सही पाठ चुनने में मदद मिलेगी।'
                  : 'No pressure—this helps GyaanQuest pick the best starting path for you.'}
              </p>
            </div>
            <div className="space-y-5">
              {assessmentQuestions.map((aq, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-[#FAFAF7] border border-[#20243A]/10 space-y-3">
                  <p className="text-sm font-semibold text-[#20243A]">
                    {lang === 'hi' ? aq.qHi : aq.qEn}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {aq.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setAnswers((prev) => {
                            const next = [...prev];
                            next[idx] = opt;
                            return next;
                          })
                        }
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition-colors min-h-[42px] ${
                          answers[idx] === opt
                            ? 'border-[#5146E5] bg-[#5146E5] text-white'
                            : 'border-[#20243A]/12 bg-white text-[#20243A] hover:border-[#5146E5]/50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Step 7: Personalized Welcome */}
        {step === 7 && completedUser && (
          <div className="space-y-6 text-center">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-[#36B879]/15 text-[#36B879] flex items-center justify-center">
              <Sparkles className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-[#20243A]">
                {lang === 'hi'
                  ? `शाबाश ${completedUser.fullName}! आपका पथ तैयार है।`
                  : `All set, ${completedUser.fullName}! Your path is ready.`}
              </h2>
              <p className="mt-2 text-sm text-[#777B8C]">
                {lang === 'hi'
                  ? `कक्षा ${grade} · प्रारंभिक जाँच स्कोर: ${assessmentScore ?? 0}% · +30 XP बोनस मिला!`
                  : `Class ${grade} · Warm-up score: ${assessmentScore ?? 0}% · +30 XP welcome reward earned!`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onComplete(completedUser)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-7 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] min-h-[48px]"
            >
              <span>{lang === 'hi' ? 'मेरा डैशबोर्ड खोलें' : 'Enter Learning World'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {submitError && (
          <div className="mt-6 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
            {submitError}
          </div>
        )}

        {/* Footer Navigation for Steps 2-6 */}
        {step >= 2 && step <= 6 && (
          <div className="mt-8 pt-5 border-t border-[#20243A]/8 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#777B8C] hover:text-[#20243A] min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            {step < 6 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                disabled={step === 4 && fullName.trim().length < 2}
                className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#4338CA] disabled:opacity-50 min-h-[44px]"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishAssessment}
                disabled={submitting || answers.some((a) => !a)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#36B879] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#2E9E67] disabled:opacity-50 min-h-[44px]"
              >
                <span>{submitting ? 'Saving...' : 'Complete Setup'}</span>
                <Check className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
