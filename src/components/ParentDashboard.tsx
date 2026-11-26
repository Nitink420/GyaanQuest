import { Award, CheckCircle2, Flame, LogOut, Sparkles } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { Lang } from '../lib/i18n';
import type { UserSession } from '../types';

interface ChildReport {
  profile: UserSession;
  progress: Array<{
    id: string;
    title_en: string;
    subject_en: string;
    status: string;
    best_accuracy: number;
    updated_at: string;
  }>;
  badges: Array<{ id: string; name_en: string; description_en: string }>;
  recommendations: Array<{
    id: string;
    topic_key: string;
    tier: string;
    accuracy_snapshot: number;
    reason_en: string;
    reason_hi?: string;
  }>;
  recentXp: Array<{ id: string; amount: number; description: string; created_at: string }>;
}

interface ParentAIReport {
  report: string;
  provider: string;
  isFallback: boolean;
}

export const ParentDashboard: React.FC<{ user: UserSession; onSignOut: () => void }> = ({
  user,
  onSignOut,
}) => {
  const [children, setChildren] = useState<ChildReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>(user.preferredLanguage || 'en');
  const [aiReports, setAiReports] = useState<Record<string, ParentAIReport>>({});

  const loadParentOverview = () => {
    setLoading(true);
    setError(null);
    apiFetch<{ children: ChildReport[] }>('/api/parent/overview')
      .then((res) => setChildren(res.children))
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load your child’s progress right now.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadParentOverview();
  }, []);

  useEffect(() => {
    if (children.length === 0) return;
    let cancelled = false;
    children.forEach((child) => {
      apiFetch<ParentAIReport>(`/api/parent/ai-report/${child.profile.id}?lang=${lang}`)
        .then((rep) => {
          if (!cancelled) {
            setAiReports((prev) => ({ ...prev, [child.profile.id]: rep }));
          }
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [children, lang]);

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#20243A]">
      <header className="border-b border-[#20243A]/8 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="text-xl font-extrabold font-display text-[#5146E5] whitespace-nowrap">GyaanQuest</div>
          <div className="text-sm font-semibold text-[#777B8C] hidden sm:block">
            {lang === 'hi' ? `अभिभावक दृश्य · ${user.fullName}` : `Parent Progress View · ${user.fullName}`}
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center p-1 rounded-xl bg-[#FAFAF7] border border-[#20243A]/10">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  lang === 'en' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  lang === 'hi' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
                }`}
              >
                हिन्दी
              </button>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/12 px-4 py-2 text-xs font-semibold hover:bg-[#FAFAF7] whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'लॉग आउट' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {loading ? (
          <div className="p-10 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
            Loading your child’s learning progress...
          </div>
        ) : error ? (
          <div className="p-8 rounded-3xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-4 text-sm text-red-700">
            <span className="font-semibold">{error}</span>
            <button
              type="button"
              onClick={loadParentOverview}
              className="rounded-xl bg-white border border-red-200 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        ) : children.length === 0 ? (
          <div className="p-10 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
            No linked student profiles found yet. Contact your school administrator to link your child’s account.
          </div>
        ) : (
          children.map((child) => {
            const sp = child.profile.studentProfile;
            const strengths = child.recommendations.filter((r) => r.accuracy_snapshot >= 75);
            const attention = child.recommendations.filter((r) => r.accuracy_snapshot < 65);
            const aiRep = aiReports[child.profile.id];

            return (
              <div key={child.profile.id} className="space-y-6">
                {/* Summary Banner */}
                <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6">
                  <div>
                    <div className="text-xs font-semibold text-[#5146E5]">
                      Class {sp?.grade} · {sp?.level.name} Level
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-[#20243A] mt-1">
                      {lang === 'hi'
                        ? `${child.profile.fullName} की साप्ताहिक प्रगति`
                        : `${child.profile.fullName}’s Weekly Summary`}
                    </h1>
                    <p className="text-sm text-[#777B8C] mt-1">
                      {lang === 'hi'
                        ? 'हालिया पाठ, मज़बूत विषय और अगले उपयोगी कदम।'
                        : 'A clear look at recent lessons, strengths, and helpful next steps.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 tabular-nums">
                    <div>
                      <div className="text-xs text-[#777B8C]">Total XP</div>
                      <div className="text-2xl font-extrabold text-[#5146E5] flex items-center gap-1.5">
                        <Sparkles className="w-5 h-5" /> {sp?.xp ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#777B8C]">{lang === 'hi' ? 'लकीर' : 'Streak'}</div>
                      <div className="text-2xl font-extrabold text-[#E05A2B] flex items-center gap-1.5">
                        <Flame className="w-5 h-5" /> {sp?.streakDays ?? 1}d
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#777B8C]">{lang === 'hi' ? 'पाठ पूरे' : 'Lessons Done'}</div>
                      <div className="text-2xl font-extrabold text-[#36B879] flex items-center gap-1.5">
                        <CheckCircle2 className="w-5 h-5" /> {child.progress.length}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Weekly AI Learning Report */}
                {aiRep && (
                  <section className="rounded-3xl bg-white border border-[#5146E5]/20 p-6 space-y-2.5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-sm font-bold text-[#5146E5]">
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {lang === 'hi' ? 'साप्ताहिक AI सीखने की रिपोर्ट' : 'Weekly AI Learning Report'}
                        </span>
                      </div>
                      <span className="text-xs text-[#777B8C]">
                        {aiRep.isFallback
                          ? lang === 'hi'
                            ? 'सत्यापित सारांश मोड'
                            : 'Verified Summary Mode'
                          : `AI (${aiRep.provider.toUpperCase()})`}
                      </span>
                    </div>
                    <p className="text-sm text-[#20243A] leading-relaxed">{aiRep.report}</p>
                  </section>
                )}

                {/* Strengths vs Needs Attention */}
                <div className="grid md:grid-cols-2 gap-6">
                  <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-3">
                    <h2 className="text-lg font-bold font-display text-[#36B879]">
                      {lang === 'hi' ? 'मज़बूत विषय' : 'Subject Strengths'}
                    </h2>
                    {strengths.length === 0 ? (
                      <p className="text-sm text-[#777B8C]">Strengths will appear as quizzes are completed.</p>
                    ) : (
                      strengths.map((s) => (
                        <div key={s.id} className="p-3.5 rounded-2xl bg-[#36B879]/8 border border-[#36B879]/25">
                          <div className="text-sm font-bold text-[#20243A]">
                            {s.topic_key} ({Math.round(s.accuracy_snapshot)}%)
                          </div>
                          <p className="text-xs text-[#777B8C] mt-0.5">
                            {lang === 'hi' && s.reason_hi ? s.reason_hi : s.reason_en}
                          </p>
                        </div>
                      ))
                    )}
                  </section>

                  <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-3">
                    <h2 className="text-lg font-bold font-display text-[#D97706]">
                      {lang === 'hi' ? 'अभ्यास के लिए विषय' : 'Areas Needing Gentle Practice'}
                    </h2>
                    {attention.length === 0 ? (
                      <p className="text-sm text-[#777B8C]">Everything is on track right now!</p>
                    ) : (
                      attention.map((a) => (
                        <div key={a.id} className="p-3.5 rounded-2xl bg-[#FFC857]/16 border border-[#FFC857]/40">
                          <div className="text-sm font-bold text-[#20243A]">
                            {a.topic_key} ({Math.round(a.accuracy_snapshot)}%)
                          </div>
                          <p className="text-xs text-[#777B8C] mt-0.5">
                            {lang === 'hi' && a.reason_hi ? a.reason_hi : a.reason_en}
                          </p>
                        </div>
                      ))
                    )}
                  </section>
                </div>

                {/* Recent Activity & Badges */}
                <div className="grid md:grid-cols-2 gap-6">
                  <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-3">
                    <h2 className="text-lg font-bold font-display">
                      {lang === 'hi' ? 'हाल की गतिविधियाँ' : 'Recent Learning Activity'}
                    </h2>
                    {child.recentXp.map((x) => (
                      <div key={x.id} className="flex items-center justify-between py-2 border-b border-[#20243A]/8 text-sm">
                        <span>{x.description}</span>
                        <span className="font-mono font-bold text-[#36B879] tabular-nums">+{x.amount} XP</span>
                      </div>
                    ))}
                  </section>

                  <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-3">
                    <h2 className="text-lg font-bold font-display">
                      {lang === 'hi' ? 'अर्जित बैज' : 'Earned Achievements'}
                    </h2>
                    <div className="space-y-2.5">
                      {child.badges.map((b) => (
                        <div key={b.id} className="flex items-center gap-3 p-3 rounded-2xl bg-[#FAFAF7]">
                          <Award className="w-5 h-5 text-[#FFC857] shrink-0" />
                          <div>
                            <div className="text-sm font-bold">{b.name_en}</div>
                            <div className="text-xs text-[#777B8C]">{b.description_en}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            );
          })
        )}
      </main>
    </div>
  );
};
