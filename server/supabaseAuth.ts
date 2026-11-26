import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { db } from './db';
import {
  getEmailDeliveryCapabilities,
  sendTransactionalOtpEmail,
  type EmailOtpPurpose,
} from './email';

export interface SupabasePublicConfig {
  configured: boolean;
  url: string | null;
  anonKey: string | null;
  mode: 'supabase' | 'preview' | 'unconfigured';
  emailDelivery: 'smtp' | 'resend' | 'supabase' | 'preview' | 'unconfigured';
  directEmailConfigured: boolean;
}

export function getSupabaseConfig(): SupabasePublicConfig {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const isValidUrl = /^https?:\/\/.+/.test(url);
  const configured = isValidUrl && anonKey.length > 20;
  const emailCaps = getEmailDeliveryCapabilities();

  const emailDelivery: SupabasePublicConfig['emailDelivery'] = emailCaps.smtpConfigured
    ? 'smtp'
    : emailCaps.resendConfigured
      ? 'resend'
      : configured
        ? 'supabase'
        : process.env.NODE_ENV !== 'production'
          ? 'preview'
          : 'unconfigured';

  if (configured) {
    return {
      configured: true,
      url,
      anonKey,
      mode: 'supabase',
      emailDelivery,
      directEmailConfigured: emailCaps.directEmailConfigured,
    };
  }

  return {
    configured: false,
    url: null,
    anonKey: null,
    mode: process.env.NODE_ENV !== 'production' ? 'preview' : 'unconfigured',
    emailDelivery,
    directEmailConfigured: emailCaps.directEmailConfigured,
  };
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseServerClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.configured || !cfg.url || !cfg.anonKey) return null;
  const cacheKey = `${cfg.url}|${cfg.anonKey}`;
  if (!cachedClient || cachedClientKey !== cacheKey) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedClientKey = cacheKey;
  }
  return cachedClient;
}

export async function verifySupabaseAccessToken(accessToken: string): Promise<{
  supabaseUserId: string;
  email: string;
  fullName?: string;
} | null> {
  const client = getSupabaseServerClient();
  if (!client || !accessToken || accessToken.length < 20) return null;

  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data?.user?.email) {
    return null;
  }

  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : undefined;

  return {
    supabaseUserId: data.user.id,
    email: data.user.email.trim().toLowerCase(),
    fullName,
  };
}

export async function sendSupabaseEmailOtp(
  email: string,
  options?: { shouldCreateUser?: boolean }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getSupabaseServerClient();
  if (!client) {
    return { ok: false, error: 'Supabase Auth is not configured.' };
  }
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: options?.shouldCreateUser ?? true,
    },
  });
  if (error) {
    return { ok: false, error: error.message || 'Unable to send OTP via Supabase.' };
  }
  return { ok: true };
}

export async function verifySupabaseEmailOtp(
  email: string,
  token: string
): Promise<
  | { ok: true; email: string; fullName?: string; supabaseUserId: string }
  | { ok: false; error: string }
> {
  const client = getSupabaseServerClient();
  if (!client) {
    return { ok: false, error: 'Supabase Auth is not configured.' };
  }
  const { data, error } = await client.auth.verifyOtp({
    email,
    token,
    type: 'email',
  });
  if (error || !data?.user?.email) {
    return { ok: false, error: error?.message || 'Invalid or expired OTP code.' };
  }
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    supabaseUserId: data.user.id,
    email: data.user.email.trim().toLowerCase(),
    fullName: typeof meta.full_name === 'string' && meta.full_name.trim() ? meta.full_name.trim() : undefined,
  };
}

