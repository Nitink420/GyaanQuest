import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { apiFetch, setAuthToken } from './api';
import type { Lang } from './i18n';
import type { UserSession } from '../types';

export type EmailDeliveryMode = 'smtp' | 'resend' | 'supabase' | 'preview' | 'unconfigured';

export interface SupabaseAuthConfig {
  configured: boolean;
  url: string | null;
  anonKey: string | null;
  mode: 'supabase' | 'preview' | 'unconfigured';
  emailDelivery?: EmailDeliveryMode;
  directEmailConfigured?: boolean;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfig: SupabaseAuthConfig | null = null;

export async function getSupabaseAuthConfig(forceRefresh = false): Promise<SupabaseAuthConfig> {
  if (cachedConfig && !forceRefresh) return cachedConfig;

  let serverCfg: SupabaseAuthConfig | null = null;
  try {
    serverCfg = await apiFetch<SupabaseAuthConfig>('/api/auth/supabase-config');
  } catch {
    serverCfg = null;
  }

  const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const envAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (serverCfg) {
    const resolved: SupabaseAuthConfig = {
      configured: serverCfg.configured || Boolean(envUrl && envAnonKey),
      url: serverCfg.url || envUrl || null,
      anonKey: serverCfg.anonKey || envAnonKey || null,
      mode: serverCfg.configured || (envUrl && envAnonKey) ? 'supabase' : serverCfg.mode,
      emailDelivery: serverCfg.emailDelivery || (envUrl && envAnonKey ? 'supabase' : 'preview'),
      directEmailConfigured: Boolean(serverCfg.directEmailConfigured),
    };
    cachedConfig = resolved;
    return resolved;
  }

  if (envUrl && envAnonKey) {
    cachedConfig = {
      configured: true,
      url: envUrl,
      anonKey: envAnonKey,
      mode: 'supabase',
      emailDelivery: 'supabase',
      directEmailConfigured: false,
    };
    return cachedConfig;
  }

  return {
    configured: false,
    url: null,
    anonKey: null,
    mode: 'preview',
    emailDelivery: 'preview',
    directEmailConfigured: false,
  };
}

export async function getSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  const cfg = await getSupabaseAuthConfig();
  if (!cfg.configured || !cfg.url || !cfg.anonKey || cfg.directEmailConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedClient;
}

export async function sendEmailOtp(
  email: string,
  language: Lang = 'en'
): Promise<{
  mode: EmailDeliveryMode;
  expiresInSec: number;
}> {
  const client = await getSupabaseBrowserClient();
  if (client) {
    const { error } = await client.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: true,
      },
    });
    if (error) {
      throw new Error(error.message || 'Unable to send email OTP via Supabase.');
    }
    return { mode: 'supabase', expiresInSec: 600 };
  }

  const res = await apiFetch<{
    ok: boolean;
    mode: EmailDeliveryMode;
    expiresInSec: number;
  }>('/api/auth/otp/send', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), language }),
  });

  return {
    mode: res.mode,
    expiresInSec: res.expiresInSec || 600,
  };
}

export async function verifyEmailOtp(params: {
  email: string;
  otp: string;
  fullName?: string;
  role?: 'student' | 'teacher' | 'parent';
  grade?: number;
  preferredLanguage?: Lang;
}): Promise<{ token: string; user: UserSession; authProvider: string; isNewUser: boolean }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const normalizedOtp = params.otp.trim();

  const client = await getSupabaseBrowserClient();
  if (client) {
    const { data, error } = await client.auth.verifyOtp({
      email: normalizedEmail,
      token: normalizedOtp,
      type: 'email',
    });

    if (error || !data.session?.access_token) {
      throw new Error(error?.message || 'Invalid or expired OTP code.');
    }

    const sessionRes = await apiFetch<{
      token: string;
      user: UserSession;
      authProvider: 'supabase';
      isNewUser: boolean;
    }>('/api/auth/supabase-session', {
      method: 'POST',
      body: JSON.stringify({
        accessToken: data.session.access_token,
        fullName: params.fullName,
        role: params.role,
        grade: params.grade,
        preferredLanguage: params.preferredLanguage,
      }),
    });

    setAuthToken(sessionRes.token);
    return sessionRes;
  }

  const fallbackRes = await apiFetch<{
    token: string;
    user: UserSession;
    authProvider: string;
    isNewUser: boolean;
  }>('/api/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({
      email: normalizedEmail,
      otp: normalizedOtp,
      fullName: params.fullName,
      role: params.role,
      grade: params.grade,
      preferredLanguage: params.preferredLanguage,
    }),
  });

  setAuthToken(fallbackRes.token);
  return fallbackRes;
}

export async function sendSignupOtp(params: {
  email: string;
  fullName: string;
  password: string;
  language?: Lang;
}): Promise<{
  mode: EmailDeliveryMode;
  expiresInSec: number;
}> {
  const res = await apiFetch<{
    ok: boolean;
    mode: EmailDeliveryMode;
    expiresInSec: number;
  }>('/api/auth/register/send-otp', {
    method: 'POST',
    body: JSON.stringify({
      email: params.email.trim().toLowerCase(),
      fullName: params.fullName.trim(),
      password: params.password,
      language: params.language || 'en',
    }),
  });
  return {
    mode: res.mode,
    expiresInSec: res.expiresInSec || 600,
  };
}

export async function verifySignupOtp(params: {
  email: string;
  otp: string;
  fullName: string;
  password: string;
  role: 'student' | 'teacher' | 'parent';
  grade: number;
  preferredLanguage: Lang;
}): Promise<{ token: string; user: UserSession; authProvider: string }> {
  const res = await apiFetch<{
    token: string;
    user: UserSession;
    authProvider: string;
  }>('/api/auth/register/verify-otp', {
    method: 'POST',
    body: JSON.stringify({
      email: params.email.trim().toLowerCase(),
      otp: params.otp.trim(),
      fullName: params.fullName.trim(),
      password: params.password,
      role: params.role,
      grade: params.grade,
      preferredLanguage: params.preferredLanguage,
    }),
  });
  setAuthToken(res.token);
  return res;
}

export async function sendForgotPasswordOtp(params: {
  email: string;
  language?: Lang;
}): Promise<{
  mode: EmailDeliveryMode;
  expiresInSec: number;
}> {
  const res = await apiFetch<{
    ok: boolean;
    mode: EmailDeliveryMode;
    expiresInSec: number;
  }>('/api/auth/forgot-password/send-otp', {
    method: 'POST',
    body: JSON.stringify({
      email: params.email.trim().toLowerCase(),
      language: params.language || 'en',
    }),
  });
  return {
    mode: res.mode,
    expiresInSec: res.expiresInSec || 600,
  };
}

export async function verifyForgotPasswordOtp(params: {
  email: string;
  otp: string;
}): Promise<{ ok: boolean; resetToken: string; expiresInSec: number }> {
  return apiFetch<{ ok: boolean; resetToken: string; expiresInSec: number }>(
    '/api/auth/forgot-password/verify-otp',
    {
      method: 'POST',
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        otp: params.otp.trim(),
      }),
    }
  );
}

export async function resetPasswordWithToken(params: {
  resetToken: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; token: string; user: UserSession }> {
  const res = await apiFetch<{ ok: boolean; token: string; user: UserSession }>(
    '/api/auth/forgot-password/reset',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
  setAuthToken(res.token);
  return res;
}

export async function signOutSupabase(): Promise<void> {
  if (cachedClient) {
    try {
      await cachedClient.auth.signOut();
    } catch {
      // Ignore client sign-out errors
    }
  }
}
