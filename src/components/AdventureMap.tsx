import { ArrowLeft, CheckCircle2, Clock, Download, Lock, Play, Sparkles } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { t, type Lang } from '../lib/i18n';
import { listOfflineLessons, saveOfflineLesson, type OfflineLessonBundle } from '../lib/offlineDb';
import type { SubjectCardData } from '../types';
import { KnowledgeDiorama3D } from './KnowledgeDiorama3D';
import { AnimatedProgressFill, MotionReveal, TiltCard3D } from './MotionUI';

interface MapLessonNode {
  id: string;
  chapter_id: string;
  title_en: string;
  title_hi: string;
  topic_key: string;
  difficulty: string;
  duration_min: number;
  xp_reward: number;
  nodeState: 'completed' | 'current' | 'locked';
  bestAccuracy: number | null;
}

interface MapChapter {
  id: string;
  title_en: string;
  title_hi: string;
  description_en: string;
  description_hi: string;
  lessons: MapLessonNode[];
}

interface AdventureMapProps {
  lang: Lang;
  subjects: SubjectCardData[];
  initialSubjectId?: string;
  onOpenLesson: (lessonId: string) => void;
  onBack: () => void;
}

export const AdventureMap: React.FC<AdventureMapProps> = ({
  lang,
  subjects,
  initialSubjectId,
  onOpenLesson,
  onBack,
}) => {
  const [selectedSubjectId, setSelectedSubjectId] = useState(
    initialSubjectId || subjects[0]?.id || 'sub-math'
  );
  const [chapters, setChapters] = useState<MapChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) || subjects[0];

  useEffect(() => {
    listOfflineLessons()
      .then((items) => setDownloadedIds(new Set(items.map((i) => i.lesson.id))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<{ chapters: MapChapter[] }>(`/api/learning/subjects/${selectedSubjectId}/map`)
      .then((res) => {
        if (!cancelled) setChapters(res.chapters);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load map');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSubjectId]);

  const handleDownloadOffline = async (lessonId: string) => {
    setDownloadingId(lessonId);
    setDownloadError(null);
    try {
      const bundle = await apiFetch<OfflineLessonBundle>(`/api/offline/lesson-bundle/${lessonId}`);
      await saveOfflineLesson(bundle);
      setDownloadedIds((prev) => new Set(prev).add(lessonId));
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Unable to save lesson offline right now.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/12 bg-white px-4 py-2 text-sm font-semibold text-[#20243A] hover:bg-[#FAFAF7] min-h-[42px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t(lang, 'navDashboard')}</span>
        </button>

        {/* Island Switcher Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white border border-[#20243A]/10">
          {subjects.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSelectedSubjectId(sub.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                sub.id === selectedSubjectId
                  ? 'bg-[#5146E5] text-white'
                  : 'text-[#777B8C] hover:text-[#20243A]'
              }`}
            >
              {lang === 'hi' ? sub.name_hi : sub.name_en}
            </button>
          ))}
        </div>
      </div>

      {/* Island Hero Banner */}
      {activeSubject && (
        <MotionReveal className="rounded-3xl bg-white border border-[#20243A]/10 overflow-hidden grid md:grid-cols-12 items-stretch shadow-sm">
          <div className="md:col-span-5 h-56 md:h-auto min-h-[220px]">
            <KnowledgeDiorama3D
              variant="island"
              lang={lang}
              accentHex={activeSubject.color_hex}
              fallbackImage={activeSubject.image_url}
              fallbackAlt={activeSubject.name_en}
              className="w-full h-full"
            />
          </div>
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-3">
            <div className="text-xs font-semibold text-[#5146E5]">
              {lang === 'hi' ? 'अभियान द्वीप' : 'Learning Island'} · {activeSubject.completedLessons}/
              {activeSubject.totalLessons} {t(lang, 'completedLessons')}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold font-display text-[#20243A]">
              {lang === 'hi' ? activeSubject.name_hi : activeSubject.name_en}
            </h1>
            <p className="text-sm text-[#777B8C]">
              {lang === 'hi' ? activeSubject.description_hi : activeSubject.description_en}
            </p>
            <div className="pt-2">
              <div className="h-2.5 w-full max-w-md rounded-full bg-[#20243A]/8 overflow-hidden">
                <AnimatedProgressFill percent={activeSubject.progressPct} color={activeSubject.color_hex || '#36B879'} />
              </div>
            </div>
          </div>
        </MotionReveal>
      )}

      {loading && (
        <div className="p-10 text-center rounded-3xl bg-white border border-[#20243A]/10 text-sm text-[#777B8C]">
          Loading island chapters...
        </div>
      )}

      {error && (
        <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error} — You can still open saved lessons from your Offline Vault.
        </div>
      )}

      {downloadError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
          {downloadError}
        </div>
      )}

      {/* Chapters & Connected Progression Path */}
      {!loading && !error && (
        <div className="space-y-8">
          {chapters.map((chapter, chIdx) => (
            <section
              key={chapter.id}
              className="rounded-3xl bg-white border border-[#20243A]/10 p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#20243A]/8">
                <div>
                  <div className="text-xs font-semibold text-[#777B8C]">
                    Chapter {chIdx + 1}
                  </div>
                  <h2 className="text-xl font-bold font-display text-[#20243A]">
                    {lang === 'hi' ? chapter.title_hi : chapter.title_en}
                  </h2>
                </div>
                <p className="text-sm text-[#777B8C]">
                  {lang === 'hi' ? chapter.description_hi : chapter.description_en}
                </p>
              </div>

              <div className="relative space-y-4">
                {chapter.lessons.map((node, idx) => {
                  const isCompleted = node.nodeState === 'completed';
                  const isCurrent = node.nodeState === 'current';
                  const isLocked = node.nodeState === 'locked';
                  const isDownloaded = downloadedIds.has(node.id);

                  return (
                    <div key={node.id} className="relative flex items-stretch gap-4">
                      {/* Node Connector Column */}
                      <div className="flex flex-col items-center pt-4">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-sm ${
                            isCompleted
                              ? 'bg-[#36B879] text-white'
                              : isCurrent
                                ? 'bg-[#5146E5] text-white ring-4 ring-[#5146E5]/15'
                                : 'bg-[#20243A]/10 text-[#777B8C]'
                          }`}
                        >
                          {isCompleted ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : isCurrent ? (
                            <Play className="w-4 h-4 fill-current" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                        </div>
                        {idx < chapter.lessons.length - 1 && (
                          <div className="w-0.5 flex-1 bg-[#20243A]/12 my-1" />
                        )}
                      </div>

                      {/* Node Content Card */}
                      <div className="flex-1">
                        <TiltCard3D maxTilt={2.2} lift={-2}>
                          <div
                            className={`rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 transition-all ${
                              isCurrent
                                ? 'border-[#5146E5]/40 bg-[#5146E5]/4 shadow-xs'
                                : 'border-[#20243A]/10 bg-[#FAFAF7] hover:bg-white'
                            }`}
                          >
                        <div className="space-y-1 min-w-[200px]">
                          <div className="flex items-center gap-2 text-xs text-[#777B8C]">
                            <span className="capitalize font-semibold text-[#5146E5]">{node.difficulty}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="w-3.5 h-3.5" /> {node.duration_min} min
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Sparkles className="w-3.5 h-3.5 text-[#D97706]" /> +{node.xp_reward} XP
                            </span>
                            {node.bestAccuracy !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#36B879] tabular-nums">
                                  Best: {Math.round(node.bestAccuracy)}%
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-[#20243A]">
                            {lang === 'hi' ? node.title_hi : node.title_en}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDownloadOffline(node.id)}
                            disabled={downloadingId === node.id || isDownloaded}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors min-h-[40px] whitespace-nowrap ${
                              isDownloaded
                                ? 'border-[#36B879]/30 bg-[#36B879]/10 text-[#1F7A4D]'
                                : 'border-[#20243A]/15 bg-white text-[#20243A] hover:bg-[#FAFAF7]'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {downloadingId === node.id
                                ? 'Saving...'
                                : isDownloaded
                                  ? t(lang, 'downloadedReady')
                                  : t(lang, 'downloadOffline')}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenLesson(node.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors min-h-[40px] whitespace-nowrap ${
                              isLocked
                                ? 'bg-white border border-[#20243A]/15 text-[#777B8C] hover:text-[#20243A]'
                                : 'bg-[#5146E5] text-white hover:bg-[#4338CA]'
                            }`}
                          >
                            <span>
                              {isCompleted ? 'Review' : isLocked ? 'Preview' : t(lang, 'startLesson')}
                            </span>
                          </button>
                        </div>
                          </div>
                        </TiltCard3D>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