function hashOtpCode(email: string, purpose: EmailOtpPurpose, code: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${purpose}:${email.toLowerCase()}:${code}`)
    .digest('hex');
}

export function issueOtpCode(
  email: string,
  purpose: EmailOtpPurpose = 'login'
): { code: string; expiresInSec: number } {
  const normalizedEmail = email.trim().toLowerCase();
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  const storedHash = `${salt}:${hashOtpCode(normalizedEmail, purpose, code, salt)}`;
  const expiresInSec = 600;
  const expiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();

  const tx = db.transaction(() => {
    db.prepare('UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0').run(
      normalizedEmail,
      purpose
    );
    db.prepare(
      'INSERT INTO email_otps (id, email, purpose, code_hash, attempts, expires_at, consumed) VALUES (?, ?, ?, ?, 0, ?, 0)'
    ).run(crypto.randomUUID(), normalizedEmail, purpose, storedHash, expiresAt);
  });
  tx();

  return { code, expiresInSec };
}

export function verifyOtpCode(
  email: string,
  code: string,
  purpose: EmailOtpPurpose = 'login'
): { ok: true } | { ok: false; error: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedCode = code.trim();

  if (!/^\d{6}$/.test(normalizedCode)) {
    return { ok: false, error: 'Please enter the 6-digit numeric OTP code.' };
  }

  const row = db
    .prepare(
      `SELECT id, code_hash, attempts, expires_at
       FROM email_otps
       WHERE email = ? AND purpose = ? AND consumed = 0
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(normalizedEmail, purpose) as
    | { id: string; code_hash: string; attempts: number; expires_at: string }
    | undefined;

  if (!row) {
    return { ok: false, error: 'No active OTP found. Please request a new code.' };
  }

  if (Date.parse(row.expires_at) < Date.now()) {
    db.prepare('UPDATE email_otps SET consumed = 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'This OTP has expired. Please request a new code.' };
  }

  if (row.attempts >= 5) {
    db.prepare('UPDATE email_otps SET consumed = 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'Too many invalid attempts. Please request a new OTP.' };
  }

  const [salt, expectedHex] = row.code_hash.split(':');
  if (!salt || !expectedHex) {
    return { ok: false, error: 'Invalid OTP state. Please request a new code.' };
  }

  const actualHex = hashOtpCode(normalizedEmail, purpose, normalizedCode, salt);
  const actualBuf = Buffer.from(actualHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const matches = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!matches) {
    const nextAttempts = row.attempts + 1;
    db.prepare(
      'UPDATE email_otps SET attempts = ?, consumed = CASE WHEN ? >= 5 THEN 1 ELSE 0 END WHERE id = ?'
    ).run(nextAttempts, nextAttempts, row.id);
    return { ok: false, error: 'Incorrect OTP code. Please check and try again.' };
  }

  db.prepare('UPDATE email_otps SET consumed = 1 WHERE id = ?').run(row.id);
  return { ok: true };
}

// Backwards-compatible aliases used by existing tests
export function issueLocalPreviewOtp(email: string): { code: string; expiresInSec: number } {
  return issueOtpCode(email, 'login');
}

export function verifyLocalPreviewOtp(
  email: string,
  code: string
): { ok: true } | { ok: false; error: string } {
  return verifyOtpCode(email, code, 'login');
}

export type SendOtpDeliveryResult =
  | {
      ok: true;
      mode: 'smtp' | 'resend' | 'supabase' | 'preview';
      expiresInSec: number;
      previewOtp?: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function sendOtpEmailOrSupabase(params: {
  email: string;
  purpose: EmailOtpPurpose;
  recipientName?: string;
  language?: 'en' | 'hi';
}): Promise<SendOtpDeliveryResult> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const emailCaps = getEmailDeliveryCapabilities();

  if (emailCaps.directEmailConfigured) {
    const { code, expiresInSec } = issueOtpCode(normalizedEmail, params.purpose);
    const sent = await sendTransactionalOtpEmail({
      to: normalizedEmail,
      otp: code,
      purpose: params.purpose,
      recipientName: params.recipientName,
      language: params.language,
    });
    if (!sent.ok) {
      db.prepare('UPDATE email_otps SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0').run(
        normalizedEmail,
        params.purpose
      );
      return { ok: false, status: 502, error: sent.error };
    }
    return { ok: true, mode: sent.provider, expiresInSec };
  }

  const supaCfg = getSupabaseConfig();
  if (supaCfg.configured) {
    const supaRes = await sendSupabaseEmailOtp(normalizedEmail, {
      shouldCreateUser: params.purpose !== 'reset_password',
    });
    if (!supaRes.ok) {
      return { ok: false, status: 400, error: supaRes.error };
    }
    return { ok: true, mode: 'supabase', expiresInSec: 600 };
  }

  if (process.env.NODE_ENV === 'production') {
    return {
      ok: false,
      status: 503,
      error: 'Email OTP delivery is not configured on the server (configure SMTP, Resend, or Supabase).',
    };
  }

  const { code, expiresInSec } = issueOtpCode(normalizedEmail, params.purpose);
  console.log(`[GyaanQuest Email OTP] To: ${normalizedEmail} | Purpose: ${params.purpose} | Code: ${code}`);
  return {
    ok: true,
    mode: 'preview',
    expiresInSec,
  };
}

export async function verifyOtpCodeOrSupabase(params: {
  email: string;
  otp: string;
  purpose: EmailOtpPurpose;
}): Promise<
  | { ok: true; authProvider: 'smtp' | 'resend' | 'supabase' | 'preview-otp'; fullName?: string }
  | { ok: false; status: number; error: string }
> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const normalizedOtp = params.otp.trim();
  const emailCaps = getEmailDeliveryCapabilities();

  if (emailCaps.directEmailConfigured) {
    const check = verifyOtpCode(normalizedEmail, normalizedOtp, params.purpose);
    if (!check.ok) {
      return { ok: false, status: 401, error: check.error };
    }
    return { ok: true, authProvider: emailCaps.provider === 'resend' ? 'resend' : 'smtp' };
  }

  const supaCfg = getSupabaseConfig();
  if (supaCfg.configured) {
    const supaRes = await verifySupabaseEmailOtp(normalizedEmail, normalizedOtp);
    if (!supaRes.ok) {
      return { ok: false, status: 401, error: supaRes.error };
    }
    return { ok: true, authProvider: 'supabase', fullName: supaRes.fullName };
  }

  if (process.env.NODE_ENV === 'production') {
    return {
      ok: false,
      status: 503,
      error: 'Email OTP delivery is not configured on the server.',
    };
  }

  const check = verifyOtpCode(normalizedEmail, normalizedOtp, params.purpose);
  if (!check.ok) {
    return { ok: false, status: 401, error: check.error };
  }
  return { ok: true, authProvider: 'preview-otp' };
}
