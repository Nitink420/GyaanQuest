import { Mic, MicOff, RotateCcw, Send, Sparkles, Volume2, VolumeX, WifiOff } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { apiFetch } from '../lib/api';
import {
  clearConversationState,
  DEFAULT_FOLLOW_UPS,
  loadConversationState,
  mergeServerConversationHistory,
  saveConversationState,
  type ConversationMessage,
  type ServerHistoryRow,
} from '../lib/conversation';
import { t, type Lang } from '../lib/i18n';
import type { PersonalizedLearningProfile, TutorMode, UserSession } from '../types';
import { SafeImage } from './SafeImage';

interface GyaanMitraTutorProps {
  studentId?: string;
  lang: Lang;
  grade: number;
  studentName: string;
  learningProfile?: PersonalizedLearningProfile;
  initialPrompt?: {
    question: string;
    mode: TutorMode;
    subject?: string;
    nonce: number;
  } | null;
  onLanguageChange: (l: Lang) => void;
  onUserUpdated: (u: UserSession) => void;
}

const TUTOR_MODES: Array<{ id: TutorMode; labelEn: string; labelHi: string }> = [
  { id: 'explain', labelEn: 'Explain to Me', labelHi: 'सरल व्याख्या' },
  { id: 'hint', labelEn: 'Give Me a Hint', labelHi: 'हिंट दें' },
  { id: 'practice', labelEn: 'Practice Questions', labelHi: 'अभ्यास प्रश्न' },
  { id: 'mistake', labelEn: 'Explain My Mistake', labelHi: 'गलती समझाएँ' },
  { id: 'revision', labelEn: 'Quick Revision', labelHi: 'त्वरित दोहराव' },
  { id: 'challenge', labelEn: 'Challenge Me', labelHi: 'चुनौती दें' },
];

