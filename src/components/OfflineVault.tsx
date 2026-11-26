import { BookOpen, HardDriveDownload, RefreshCw, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { Lang } from '../lib/i18n';
import {
  getPendingSyncItems,
  listOfflineLessons,
  removeOfflineLesson,
  type OfflineLessonBundle,
  type PendingSyncItem,
} from '../lib/offlineDb';

interface OfflineVaultProps {
  studentId: string;
  lang: Lang;
  onOpenLesson: (lessonId: string) => void;
  onSyncNow: () => Promise<void>;
  syncing: boolean;
}

export const OfflineVault: React.FC<OfflineVaultProps> = ({
  studentId,
  lang,
  onOpenLesson,
  onSyncNow,
  syncing,
}) => {
  const isOnline = useOnlineStatus();
  const [bundles, setBundles] = useState<OfflineLessonBundle[]>([]);
  const [queue, setQueue] = useState<PendingSyncItem[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const [b, q] = await Promise.all([listOfflineLessons(), getPendingSyncItems(studentId)]);
      setBundles(b);
      setQueue(q);
      setStorageError(null);
    } catch {
      setStorageError(
        lang === 'hi'
          ? 'ऑफ़लाइन स्टोरेज इस ब्राउज़र मोड में उपलब्ध नहीं है।'
          : 'Offline browser storage is unavailable in this environment.'
      );
    }
  };

  useEffect(() => {
    refresh();
  }, [studentId, syncing]);

  const handleDelete = async (lessonId: string) => {
    try {
      await removeOfflineLesson(lessonId);
      await refresh();
    } catch {
      setStorageError('Unable to remove offline lesson from storage.');
    }
  };

  return (
    <div className="space-y-6">
      {storageError && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-5 py-3 text-xs font-semibold text-amber-800">
          {storageError}
        </div>
      )}
      <section className="rounded-3xl bg-white border border-[#20243A]/10 p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold font-display text-[#20243A]">
            {lang === 'hi' ? 'ऑफ़लाइन अध्ययन तिजोरी' : 'Offline Study Vault'}
          </h1>
          <p className="text-sm text-[#777B8C]">
            {lang === 'hi'
              ? 'यहाँ सहेजे गए पाठ बिना इंटरनेट के भी खुलते हैं और क्विज़ भी काम करते हैं।'
              : 'Downloaded lessons and quizzes work completely without internet connectivity.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs font-semibold text-[#777B8C] tabular-nums">
            {queue.length} queued sync item(s)
          </div>
          <button
            type="button"
            disabled={!isOnline || queue.length === 0 || syncing}
            onClick={onSyncNow}
            className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#4338CA] disabled:opacity-45 min-h-[42px]"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </div>
      </section>

      {bundles.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#20243A]/10 p-10 text-center space-y-3">
          <HardDriveDownload className="w-10 h-10 text-[#5146E5] mx-auto opacity-80" />
          <h2 className="text-lg font-bold text-[#20243A]">
            {lang === 'hi' ? 'अभी कोई पाठ ऑफ़लाइन सेव नहीं है' : 'No lessons downloaded yet'}
          </h2>
          <p className="text-sm text-[#777B8C] max-w-md mx-auto">
            {lang === 'hi'
              ? 'अभियान मानचित्र पर जाकर किसी भी पाठ के पास "ऑफ़लाइन सेव करें" बटन दबाएँ।'
              : 'Open the Adventure Map and tap "Download Offline" on any lesson to study it without internet.'}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {bundles.map((b) => (
            <div
              key={b.lesson.id}
              className="rounded-2xl bg-white border border-[#20243A]/10 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#5146E5]">
                  {lang === 'hi' ? b.lesson.subject_name_hi : b.lesson.subject_name_en} ·{' '}
                  {b.questions.length} Qs
                </div>
                <h3 className="text-base font-bold text-[#20243A]">
                  {lang === 'hi' ? b.lesson.title_hi : b.lesson.title_en}
                </h3>
                <p className="text-xs text-[#777B8C]">
                  Saved {new Date(b.downloadedAt).toLocaleDateString()}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#20243A]/8">
                <button
                  type="button"
                  onClick={() => onOpenLesson(b.lesson.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#5146E5] px-4 py-2 text-xs font-bold text-white hover:bg-[#4338CA] min-h-[40px]"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Open Offline</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(b.lesson.id)}
                  aria-label="Remove offline lesson"
                  className="p-2.5 rounded-xl text-[#777B8C] hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
