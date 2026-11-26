import { BookOpen, LogOut, Plus, ShieldCheck, Users } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { UserSession } from '../types';

interface AdminOverview {
  schools: Array<{ id: string; name: string; district: string; state: string }>;
  subjects: Array<{ id: string; name_en: string }>;
  users: Array<{ id: string; email: string; full_name: string; role: string; is_demo: number }>;
  lessons: Array<{ id: string; title_en: string; subject_name: string; grade: number; topic_key: string; difficulty: string }>;
  auditLogs: Array<{ id: string; action: string; target_type: string; details: string; created_at: string }>;
  stats: { totalUsers: number; totalStudents: number; totalLessons: number; totalCompletions: number };
}

export const AdminDashboard: React.FC<{ user: UserSession; onSignOut: () => void }> = ({
  user,
  onSignOut,
}) => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [titleEn, setTitleEn] = useState('');
  const [topicKey, setTopicKey] = useState('');
  const [subjectId, setSubjectId] = useState('sub-math');
  const [grade, setGrade] = useState(7);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load school platform overview.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRoleChange = async (userId: string, role: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user role.');
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim() || !topicKey.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await apiFetch('/api/admin/lessons', {
        method: 'POST',
        body: JSON.stringify({ subjectId, grade, titleEn, topicKey, difficulty: 'foundational' }),
      });
      setTitleEn('');
      setTopicKey('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish lesson.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#20243A]">
      <header className="border-b border-[#20243A]/8 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-xl font-extrabold font-display text-[#5146E5]">GyaanQuest</div>
          <div className="text-sm font-semibold text-[#777B8C] hidden sm:block">
            Administrator Console · {user.fullName}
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
              onClick={load}
              className="rounded-xl bg-white border border-red-200 px-3.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}
        {!data ? (
          !error && (
            <div className="p-10 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
              Loading school platform overview...
            </div>
          )
        ) : (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Accounts', value: data.stats.totalUsers, icon: <Users className="w-5 h-5 text-[#5146E5]" /> },
                { label: 'Active Students', value: data.stats.totalStudents, icon: <ShieldCheck className="w-5 h-5 text-[#36B879]" /> },
                { label: 'Published Lessons', value: data.stats.totalLessons, icon: <BookOpen className="w-5 h-5 text-[#8065F5]" /> },
                { label: 'Lesson Completions', value: data.stats.totalCompletions, icon: <Plus className="w-5 h-5 text-[#D97706]" /> },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl bg-white border border-[#20243A]/10 p-5 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#777B8C]">{s.label}</div>
                    <div className="text-2xl font-extrabold font-display tabular-nums mt-1">{s.value}</div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#FAFAF7] flex items-center justify-center">{s.icon}</div>
                </div>
              ))}
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4 overflow-x-auto">
                <h2 className="text-lg font-bold font-display">User & Role Management</h2>
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#20243A]/10 text-xs text-[#777B8C]">
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 px-3">Email</th>
                      <th className="py-2 pl-3">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#20243A]/8">
                    {data.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3 font-semibold">{u.full_name}</td>
                        <td className="py-2.5 px-3 text-xs text-[#777B8C]">{u.email}</td>
                        <td className="py-2.5 pl-3">
                          <select
                            value={u.role}
                            disabled={u.id === user.id}
                            onChange={(e) => handleRoleChange(u.id, e.target.value)}
                            className="rounded-lg border border-[#20243A]/15 bg-[#FAFAF7] px-2.5 py-1 text-xs font-semibold"
                          >
                            <option value="student">student</option>
                            <option value="teacher">teacher</option>
                            <option value="parent">parent</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="lg:col-span-5 rounded-3xl bg-white border border-[#20243A]/10 p-6 space-y-4">
                <h2 className="text-lg font-bold font-display">Add Educational Lesson</h2>
                <form onSubmit={handleCreateLesson} className="space-y-3">
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                  >
                    {data.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name_en}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    placeholder="Lesson title"
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={topicKey}
                      onChange={(e) => setTopicKey(e.target.value)}
                      placeholder="Topic (e.g. Geometry)"
                      className="rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                    />
                    <select
                      value={grade}
                      onChange={(e) => setGrade(Number(e.target.value))}
                      className="rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3.5 py-2.5 text-sm"
                    >
                      {[6, 7, 8, 9, 10].map((g) => (
                        <option key={g} value={g}>
                          Class {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={creating}
                    className="w-full rounded-xl bg-[#5146E5] py-2.5 text-sm font-bold text-white hover:bg-[#4338CA]"
                  >
                    {creating ? 'Publishing...' : 'Publish Lesson'}
                  </button>
                </form>

                <div className="pt-3 border-t border-[#20243A]/8 space-y-2">
                  <div className="text-xs font-bold text-[#777B8C]">Recent Admin Audit Logs</div>
                  {data.auditLogs.slice(0, 4).map((log) => (
                    <div key={log.id} className="text-xs p-2.5 rounded-xl bg-[#FAFAF7]">
                      <span className="font-mono font-bold text-[#5146E5]">{log.action}</span> · {log.details}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
