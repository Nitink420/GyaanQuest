import { ArrowRight, BookOpen, CheckCircle2, LogOut, Plus, RefreshCw, Sparkles, Users } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../lib/api';
import type { UserSession } from '../types';

interface TeacherOverview {
  classes: Array<{ id: string; name: string; grade: number }>;
  students: Array<{
    id: string;
    full_name: string;
    email: string;
    grade: number;
    class_id: string;
    xp: number;
    streak_days: number;
    avg_accuracy: number;
    completed_lessons: number;
  }>;
  subjectAnalytics: Array<{ id: string; name_en: string; avg_accuracy: number; attempts: number }>;
  topicGaps: Array<{ topic_key: string; avg_accuracy: number; student_count: number }>;
  assignments: Array<{
    id: string;
    title: string;
    due_date: string;
    class_name: string;
    lesson_title_en: string;
  }>;
  lessons: Array<{ id: string; title_en: string; topic_key: string }>;
}

interface StudentDetail {
  profile: UserSession;
  progress: Array<{ id: string; title_en: string; subject_name_en: string; status: string; best_accuracy: number }>;
  recommendations: Array<{ id: string; topic_key: string; tier: string; reason_en: string; accuracy_snapshot: number }>;
}

interface TeacherAIInsights {
  metrics: {
    classNames: string[];
    totalStudents: number;
    averageAccuracy: number;
    weakTopics: Array<{ topic: string; avgAccuracy: number; studentsCount: number }>;
    strugglingStudents: Array<{ name: string; avgAccuracy: number }>;
  };
  summary: string;
  provider: string;
  isFallback: boolean;
}

