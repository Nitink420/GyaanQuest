const DB_NAME = 'gyaanquest_offline_v1';
const DB_VERSION = 1;

export interface OfflineLessonBundle {
  lesson: {
    id: string;
    subject_id: string;
    subject_name_en: string;
    subject_name_hi: string;
    chapter_title_en: string;
    chapter_title_hi: string;
    title_en: string;
    title_hi: string;
    topic_key: string;
    difficulty: string;
    duration_min: number;
    xp_reward: number;
    content: {
      image?: string;
      simulationType?: string;
      sections: Array<{
        heading_en: string;
        heading_hi: string;
        body_en: string;
        body_hi: string;
        example_en: string;
        example_hi: string;
      }>;
      checkpoint?: {
        question_en: string;
        question_hi: string;
        options_en: string[];
        options_hi: string[];
        correctIndex: number;
        hint_en: string;
        hint_hi: string;
      };
    };
  };
  questions: Array<{
    id: string;
    lessonId: string;
    qType: 'mcq' | 'true_false' | 'fill_blank' | 'match';
    promptEn: string;
    promptHi: string;
    options: unknown;
    correctAnswer: unknown;
    explanationEn: string;
    explanationHi: string;
    sortOrder: number;
  }>;
  downloadedAt: string;
}

export interface PendingSyncItem {
  id: string;
  studentId: string;
  type: 'lesson_complete' | 'quiz_submit';
  lessonId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('lessons')) {
        db.createObjectStore('lessons', { keyPath: 'lesson.id' });
      }
      if (!db.objectStoreNames.contains('sync_queue')) {
        db.createObjectStore('sync_queue', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineLesson(bundle: OfflineLessonBundle): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessons', 'readwrite');
    tx.objectStore('lessons').put(bundle);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineLesson(lessonId: string): Promise<OfflineLessonBundle | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessons', 'readonly');
    const req = tx.objectStore('lessons').get(lessonId);
    req.onsuccess = () => resolve((req.result as OfflineLessonBundle) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function listOfflineLessons(): Promise<OfflineLessonBundle[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessons', 'readonly');
    const req = tx.objectStore('lessons').getAll();
    req.onsuccess = () => resolve((req.result as OfflineLessonBundle[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineLesson(lessonId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessons', 'readwrite');
    tx.objectStore('lessons').delete(lessonId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueOfflineSync(item: PendingSyncItem): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sync_queue', 'readwrite');
    tx.objectStore('sync_queue').put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingSyncItems(studentId: string): Promise<PendingSyncItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sync_queue', 'readonly');
    const req = tx.objectStore('sync_queue').getAll();
    req.onsuccess = () => {
      const all = (req.result as PendingSyncItem[]) || [];
      resolve(all.filter((i) => i.studentId === studentId));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSyncItem(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sync_queue', 'readwrite');
    tx.objectStore('sync_queue').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveDashboardSnapshot(studentId: string, data: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readwrite');
    tx.objectStore('snapshots').put({ key: `dash:${studentId}`, data, savedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getDashboardSnapshot<T>(studentId: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', 'readonly');
    const req = tx.objectStore('snapshots').get(`dash:${studentId}`);
    req.onsuccess = () => resolve((req.result?.data as T) || null);
    req.onerror = () => reject(req.error);
  });
}