const SUBJECT_CONTEXTS = [
  'Mathematics',
  'Science',
  'English',
  'Social Science',
  'Hindi',
  'General Studies',
];

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const GyaanMitraTutor: React.FC<GyaanMitraTutorProps> = ({
  studentId = 'default-student',
  lang,
  grade,
  studentName,
  learningProfile,
  initialPrompt,
  onLanguageChange,
  onUserUpdated,
}) => {
  const isOnline = useOnlineStatus();
  const initialSaved = useRef(loadConversationState(studentId, lang));

  const [messages, setMessages] = useState<ConversationMessage[]>(initialSaved.current.messages);
  const [input, setInput] = useState(initialSaved.current.draftInput);
  const [mode, setMode] = useState<TutorMode>(initialSaved.current.activeMode);
  const [subjectContext, setSubjectContext] = useState<string>(initialSaved.current.subjectContext);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('gemini-4-hydrogen');
  const [aiStatus, setAiStatus] = useState<{
    provider: string;
    providerLabel?: string;
    sdk?: string;
    model: string;
    configured: boolean;
    availableModels?: Array<{ id: string; label: string; provider?: string; description?: string }>;
  } | null>(null);

  // Voice Tutor state (browser Web Speech API)
  const [autoSpeak, setAutoSpeak] = useState(initialSaved.current.autoSpeak);
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const lastNonceRef = useRef<number | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [followUps, setFollowUps] = useState<string[]>(initialSaved.current.followUps);
  const endRef = useRef<HTMLDivElement>(null);

  // Persist conversation state cleanly to localStorage whenever relevant state updates
  useEffect(() => {
    saveConversationState({
      version: 1,
      studentId,
      activeMode: mode,
      subjectContext,
      draftInput: input,
      autoSpeak,
      messages,
      followUps,
      contextSnapshot: {
        grade,
        subjectContext,
        weakTopics: learningProfile?.learningGaps.map((g) => g.topicKey),
        averageAccuracy: learningProfile?.overallAccuracy,
      },
      updatedAt: new Date().toISOString(),
    });
  }, [studentId, mode, subjectContext, input, autoSpeak, messages, followUps, grade, learningProfile]);

  useEffect(() => {
    if (!isOnline) return;
    apiFetch<{ messages: ServerHistoryRow[] }>('/api/tutor/history')
      .then((res) => {
        if (res.messages.length > 0) {
          setMessages((prev) => mergeServerConversationHistory(prev, res.messages, mode, lang));
        }
      })
      .catch(() => {});
    apiFetch<{
      provider: string;
      providerLabel?: string;
      sdk?: string;
      model: string;
      configured: boolean;
      availableModels?: Array<{ id: string; label: string; provider?: string; description?: string }>;
    }>('/api/ai/status')
      .then((status) => {
        setAiStatus(status);
        if (status.model && status.model.startsWith('gemini-')) {
          setSelectedModel(status.model);
        }
      })
      .catch(() => {});
  }, [isOnline]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      if (ttsSupported) window.speechSynthesis.cancel();
      recognitionRef.current?.stop();
    };
  }, [ttsSupported]);

  const speakText = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    if (speakingMsgId === msgId) {
      setSpeakingMsgId(null);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.rate = 0.96;
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const toggleVoiceInput = () => {
    if (!speechSupported || !isOnline || sending) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition }).webkitSpeechRecognition;

    if (!SpeechCtor) return;
    const rec = new SpeechCtor();
    rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
      setError(
        lang === 'hi'
          ? 'माइक्रोफ़ोन अभी शुरू नहीं हो सका। कृपया टाइप करके पूछें।'
          : 'Voice input could not start right now. Please type your question.'
      );
    }
  };

  const sendQuestion = async (
    textToSend: string,
    overrideMode?: TutorMode,
    overrideSubject?: string
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending || !isOnline) return;
    const activeMode = overrideMode || mode;
    const activeSub = overrideSubject || subjectContext;

    setError(null);
    setInput('');

    const userMsg: ConversationMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      message: trimmed,
      mode: activeMode,
      language: lang,
      subjectContext: activeSub,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await apiFetch<{
        reply: string;
        provider: 'gemini' | 'openai' | 'fallback';
        model?: string;
        isFallback: boolean;
        mode: TutorMode;
        suggestedFollowUps: string[];
        profile: UserSession;
      }>('/api/tutor/chat', {
        method: 'POST',
        body: JSON.stringify({
          question: trimmed,
          language: lang,
          mode: activeMode,
          subjectContext: activeSub,
          model: selectedModel,
        }),
      });

      const assistantId = `a-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          message: res.reply,
          provider: res.provider,
          model: res.model,
          isFallback: res.isFallback,
          mode: res.mode,
          language: lang,
          subjectContext: activeSub,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (res.suggestedFollowUps?.length) {
        setFollowUps(res.suggestedFollowUps);
      }
      if (res.profile) {
        onUserUpdated(res.profile);
      }
      if (autoSpeak && ttsSupported) {
        speakText(assistantId, res.reply);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach GyaanMitra right now.');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.nonce !== lastNonceRef.current && isOnline) {
      lastNonceRef.current = initialPrompt.nonce;
      setMode(initialPrompt.mode);
      if (initialPrompt.subject) setSubjectContext(initialPrompt.subject);
      sendQuestion(initialPrompt.question, initialPrompt.mode, initialPrompt.subject);
    }
  }, [initialPrompt, isOnline]);

  return (
    <div className="max-w-4xl mx-auto rounded-3xl bg-white border border-[#20243A]/10 overflow-hidden shadow-sm flex flex-col min-h-[640px]">
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-[#20243A]/8 flex flex-wrap items-center justify-between gap-4 bg-[#FAFAF7]">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl overflow-hidden border border-[#20243A]/10 shrink-0 bg-white">
            <SafeImage
              src="/src/assets/images/mascot_gyaanmitra_1795416849468.jpg"
              alt="GyaanMitra Owl Mascot"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-lg font-extrabold font-display text-[#20243A]">
              GyaanMitra · AI Learning Companion
            </h1>
            <p className="text-xs text-[#777B8C]">
              Class {grade} Guide ·{' '}
              {aiStatus
                ? aiStatus.configured
                  ? `Live AI (${aiStatus.providerLabel || aiStatus.provider.toUpperCase()} · ${selectedModel})`
                  : 'Study Guide Mode (Fallback)'
                : 'Contextual AI Tutor'}
              {learningProfile && learningProfile.learningGaps.length > 0
                ? ` · Focus: ${learningProfile.learningGaps.map((g) => g.topicKey).slice(0, 2).join(', ')}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearConversationState(studentId);
                setMessages([]);
                setFollowUps([...DEFAULT_FOLLOW_UPS[lang]]);
              }}
              title={lang === 'hi' ? 'चैट साफ़ करें' : 'Clear local chat'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#20243A]/12 bg-white text-xs font-semibold text-[#777B8C] hover:text-[#20243A] whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'साफ़ करें' : 'Clear'}</span>
            </button>
          )}

          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) window.speechSynthesis.cancel();
                setAutoSpeak((s) => !s);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                autoSpeak
                  ? 'border-[#5146E5] bg-[#5146E5]/10 text-[#5146E5]'
                  : 'border-[#20243A]/12 bg-white text-[#777B8C]'
              }`}
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{t(lang, 'autoSpeak')}</span>
            </button>
          )}

          <div className="flex items-center p-1 rounded-xl bg-white border border-[#20243A]/10">
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                lang === 'en' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('hi')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                lang === 'hi' ? 'bg-[#5146E5] text-white' : 'text-[#777B8C]'
              }`}
            >
              हिन्दी
            </button>
          </div>
        </div>
      </div>

      {/* Mode Selector + Subject Context Bar */}
      <div className="px-5 py-3 border-b border-[#20243A]/8 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {TUTOR_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                mode === m.id
                  ? 'border-[#5146E5] bg-[#5146E5] text-white'
                  : 'border-[#20243A]/10 bg-[#FAFAF7] text-[#20243A] hover:border-[#5146E5]/50'
              }`}
            >
              {lang === 'hi' ? m.labelHi : m.labelEn}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Gemini Model"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="rounded-xl border border-[#20243A]/12 bg-[#FAFAF7] px-3 py-1.5 text-xs font-semibold text-[#20243A]"
          >
            {(aiStatus?.availableModels && aiStatus.availableModels.length > 0
              ? aiStatus.availableModels
              : [
                  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Smart)' },
                  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Fast)' },
                ]
            ).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Subject Context"
            value={subjectContext}
            onChange={(e) => setSubjectContext(e.target.value)}
            className="rounded-xl border border-[#20243A]/12 bg-[#FAFAF7] px-3 py-1.5 text-xs font-semibold text-[#20243A]"
          >
            {SUBJECT_CONTEXTS.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Offline Notice */}
      {!isOnline && (
        <div className="m-4 rounded-2xl bg-[#FFC857]/20 border border-[#FFC857]/50 p-4 flex items-center gap-3 text-sm font-medium text-[#20243A]">
          <WifiOff className="w-5 h-5 text-[#B45309] shrink-0" />
          <span>{t(lang, 'tutorOfflineNotice')}</span>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 p-5 sm:p-6 space-y-4 overflow-y-auto max-h-[420px]">
        {messages.length === 0 && (
          <div className="rounded-2xl bg-[#FAFAF7] border border-[#20243A]/8 p-5 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5146E5]">
              <Sparkles className="w-4 h-4" />
              <span>Namaste {studentName.split(' ')[0]}!</span>
            </div>
            <p className="text-sm text-[#20243A] leading-relaxed">
              {lang === 'hi'
                ? 'मैं ज्ञानमित्र हूँ! ऊपर से अपना मोड चुनें—जैसे सरल व्याख्या, हिंट, अभ्यास प्रश्न या गलती समझें। मैं आपकी कक्षा और प्रगति के अनुसार भारतीय उदाहरणों से मदद करूँगा।'
                : `I'm GyaanMitra! Pick a mode above—Explain, Hint, Practice Questions, Mistake Review, Quick Revision, or Challenge Me—and I'll guide you at your Class ${grade} pace with everyday Indian examples.`}
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-[#5146E5] text-white'
                  : 'bg-[#FAFAF7] border border-[#20243A]/10 text-[#20243A]'
              }`}
            >
              {m.message}
              {m.role === 'assistant' && (
                <div className="mt-2 pt-1.5 border-t border-[#20243A]/8 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777B8C]">
                  <span>
                    {m.provider === 'fallback'
                      ? t(lang, 'fallbackIndicator')
                      : m.provider === 'gemini'
                        ? `GoogleGenAI · ${m.model || 'gemini-4-hydrogen'}`
                        : `GyaanMitra (${(m.provider || 'ai').toUpperCase()})`}
                  </span>
                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => speakText(m.id, m.message)}
                      className="inline-flex items-center gap-1 font-semibold text-[#5146E5] hover:underline"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>{speakingMsgId === m.id ? t(lang, 'stopAudio') : t(lang, 'listenReply')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-[#FAFAF7] border border-[#20243A]/10 px-4 py-3 text-xs font-semibold text-[#777B8C]">
              GyaanMitra is thinking...
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Suggested Questions & Input */}
      <div className="p-4 sm:p-5 border-t border-[#20243A]/8 bg-[#FAFAF7] space-y-3">
        <div className="flex flex-wrap gap-2">
          {followUps.map((q) => (
            <button
              key={q}
              type="button"
              disabled={!isOnline || sending}
              onClick={() => sendQuestion(q)}
              className="rounded-xl border border-[#20243A]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#20243A] hover:border-[#5146E5] hover:text-[#5146E5] transition-colors disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!isOnline || sending}
            placeholder={t(lang, 'askTutorPlaceholder')}
            className="flex-1 rounded-xl border border-[#20243A]/15 bg-white px-4 py-3 text-sm focus:outline-none focus:border-[#5146E5] disabled:opacity-50"
          />

          {speechSupported && (
            <button
              type="button"
              disabled={!isOnline || sending}
              onClick={toggleVoiceInput}
              title={isListening ? t(lang, 'listeningMic') : t(lang, 'speakMic')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-3 text-xs font-bold min-h-[46px] whitespace-nowrap disabled:opacity-50 ${
                isListening
                  ? 'border-red-400 bg-red-50 text-red-700'
                  : 'border-[#20243A]/15 bg-white text-[#20243A] hover:border-[#5146E5]'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {isListening ? t(lang, 'listeningMic') : t(lang, 'speakMic')}
              </span>
            </button>
          )}

          <button
            type="submit"
            disabled={!isOnline || sending || input.trim().length < 2}
            className="inline-flex items-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3 text-sm font-bold text-white hover:bg-[#4338CA] disabled:opacity-50 min-h-[46px] whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>{t(lang, 'send')}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
