import { GoogleGenAI, ThinkingLevel, type Schema } from '@google/genai';

export type AIProviderType = 'gemini' | 'openai' | 'fallback';

export interface AITextResult {
  text: string;
  provider: AIProviderType;
  model: string;
  isFallback: boolean;
}

export interface AIJsonResult<T> {
  data: T | null;
  provider: AIProviderType;
  model: string;
  isFallback: boolean;
}

const UNSAFE_INPUT_RE =
  /\b(suicide|self-harm|kill myself|weapon|bomb|explosive|porn|nude|drug abuse|cocaine|gambling|credit card|aadhaar|password)\b/i;

export function isUnsafeEducationalPrompt(text: string): boolean {
  return UNSAFE_INPUT_RE.test(text);
}

export function sanitizeAIOutput(text: string): string {
  return text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '').trim();
}

function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 10) {
    return null;
  }
  return key.trim();
}

export const AVAILABLE_GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Smart)',
    provider: 'googlegenai',
    description: 'Balanced bilingual reasoning & Indian examples via @google/genai',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Fast)',
    provider: 'googlegenai',
    description: 'Ultra-fast, lightweight answers via @google/genai',
  },
] as const;

export type AllowedGeminiModelId = (typeof AVAILABLE_GEMINI_MODELS)[number]['id'];

const ALLOWED_GEMINI_MODEL_IDS = new Set<string>(AVAILABLE_GEMINI_MODELS.map((m) => m.id));

export function resolveGeminiModel(requestedModel?: unknown): AllowedGeminiModelId {
  if (typeof requestedModel === 'string' && ALLOWED_GEMINI_MODEL_IDS.has(requestedModel.trim())) {
    return requestedModel.trim() as AllowedGeminiModelId;
  }
  const envModel = (process.env.AI_MODEL || '').trim();
  if (ALLOWED_GEMINI_MODEL_IDS.has(envModel)) {
    return envModel as AllowedGeminiModelId;
  }
  return 'gemini-4-hydrogen';
}

export function getConfiguredAIProvider(): {
  provider: AIProviderType;
  providerLabel: string;
  sdk: string;
  model: string;
  configured: boolean;
  availableModels: typeof AVAILABLE_GEMINI_MODELS;
} {
  const requested = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const geminiKey = getGeminiApiKey();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (requested === 'openai' && openaiKey && openaiKey.length > 10) {
    return {
      provider: 'openai',
      providerLabel: 'OpenAI',
      sdk: 'openai-rest',
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      configured: true,
      availableModels: AVAILABLE_GEMINI_MODELS,
    };
  }

  // Supports AI_PROVIDER="gemini", "googlegenai", or "google-genai"
  if (geminiKey) {
    const model = resolveGeminiModel();
    return {
      provider: 'gemini',
      providerLabel: 'GoogleGenAI (Gemini)',
      sdk: '@google/genai',
      model,
      configured: true,
      availableModels: AVAILABLE_GEMINI_MODELS,
    };
  }

  if (openaiKey && openaiKey.length > 10) {
    return {
      provider: 'openai',
      providerLabel: 'OpenAI',
      sdk: 'openai-rest',
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      configured: true,
      availableModels: AVAILABLE_GEMINI_MODELS,
    };
  }

  return {
    provider: 'fallback',
    providerLabel: 'Study Guide Fallback',
    sdk: 'rule-fallback',
    model: 'gyaanquest-rule-fallback',
    configured: false,
    availableModels: AVAILABLE_GEMINI_MODELS,
  };
}

let cachedKey: string | null = null;
let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (cachedGeminiClient && cachedKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedGeminiClient;
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isTransient = /\b(429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|timeout|ECONNRESET)\b/i.test(msg);
    if (!isTransient) throw err;
    await new Promise((r) => setTimeout(r, 450));
    return await fn();
  }
}

async function callOpenAICompatible(params: {
  systemInstruction: string;
  prompt: string;
  model: string;
  jsonMode?: boolean;
}): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey.trim().length < 10) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.prompt },
        ],
        ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateAIText(params: {
  systemInstruction: string;
  prompt: string;
  fallbackText: string;
  preferredModel?: string;
}): Promise<AITextResult> {
  const cfg = getConfiguredAIProvider();
  if (!cfg.configured) {
    return {
      text: params.fallbackText,
      provider: 'fallback',
      model: cfg.model,
      isFallback: true,
    };
  }

  if (cfg.provider === 'openai') {
    const out = await callOpenAICompatible({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      model: cfg.model,
    });
    if (out) {
      return {
        text: sanitizeAIOutput(out),
        provider: 'openai',
        model: cfg.model,
        isFallback: false,
      };
    }
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const modelName = resolveGeminiModel(params.preferredModel ?? cfg.model);
      const thinkingLevel =
        modelName === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: modelName,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            thinkingConfig: { thinkingLevel },
          },
        })
      );
      const text = response.text?.trim();
      if (text) {
        return {
          text: sanitizeAIOutput(text),
          provider: 'gemini',
          model: modelName,
          isFallback: false,
        };
      }
    } catch (err) {
      console.warn('Gemini AI text generation fell back:', err instanceof Error ? err.message : err);
    }
  }

  return {
    text: params.fallbackText,
    provider: 'fallback',
    model: 'gyaanquest-rule-fallback',
    isFallback: true,
  };
}

export async function generateAIJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  responseSchema: Schema;
  preferredModel?: string;
}): Promise<AIJsonResult<T>> {
  const cfg = getConfiguredAIProvider();
  if (!cfg.configured) {
    return { data: null, provider: 'fallback', model: cfg.model, isFallback: true };
  }

  if (cfg.provider === 'openai') {
    const raw = await callOpenAICompatible({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      model: cfg.model,
      jsonMode: true,
    });
    if (raw) {
      try {
        return {
          data: JSON.parse(raw) as T,
          provider: 'openai',
          model: cfg.model,
          isFallback: false,
        };
      } catch {
        // fall through
      }
    }
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const modelName = resolveGeminiModel(params.preferredModel ?? cfg.model);
      const thinkingLevel =
        modelName === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: modelName,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
            thinkingConfig: { thinkingLevel },
          },
        })
      );
      const raw = response.text?.trim();
      if (raw) {
        return {
          data: JSON.parse(raw) as T,
          provider: 'gemini',
          model: modelName,
          isFallback: false,
        };
      }
    } catch (err) {
      console.warn('Gemini AI JSON generation fell back:', err instanceof Error ? err.message : err);
    }
  }

  return { data: null, provider: 'fallback', model: 'gyaanquest-rule-fallback', isFallback: true };
}