export const TeacherDashboard: React.FC<{ user: UserSession; onSignOut: () => void }> = ({
  user,
  onSignOut,
}) => {
  const [data, setData] = useState<TeacherOverview | null>(null);
  const [aiInsights, setAiInsights] = useState<TeacherAIInsights | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentDetail | null>(null);
  const [assignTitle, setAssignTitle] = useState('');
  const [assignClassId, setAssignClassId] = useState('');
  const [assignLessonId, setAssignLessonId] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  const loadAIInsights = async () => {
    setLoadingInsights(true);
    try {
      const res = await apiFetch<TeacherAIInsights>('/api/teacher/ai-insights');
      setAiInsights(res);
    } catch {
      // ignore gracefully
    } finally {
      setLoadingInsights(false);
    }
  };

  const loadOverview = async () => {
    setError(null);
    try {
      const res = await apiFetch<TeacherOverview>('/api/teacher/overview');
      setData(res);
      if (res.classes[0] && !assignClassId) setAssignClassId(res.classes[0].id);
      if (res.lessons[0] && !assignLessonId) setAssignLessonId(res.lessons[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load classroom analytics.');
    }
  };

  useEffect(() => {
    loadOverview();
    loadAIInsights();
  }, []);

  const openStudent = async (studentId: string) => {
    setError(null);
    try {
      const detail = await apiFetch<StudentDetail>(`/api/teacher/students/${studentId}`);
      setSelectedStudent(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load student details.');
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTitle.trim()) return;
    setSavingAssign(true);
    setAssignError(null);
    try {
      await apiFetch('/api/teacher/assignments', {
        method: 'POST',
        body: JSON.stringify({
          classId: assignClassId,
          lessonId: assignLessonId,
          title: assignTitle.trim(),
        }),
      });
      setAssignTitle('');
      await loadOverview();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Unable to create assignment.');
    } finally {
      setSavingAssign(false);
    }
  };

  const avgClassAcc =
    data && data.students.length > 0
      ? Math.round(data.students.reduce((acc, s) => acc + s.avg_accuracy, 0) / data.students.length)
      : 0;

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#20243A]">
      <header className="border-b border-[#20243A]/8 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-xl font-extrabold font-display text-[#5146E5] whitespace-nowrap shrink-0">
            GyaanQuest
          </div>
          <div className="text-sm font-semibold text-[#777B8C] hidden sm:block">
            Teacher Workspace · {user.fullName}
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/12 px-4 py-2 text-xs font-semibold hover:bg-[#FAFAF7]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-sm text-red-700">
            <span className="font-semibold">{error}</span>
            <button
              type="button"
              onClick={loadOverview}
              className="rounded-xl bg-white border border-red-200 px-3.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}
        {!data ? (
          !error && (
            <div className="p-12 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
              Loading classroom analytics...
            </div>
          )
        ) : (
          <>
            {/* Top Summary Metrics */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Assigned Classes', value: data.classes.length, icon: <BookOpen className="w-5 h-5 text-[#5146E5]" /> },
                { label: 'Total Students', value: data.students.length, icon: <Users className="w-5 h-5 text-[#36B879]" /> },
                { label: 'Average Quiz Accuracy', value: `${avgClassAcc}%`, icon: <CheckCircle2 className="w-5 h-5 text-[#8065F5]" /> },
                { label: 'Active Assignments', value: data.assignments.length, icon: <Plus className="w-5 h-5 text-[#D97706]" /> },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl bg-white border border-[#20243A]/10 p-5 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#777B8C]">{stat.label}</div>
                    <div className="text-2xl font-extrabold font-display text-[#20243A] tabular-nums mt-1">
                      {stat.value}
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#FAFAF7] flex items-center justify-center">
                    {stat.icon}
                  </div>
                </div>
              ))}
            </div>

            {/* AI Classroom Insights */}
            <section className="rounded-3xl bg-white border border-[#5146E5]/20 p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#5146E5]/10 text-[#5146E5] flex items-center justify-center">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold font-display text-[#20243A]">
                      AI Classroom Insights & Interventions
                    </h2>
                    <p className="text-xs text-[#777B8C]">
                      Grounded in live student accuracy ·{' '}
                      {aiInsights
                        ? aiInsights.isFallback
                          ? 'Rule-Based Analytics Mode (Fallback)'
                          : `Synthesized by ${aiInsights.provider.toUpperCase()}`
                        : 'Loading...'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loadingInsights}
                  onClick={loadAIInsights}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/12 bg-[#FAFAF7] px-3.5 py-2 text-xs font-semibold text-[#20243A] hover:border-[#5146E5] whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingInsights ? 'animate-spin' : ''}`} />
                  <span>{loadingInsights ? 'Refreshing...' : 'Refresh Insights'}</span>
                </button>
              </div>

              {aiInsights && (
                <div className="grid lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-8 rounded-2xl bg-[#FAFAF7] border border-[#20243A]/8 p-4 text-sm text-[#20243A] leading-relaxed whitespace-pre-line">
                    {aiInsights.summary}
                  </div>
                  <div className="lg:col-span-4 space-y-2.5">
                    <div className="p-3.5 rounded-2xl bg-[#FFC857]/16 border border-[#FFC857]/40 text-xs">
                      <div className="font-bold text-[#9A6700] mb-1">Weak Topics Flagged</div>
                      {aiInsights.metrics.weakTopics.length === 0 ? (
                        <div className="text-[#20243A]">All monitored topics are above 75%.</div>
                      ) : (
                        aiInsights.metrics.weakTopics.map((w) => (
                          <div key={w.topic} className="flex justify-between tabular-nums text-[#20243A]">
                            <span>{w.topic}</span>
                            <span className="font-mono font-bold">{w.avgAccuracy}%</span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#FAFAF7] border border-[#20243A]/10 text-xs">
                      <div className="font-bold text-[#20243A] mb-1">Needs Individual Support (&lt; 68%)</div>
                      {aiInsights.metrics.strugglingStudents.length === 0 ? (
                        <div className="text-[#777B8C]">No students below 68% right now.</div>
                      ) : (
                        aiInsights.metrics.strugglingStudents.map((s) => (
                          <div key={s.name} className="flex justify-between tabular-nums text-[#20243A]">
                            <span>{s.name}</span>
                            <span className="font-mono font-bold text-red-600">{s.avgAccuracy}%</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Subject Analytics Chart + Topic Learning Gaps */}
            <div className="grid lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <h2 className="text-lg font-bold font-display">Subject-wise Quiz Accuracy (%)</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.subjectAnalytics}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis dataKey="name_en" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="avg_accuracy" fill="#5146E5" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="lg:col-span-5 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <h2 className="text-lg font-bold font-display">Topic-wise Learning Gaps</h2>
                <div className="space-y-3">
                  {data.topicGaps.map((gap) => (
                    <div
                      key={gap.topic_key}
                      className="p-3.5 rounded-2xl bg-[#FAFAF7] border border-[#20243A]/8 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-sm font-bold text-[#20243A]">{gap.topic_key}</div>
                        <div className="text-xs text-[#777B8C] tabular-nums">
                          {gap.student_count} student(s) assessed
                        </div>
                      </div>
                      <span
                        className={`text-sm font-mono font-bold tabular-nums ${
                          gap.avg_accuracy < 60
                            ? 'text-red-600'
                            : gap.avg_accuracy <= 80
                              ? 'text-[#D97706]'
                              : 'text-[#36B879]'
                        }`}
                      >
                        {Math.round(gap.avg_accuracy)}%
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Student Performance Table + Create Assignment */}
            <div className="grid lg:grid-cols-12 gap-6">
              <section className="lg:col-span-8 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4 overflow-x-auto">
                <h2 className="text-lg font-bold font-display">Student Performance (Click to Inspect)</h2>
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#20243A]/10 text-xs text-[#777B8C]">
                      <th className="py-2.5 pr-4">Student</th>
                      <th className="py-2.5 px-3">Class</th>
                      <th className="py-2.5 px-3 text-right">XP</th>
                      <th className="py-2.5 px-3 text-right">Completed</th>
                      <th className="py-2.5 pl-3 text-right">Avg Accuracy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#20243A]/8">
                    {data.students.map((st) => (
                      <tr
                        key={st.id}
                        onClick={() => openStudent(st.id)}
                        className="hover:bg-[#FAFAF7] cursor-pointer transition-colors"
                      >
                        <td className="py-3 pr-4 font-semibold text-[#20243A]">{st.full_name}</td>
                        <td className="py-3 px-3 text-[#777B8C]">Class {st.grade}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5146E5] font-bold">
                          {st.xp}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{st.completed_lessons}</td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums font-bold">
                          {Math.round(st.avg_accuracy)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="lg:col-span-4 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <h2 className="text-lg font-bold font-display">Create Assignment</h2>
                <form onSubmit={handleCreateAssignment} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={assignTitle}
                    onChange={(e) => setAssignTitle(e.target.value)}
                    placeholder="e.g. Fractions Practice Quest"
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                  />
                  <select
                    value={assignClassId}
                    onChange={(e) => setAssignClassId(e.target.value)}
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                  >
                    {data.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={assignLessonId}
                    onChange={(e) => setAssignLessonId(e.target.value)}
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                  >
                    {data.lessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title_en}
                      </option>
                    ))}
                  </select>
                  {assignError && (
                    <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                      {assignError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={savingAssign}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5146E5] py-2.5 text-sm font-bold text-white hover:bg-[#4338CA]"
                  >
                    <span>{savingAssign ? 'Assigning...' : 'Assign to Class'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="pt-3 border-t border-[#20243A]/8 space-y-2">
                  <div className="text-xs font-bold text-[#777B8C]">Recent Assignments</div>
                  {data.assignments.slice(0, 4).map((a) => (
                    <div key={a.id} className="text-xs p-2.5 rounded-xl bg-[#FAFAF7]">
                      <div className="font-bold text-[#20243A]">{a.title}</div>
                      <div className="text-[#777B8C]">
                        {a.class_name} · Due {a.due_date}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}

        {/* Student Drilldown Modal */}
        {selectedStudent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-xl rounded-3xl bg-white p-6 sm:p-8 shadow-xl space-y-5 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xl font-bold font-display text-[#20243A]">
                    {selectedStudent.profile.fullName}
                  </h3>
                  <p className="text-xs text-[#777B8C]">
                    Class {selectedStudent.profile.studentProfile?.grade} ·{' '}
                    {selectedStudent.profile.studentProfile?.xp} XP
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="rounded-xl border border-[#20243A]/15 px-3 py-1.5 text-xs font-semibold"
                >
                  Close
                </button>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#777B8C]">Lesson Progress</h4>
                {selectedStudent.progress.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#FAFAF7] text-sm"
                  >
                    <span>
                      {p.subject_name_en} · {p.title_en}
                    </span>
                    <span className="font-mono font-bold tabular-nums">{Math.round(p.best_accuracy)}%</span>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#777B8C]">Adaptive Recommendations</h4>
                {selectedStudent.recommendations.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl border border-[#20243A]/10 text-xs">
                    <span className="font-bold text-[#5146E5] capitalize">{r.tier}</span> · {r.topic_key} —{' '}
                    {r.reason_en}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
