import type { Lang } from './i18n';
import type { TutorMode } from '../types';

export type ConversationRole = 'user' | 'assistant';

export type ConversationProvider = 'gemini' | 'openai' | 'fallback';

export interface ConversationContextSnapshot {
  grade?: number;
  subjectContext?: string;
  chapterContext?: string;
  lessonContext?: string;
  weakTopics?: string[];
  averageAccuracy?: number;
}

export interface ConversationMessage {
  id: string;
  role: ConversationRole;
  message: string;
  mode: TutorMode;
  language: Lang;
  subjectContext?: string;
  provider?: ConversationProvider;
  model?: string;
  isFallback?: boolean;
  createdAt: string;
}

export interface ConversationSessionState {
  version: 1;
  studentId: string;
  activeMode: TutorMode;
  subjectContext: string;
  draftInput: string;
  autoSpeak: boolean;
  messages: ConversationMessage[];
  followUps: string[];
  contextSnapshot?: ConversationContextSnapshot;
  updatedAt: string;
}

export interface ServerHistoryRow {
  id: string;
  role: ConversationRole;
  message: string;
  language?: Lang;
  subject_context?: string;
  created_at?: string;
}

const STORAGE_KEY_PREFIX = 'gyaanquest_tutor_conversation_v1_';
const MAX_PERSISTED_MESSAGES = 60;

const VALID_MODES: TutorMode[] = ['explain', 'hint', 'practice', 'mistake', 'revision', 'challenge'];

export const DEFAULT_FOLLOW_UPS: Record<Lang, string[]> = {
  en: [
    "I don't understand fractions. Can you help?",
    'How do decimals work with rupees and paise?',
    'Explain photosynthesis in simple words',
  ],
  hi: [
    'मैं भिन्न (Fractions) को रोटी से कैसे समझूँ?',
    'दशमलव रुपये-पैसे से कैसे जुड़ते हैं?',
    'पौधे अपना भोजन कैसे बनाते हैं?',
  ],
};

function getStorageKey(studentId: string): string {
  const safeId = (studentId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${STORAGE_KEY_PREFIX}${safeId}`;
}

function isTutorMode(value: unknown): value is TutorMode {
  return typeof value === 'string' && VALID_MODES.includes(value as TutorMode);
}

function sanitizeMessages(rawMessages: unknown, fallbackLang: Lang): ConversationMessage[] {
  if (!Array.isArray(rawMessages)) return [];
  const cleaned: ConversationMessage[] = [];

  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ConversationMessage>;
    if (typeof obj.message !== 'string' || obj.message.trim().length === 0) continue;
    if (obj.role !== 'user' && obj.role !== 'assistant') continue;

    cleaned.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `msg-${cleaned.length}-${Date.now()}`,
      role: obj.role,
      message: obj.message,
      mode: isTutorMode(obj.mode) ? obj.mode : 'explain',
      language: obj.language === 'hi' ? 'hi' : fallbackLang,
      subjectContext: typeof obj.subjectContext === 'string' ? obj.subjectContext : undefined,
      provider:
        obj.provider === 'gemini' || obj.provider === 'openai' || obj.provider === 'fallback'
          ? obj.provider
          : undefined,
      model: typeof obj.model === 'string' ? obj.model : undefined,
      isFallback: typeof obj.isFallback === 'boolean' ? obj.isFallback : undefined,
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : new Date().toISOString(),
    });
  }

  return cleaned.slice(-MAX_PERSISTED_MESSAGES);
}

export function getDefaultConversationState(
  studentId: string,
  lang: Lang
): ConversationSessionState {
  return {
    version: 1,
    studentId,
    activeMode: 'explain',
    subjectContext: 'Mathematics',
    draftInput: '',
    autoSpeak: false,
    messages: [],
    followUps: [...DEFAULT_FOLLOW_UPS[lang]],
    updatedAt: new Date().toISOString(),
  };
}

export function loadConversationState(
  studentId: string,
  lang: Lang
): ConversationSessionState {
  const fallback = getDefaultConversationState(studentId, lang);
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(getStorageKey(studentId));
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<ConversationSessionState>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const followUps =
      Array.isArray(parsed.followUps) && parsed.followUps.every((f) => typeof f === 'string')
        ? parsed.followUps.slice(0, 6)
        : fallback.followUps;

    return {
      version: 1,
      studentId,
      activeMode: isTutorMode(parsed.activeMode) ? parsed.activeMode : 'explain',
      subjectContext:
        typeof parsed.subjectContext === 'string' && parsed.subjectContext.trim()
          ? parsed.subjectContext
          : 'Mathematics',
      draftInput: typeof parsed.draftInput === 'string' ? parsed.draftInput : '',
      autoSpeak: Boolean(parsed.autoSpeak),
      messages: sanitizeMessages(parsed.messages, lang),
      followUps: followUps.length > 0 ? followUps : fallback.followUps,
      contextSnapshot:
        parsed.contextSnapshot && typeof parsed.contextSnapshot === 'object'
          ? parsed.contextSnapshot
          : undefined,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return fallback;
  }
}

export function saveConversationState(state: ConversationSessionState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const trimmed: ConversationSessionState = {
      ...state,
      version: 1,
      messages: state.messages.slice(-MAX_PERSISTED_MESSAGES),
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(getStorageKey(state.studentId), JSON.stringify(trimmed));
  } catch {
    // Gracefully ignore storage quota / privacy mode restrictions
  }
}

export function clearConversationState(studentId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getStorageKey(studentId));
  } catch {
    // ignore
  }
}

export function mergeServerConversationHistory(
  localMessages: ConversationMessage[],
  serverRows: ServerHistoryRow[],
  defaultMode: TutorMode = 'explain',
  defaultLang: Lang = 'en'
): ConversationMessage[] {
  if (!Array.isArray(serverRows) || serverRows.length === 0) {
    return localMessages.slice(-MAX_PERSISTED_MESSAGES);
  }

  const localById = new Map(localMessages.map((m) => [m.id, m]));
  const localBySignature = new Map(
    localMessages.map((m) => [`${m.role}::${m.message.trim()}`, m])
  );

  const merged: ConversationMessage[] = serverRows.map((row) => {
    const matched =
      localById.get(row.id) || localBySignature.get(`${row.role}::${row.message.trim()}`);
    return {
      id: row.id,
      role: row.role,
      message: row.message,
      mode: matched?.mode ?? defaultMode,
      language: row.language === 'hi' ? 'hi' : matched?.language ?? defaultLang,
      subjectContext: row.subject_context || matched?.subjectContext,
      provider: matched?.provider,
      model: matched?.model,
      isFallback: matched?.isFallback,
      createdAt: row.created_at || matched?.createdAt || new Date().toISOString(),
    };
  });

  // Preserve any newer local-only messages not yet present in serverRows
  const serverSignatures = new Set(merged.map((m) => `${m.role}::${m.message.trim()}`));
  for (const localMsg of localMessages) {
    const sig = `${localMsg.role}::${localMsg.message.trim()}`;
    if (!serverSignatures.has(sig)) {
      merged.push(localMsg);
    }
  }

  return merged.slice(-MAX_PERSISTED_MESSAGES);
}
