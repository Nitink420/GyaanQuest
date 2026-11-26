import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  hashPassword,
  logAudit,
  passwordHashFingerprint,
  rateLimit,
  requireAuth,
  requireRole,
  signPasswordResetToken,
  signToken,
  verifyPassword,
  verifyPasswordResetToken,
  type UserRole,
} from './server/auth';
import { generateParentWeeklyReport, generateTeacherClassInsights } from './server/ai/insights';
import { generateAdaptiveQuiz, type GeneratedQuestionItem } from './server/ai/quizGenerator';
import { getConfiguredAIProvider } from './server/ai/service';
import { db, initSchema } from './server/db';
import {
  getSupabaseConfig,
  sendOtpEmailOrSupabase,
  verifyOtpCodeOrSupabase,
  verifySupabaseAccessToken,
} from './server/supabaseAuth';
import {
  awardXPAndCoins,
  buildPersonalizedLearningProfile,
  calculateLevel,
  evaluateAndUnlockBadges,
  getOrCreateDailyChallenge,
  getOrCreateSmartChallenges,
  incrementDailyChallenge,
  updateRecommendationsForTopic,
  updateSmartChallengeProgress,
} from './server/gamification';
import { seedDatabase } from './server/seed';
import { askGyaanMitra } from './server/tutor';

dotenv.config();

initSchema();
seedDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

function buildUserProfile(userId: string) {
  const user = db
    .prepare('SELECT id, email, full_name, role, school_id, preferred_language, is_demo FROM users WHERE id = ?')
    .get(userId) as
    | {
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        school_id: string | null;
        preferred_language: 'en' | 'hi';
        is_demo: number;
      }
    | undefined;
  if (!user) return null;

  const base = {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    schoolId: user.school_id,
    preferredLanguage: user.preferred_language,
    isDemo: user.is_demo === 1,
  };

  if (user.role === 'student') {
    const sp = db.prepare('SELECT * FROM student_profiles WHERE user_id = ?').get(userId) as {
      class_id: string;
      grade: number;
      xp: number;
      coins: number;
      streak_days: number;
      interests_json: string;
      onboarding_completed: number;
      assessment_score: number;
      avatar_seed: string;
    };
    return {
      ...base,
      studentProfile: {
        classId: sp.class_id,
        grade: sp.grade,
        xp: sp.xp,
        coins: sp.coins,
        streakDays: sp.streak_days,
        interests: JSON.parse(sp.interests_json || '[]') as string[],
        onboardingCompleted: sp.onboarding_completed === 1,
        assessmentScore: sp.assessment_score,
        avatarSeed: sp.avatar_seed,
        level: calculateLevel(sp.xp),
      },
    };
  }

  return base;
}

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.post('/api/auth/register', rateLimit('auth', 20, 60_000), (req, res) => {
  const { email, password, fullName, role = 'student', grade = 7, preferredLanguage = 'en' } = req.body ?? {};

  if (typeof email !== 'string' || !email.includes('@') || email.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  const safeRole: UserRole = ['student', 'teacher', 'parent'].includes(role) ? role : 'student';
  const safeGrade = Math.min(10, Math.max(6, Number(grade) || 7));
  const safeLang = preferredLanguage === 'hi' ? 'hi' : 'en';

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const userId = crypto.randomUUID();
  const pwHash = hashPassword(password);
  const schoolId = 'school-saraswati';
  const classId = `class-${safeGrade}a`;

  const tx = db.transaction(() => {
    db.prepare(
      'INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
    ).run(userId, normalizedEmail, pwHash, fullName.trim(), safeRole, schoolId, safeLang);

    if (safeRole === 'student') {
      db.prepare(
        'INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, 50, 20, 1, \'[]\', 0, 0, ?)'
      ).run(userId, classId, safeGrade, fullName.trim().toLowerCase().replace(/\s+/g, '-'));
    } else if (safeRole === 'teacher') {
      db.prepare('INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)').run(
        userId,
        JSON.stringify(['class-7a']),
        'General'
      );
    } else if (safeRole === 'parent') {
      db.prepare('INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)').run(
        userId,
        JSON.stringify([]),
        ''
      );
    }
  });

  tx();
  const token = signToken(userId, safeRole);
  res.status(201).json({ token, user: buildUserProfile(userId) });
});

app.post('/api/auth/login', rateLimit('auth', 25, 60_000), (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare('SELECT id, role, password_hash FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as { id: string; role: UserRole; password_hash: string } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signToken(row.id, row.role);
  res.json({ token, user: buildUserProfile(row.id) });
});

function findOrProvisionUserByEmail(params: {
  email: string;
  fullName?: string;
  role?: string;
  grade?: number;
  preferredLanguage?: string;
}): { userId: string; role: UserRole; isNewUser: boolean } {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = db
    .prepare('SELECT id, role FROM users WHERE email = ?')
    .get(normalizedEmail) as { id: string; role: UserRole } | undefined;

  if (existing) {
    return { userId: existing.id, role: existing.role, isNewUser: false };
  }

  const safeRole: UserRole = ['student', 'teacher', 'parent'].includes(String(params.role))
    ? (String(params.role) as UserRole)
    : 'student';
  const safeGrade = Math.min(10, Math.max(6, Number(params.grade) || 7));
  const safeLang = params.preferredLanguage === 'hi' ? 'hi' : 'en';

  const fallbackName = normalizedEmail
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 60);
  const safeName =
    typeof params.fullName === 'string' && params.fullName.trim().length >= 2
      ? params.fullName.trim().slice(0, 80)
      : fallbackName || 'Explorer';

  const userId = crypto.randomUUID();
  const schoolId = 'school-saraswati';
  const classId = `class-${safeGrade}a`;

  const tx = db.transaction(() => {
    db.prepare(
      'INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
    ).run(userId, normalizedEmail, '!otp-only!', safeName, safeRole, schoolId, safeLang);

    if (safeRole === 'student') {
      db.prepare(
        'INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, 50, 20, 1, \'[]\', 0, 0, ?)'
      ).run(userId, classId, safeGrade, safeName.toLowerCase().replace(/\s+/g, '-'));
    } else if (safeRole === 'teacher') {
      db.prepare(
        'INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)'
      ).run(userId, JSON.stringify(['class-7a']), 'General');
    } else if (safeRole === 'parent') {
      db.prepare('INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)').run(
        userId,
        JSON.stringify([]),
        ''
      );
    }
  });

  tx();
  return { userId, role: safeRole, isNewUser: true };
}

app.get('/api/auth/supabase-config', (_req, res) => {
  res.json(getSupabaseConfig());
});

app.post('/api/auth/otp/send', rateLimit('auth-otp-send', 8, 60_000), async (req, res) => {
  const { email, language = 'en' } = req.body ?? {};
  if (typeof email !== 'string') {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const delivery = await sendOtpEmailOrSupabase({
    email: normalizedEmail,
    purpose: 'login',
    language: language === 'hi' ? 'hi' : 'en',
  });
  if (!delivery.ok) {
    res.status(delivery.status).json({ error: delivery.error });
    return;
  }

  res.json({
    ok: true,
    mode: delivery.mode,
    expiresInSec: delivery.expiresInSec,
  });
});

app.post('/api/auth/otp/verify', rateLimit('auth-otp-verify', 12, 60_000), async (req, res) => {
  const { email, otp, fullName, role = 'student', grade = 7, preferredLanguage = 'en' } = req.body ?? {};
  if (typeof email !== 'string' || typeof otp !== 'string') {
    res.status(400).json({ error: 'Email and 6-digit OTP code are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const check = await verifyOtpCodeOrSupabase({
    email: normalizedEmail,
    otp,
    purpose: 'login',
  });
  if (!check.ok) {
    res.status(check.status).json({ error: check.error });
    return;
  }

  const provisioned = findOrProvisionUserByEmail({
    email: normalizedEmail,
    fullName: fullName || check.fullName,
    role,
    grade,
    preferredLanguage,
  });
  const token = signToken(provisioned.userId, provisioned.role);
  res.json({
    token,
    user: buildUserProfile(provisioned.userId),
    authProvider: check.authProvider,
    isNewUser: provisioned.isNewUser,
  });
});

app.post('/api/auth/register/send-otp', rateLimit('auth-register-otp', 8, 60_000), async (req, res) => {
  const { email, password, fullName, language = 'en' } = req.body ?? {};

  if (typeof email !== 'string') {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({
      error: 'An account with this email already exists. Please sign in or use Forgot Password.',
    });
    return;
  }

  const delivery = await sendOtpEmailOrSupabase({
    email: normalizedEmail,
    purpose: 'signup',
    recipientName: fullName.trim(),
    language: language === 'hi' ? 'hi' : 'en',
  });
  if (!delivery.ok) {
    res.status(delivery.status).json({ error: delivery.error });
    return;
  }

  res.json({
    ok: true,
    mode: delivery.mode,
    expiresInSec: delivery.expiresInSec,
  });
});

app.post('/api/auth/register/verify-otp', rateLimit('auth-register-verify', 12, 60_000), async (req, res) => {
  const {
    email,
    otp,
    password,
    fullName,
    role = 'student',
    grade = 7,
    preferredLanguage = 'en',
  } = req.body ?? {};

  if (typeof email !== 'string' || typeof otp !== 'string') {
    res.status(400).json({ error: 'Email and 6-digit OTP code are required.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }

  const existingBefore = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existingBefore) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const check = await verifyOtpCodeOrSupabase({
    email: normalizedEmail,
    otp,
    purpose: 'signup',
  });
  if (!check.ok) {
    res.status(check.status).json({ error: check.error });
    return;
  }

  const safeRole: UserRole = ['student', 'teacher', 'parent'].includes(role) ? role : 'student';
  const safeGrade = Math.min(10, Math.max(6, Number(grade) || 7));
  const safeLang = preferredLanguage === 'hi' ? 'hi' : 'en';
  const userId = crypto.randomUUID();
  const pwHash = hashPassword(password);
  const schoolId = 'school-saraswati';
  const classId = `class-${safeGrade}a`;

  try {
    const tx = db.transaction(() => {
      const existingInTx = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
      if (existingInTx) {
        throw new Error('ACCOUNT_EXISTS');
      }

      db.prepare(
        'INSERT INTO users (id, email, password_hash, full_name, role, school_id, preferred_language, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
      ).run(userId, normalizedEmail, pwHash, fullName.trim(), safeRole, schoolId, safeLang);

      if (safeRole === 'student') {
        db.prepare(
          'INSERT INTO student_profiles (user_id, class_id, grade, xp, coins, streak_days, interests_json, onboarding_completed, assessment_score, avatar_seed) VALUES (?, ?, ?, 50, 20, 1, \'[]\', 0, 0, ?)'
        ).run(userId, classId, safeGrade, fullName.trim().toLowerCase().replace(/\s+/g, '-'));
      } else if (safeRole === 'teacher') {
        db.prepare(
          'INSERT INTO teacher_profiles (user_id, assigned_class_ids_json, subject_specialty) VALUES (?, ?, ?)'
        ).run(userId, JSON.stringify(['class-7a']), 'General');
      } else if (safeRole === 'parent') {
        db.prepare('INSERT INTO parent_profiles (user_id, linked_student_ids_json, phone) VALUES (?, ?, ?)').run(
          userId,
          JSON.stringify([]),
          ''
        );
      }
    });
    tx();
  } catch (err) {
    if (err instanceof Error && err.message === 'ACCOUNT_EXISTS') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    throw err;
  }

  logAudit(userId, 'account_created_otp', 'user', userId, `provider=${check.authProvider}`);
  const token = signToken(userId, safeRole);
  res.status(201).json({
    token,
    user: buildUserProfile(userId),
    authProvider: check.authProvider,
  });
});

app.post('/api/auth/forgot-password/send-otp', rateLimit('auth-forgot-send', 6, 60_000), async (req, res) => {
  const { email, language = 'en' } = req.body ?? {};
  if (typeof email !== 'string') {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const user = db
    .prepare('SELECT id, full_name, is_demo FROM users WHERE email = ?')
    .get(normalizedEmail) as { id: string; full_name: string; is_demo: number } | undefined;

  if (!user) {
    res.status(404).json({
      error: 'No GyaanQuest account found with this email. Please create an account first.',
    });
    return;
  }
  if (user.is_demo === 1) {
    res.status(400).json({
      error: 'Sample demo accounts use 1-click preview. Please register your own email to use password reset.',
    });
    return;
  }

  const delivery = await sendOtpEmailOrSupabase({
    email: normalizedEmail,
    purpose: 'reset_password',
    recipientName: user.full_name,
    language: language === 'hi' ? 'hi' : 'en',
  });
  if (!delivery.ok) {
    res.status(delivery.status).json({ error: delivery.error });
    return;
  }

  res.json({
    ok: true,
    mode: delivery.mode,
    expiresInSec: delivery.expiresInSec,
  });
});

app.post('/api/auth/forgot-password/verify-otp', rateLimit('auth-forgot-verify', 10, 60_000), async (req, res) => {
  const { email, otp } = req.body ?? {};
  if (typeof email !== 'string' || typeof otp !== 'string') {
    res.status(400).json({ error: 'Email and 6-digit OTP code are required.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const user = db
    .prepare('SELECT id, email, password_hash, is_demo FROM users WHERE email = ?')
    .get(normalizedEmail) as
    | { id: string; email: string; password_hash: string; is_demo: number }
    | undefined;

  if (!user || user.is_demo === 1) {
    res.status(404).json({ error: 'Unable to verify password reset for this account.' });
    return;
  }

  const check = await verifyOtpCodeOrSupabase({
    email: normalizedEmail,
    otp,
    purpose: 'reset_password',
  });
  if (!check.ok) {
    res.status(check.status).json({ error: check.error });
    return;
  }

  const resetToken = signPasswordResetToken(user.id, user.email, user.password_hash);
  res.json({ ok: true, resetToken, expiresInSec: 600 });
});

app.post('/api/auth/forgot-password/reset', rateLimit('auth-forgot-reset', 10, 60_000), (req, res) => {
  const { resetToken, newPassword, confirmPassword } = req.body ?? {};
  if (typeof resetToken !== 'string' || resetToken.length < 20) {
    res.status(400).json({ error: 'Invalid or missing password reset verification.' });
    return;
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 100) {
    res.status(400).json({ error: 'New password must be between 6 and 100 characters.' });
    return;
  }
  if (typeof confirmPassword === 'string' && newPassword !== confirmPassword) {
    res.status(400).json({ error: 'Passwords do not match.' });
    return;
  }

  const payload = verifyPasswordResetToken(resetToken);
  if (!payload) {
    res.status(401).json({ error: 'Your password reset session has expired. Please request a new OTP.' });
    return;
  }

  const user = db
    .prepare('SELECT id, email, role, password_hash, is_demo FROM users WHERE id = ? AND email = ?')
    .get(payload.sub, payload.email) as
    | { id: string; email: string; role: UserRole; password_hash: string; is_demo: number }
    | undefined;

  if (!user || user.is_demo === 1) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (passwordHashFingerprint(user.password_hash) !== payload.fp) {
    res.status(401).json({ error: 'This reset token has already been used. Please request a new OTP.' });
    return;
  }

  const nextHash = hashPassword(newPassword);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, user.id);
  logAudit(user.id, 'password_reset_completed', 'user', user.id, 'email_otp');

  const token = signToken(user.id, user.role);
  res.json({
    ok: true,
    token,
    user: buildUserProfile(user.id),
  });
});

app.post('/api/auth/supabase-session', rateLimit('auth-supa-session', 15, 60_000), async (req, res) => {
  const { accessToken, fullName, role = 'student', grade = 7, preferredLanguage = 'en' } = req.body ?? {};
  if (typeof accessToken !== 'string' || accessToken.length < 20) {
    res.status(400).json({ error: 'Valid Supabase access token is required.' });
    return;
  }

  const verified = await verifySupabaseAccessToken(accessToken);
  if (!verified) {
    res.status(401).json({ error: 'Supabase session could not be verified or has expired.' });
    return;
  }

  const provisioned = findOrProvisionUserByEmail({
    email: verified.email,
    fullName: fullName || verified.fullName,
    role,
    grade,
    preferredLanguage,
  });
  const token = signToken(provisioned.userId, provisioned.role);
  res.json({
    token,
    user: buildUserProfile(provisioned.userId),
    authProvider: 'supabase',
    isNewUser: provisioned.isNewUser,
  });
});

app.post('/api/auth/demo-login', rateLimit('auth', 30, 60_000), (req, res) => {
  const { role } = req.body ?? {};
  const demoEmails: Record<string, string> = {
    student: 'ravi@gyaanquest.in',
    teacher: 'meena@gyaanquest.in',
    parent: 'suresh@gyaanquest.in',
    admin: 'admin@gyaanquest.in',
  };
  const targetEmail = demoEmails[String(role)];
  if (!targetEmail) {
    res.status(400).json({ error: 'Invalid demo role requested.' });
    return;
  }
  const row = db
    .prepare('SELECT id, role FROM users WHERE email = ? AND is_demo = 1')
    .get(targetEmail) as { id: string; role: UserRole } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Demo profile not available.' });
    return;
  }

  const token = signToken(row.id, row.role);
  res.json({ token, user: buildUserProfile(row.id) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: buildUserProfile(req.user!.id) });
});

app.patch('/api/auth/language', requireAuth, (req, res) => {
  const lang = req.body?.language === 'hi' ? 'hi' : 'en';
  db.prepare('UPDATE users SET preferred_language = ? WHERE id = ?').run(lang, req.user!.id);
  res.json({ preferredLanguage: lang });
});

// ==========================================
// STUDENT ONBOARDING & DASHBOARD
// ==========================================

app.post('/api/student/onboarding', requireAuth, requireRole('student'), (req, res) => {
  const { language, grade, fullName, interests, assessmentAnswers } = req.body ?? {};
  const safeLang = language === 'hi' ? 'hi' : 'en';
  const safeGrade = Math.min(10, Math.max(6, Number(grade) || 7));
  const safeInterests = Array.isArray(interests) ? interests.slice(0, 5).map(String) : ['Mathematics'];

  // Score initial 3-question mini assessment
  const answers = Array.isArray(assessmentAnswers) ? assessmentAnswers : [];
  const expected = ['1/4', 'Oxygen', 'wrote'];
  let correct = 0;
  for (let i = 0; i < expected.length; i++) {
    if (answers[i] === expected[i]) correct++;
  }
  const scorePct = Math.round((correct / expected.length) * 100);

  db.prepare('UPDATE users SET preferred_language = ?, full_name = COALESCE(NULLIF(?, \'\'), full_name) WHERE id = ?').run(
    safeLang,
    typeof fullName === 'string' ? fullName.trim() : '',
    req.user!.id
  );
  db.prepare(
    'UPDATE student_profiles SET grade = ?, class_id = ?, interests_json = ?, onboarding_completed = 1, assessment_score = ? WHERE user_id = ?'
  ).run(safeGrade, `class-${safeGrade}a`, JSON.stringify(safeInterests), scorePct, req.user!.id);

  // Seed starter recommendations for new student
  updateRecommendationsForTopic({
    studentId: req.user!.id,
    subjectId: 'sub-math',
    topicKey: 'Fractions',
    accuracy: scorePct < 60 ? 50 : 75,
    grade: safeGrade,
  });

  awardXPAndCoins({
    studentId: req.user!.id,
    xpAmount: 30,
    coinsAmount: 15,
    sourceType: 'onboarding',
    sourceId: 'initial-assessment',
    description: 'Completed GyaanQuest Onboarding Adventure',
  });

  res.json({ user: buildUserProfile(req.user!.id), assessmentScore: scorePct });
});

app.get('/api/student/dashboard', requireAuth, requireRole('student'), (req, res) => {
  const studentId = req.user!.id;
  const profile = buildUserProfile(studentId);
  const daily = getOrCreateDailyChallenge(studentId);

  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort_order ASC').all() as Array<{
    id: string;
    slug: string;
    name_en: string;
    name_hi: string;
    description_en: string;
    description_hi: string;
    color_hex: string;
    image_url: string;
  }>;

  const progressRows = db
    .prepare('SELECT * FROM learning_progress WHERE student_id = ?')
    .all(studentId) as Array<{
    lesson_id: string;
    subject_id: string;
    topic_key: string;
    status: string;
    best_accuracy: number;
    updated_at: string;
  }>;

  const lessonCounts = db
    .prepare('SELECT subject_id, COUNT(*) as total FROM lessons GROUP BY subject_id')
    .all() as Array<{ subject_id: string; total: number }>;

  const subjectCards = subjects.map((s) => {
    const total = lessonCounts.find((c) => c.subject_id === s.id)?.total ?? 0;
    const completed = progressRows.filter((p) => p.subject_id === s.id && p.status === 'completed').length;
    const avgAcc =
      progressRows.filter((p) => p.subject_id === s.id).reduce((acc, cur, _, arr) => acc + cur.best_accuracy / arr.length, 0) ||
      0;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      ...s,
      totalLessons: total,
      completedLessons: completed,
      progressPct: pct,
      avgAccuracy: Math.round(avgAcc),
      currentLevel: avgAcc > 80 ? 'Advanced' : avgAcc >= 60 ? 'Explorer' : 'Foundation',
    };
  });

  const earnedBadges = db
    .prepare(
      `SELECT b.*, sb.earned_at FROM badges b
       JOIN student_badges sb ON sb.badge_id = b.id
       WHERE sb.student_id = ? ORDER BY sb.earned_at DESC`
    )
    .all(studentId);

  const allBadges = db.prepare('SELECT * FROM badges').all();

  const leaderboard = db
    .prepare(
      `SELECT u.id, u.full_name, u.is_demo, sp.xp, sp.streak_days, sp.grade
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student'
       ORDER BY sp.xp DESC LIMIT 8`
    )
    .all();

  const recommendations = db
    .prepare(
      `SELECT r.*, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi, s.name_en as subject_name_en, s.name_hi as subject_name_hi
       FROM recommendations r
       LEFT JOIN lessons l ON l.id = r.recommended_lesson_id
       JOIN subjects s ON s.id = r.subject_id
       WHERE r.student_id = ?
       ORDER BY r.accuracy_snapshot ASC`
    )
    .all(studentId);

  const recentLessons = db
    .prepare(
      `SELECT l.id, l.title_en, l.title_hi, l.subject_id, l.topic_key, l.duration_min, s.name_en as subject_en, s.name_hi as subject_hi, lp.status, lp.best_accuracy
       FROM lessons l
       JOIN subjects s ON s.id = l.subject_id
       LEFT JOIN learning_progress lp ON lp.lesson_id = l.id AND lp.student_id = ?
       ORDER BY CASE WHEN lp.updated_at IS NOT NULL THEN 0 ELSE 1 END, lp.updated_at DESC, l.sort_order ASC
       LIMIT 4`
    )
    .all(studentId);

  const recentRewards = db
    .prepare('SELECT * FROM xp_transactions WHERE student_id = ? ORDER BY created_at DESC LIMIT 6')
    .all(studentId);

  const assignments = db
    .prepare(
      `SELECT a.*, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi, l.subject_id
       FROM assignments a
       JOIN lessons l ON l.id = a.lesson_id
       JOIN student_profiles sp ON sp.class_id = a.class_id
       WHERE sp.user_id = ?
       ORDER BY a.due_date ASC`
    )
    .all(studentId);

  const learningProfile = buildPersonalizedLearningProfile(studentId);
  const smartChallenges = getOrCreateSmartChallenges(studentId);

  res.json({
    profile,
    dailyChallenge: daily,
    smartChallenges,
    learningProfile,
    subjectCards,
    earnedBadges,
    allBadges,
    leaderboard,
    recommendations,
    recentLessons,
    recentRewards,
    assignments,
  });
});

// ==========================================
// LEARNING MAP, LESSONS & QUIZ ENGINE
// ==========================================

app.get('/api/learning/subjects/:subjectId/map', requireAuth, (req, res) => {
  const { subjectId } = req.params;
  const studentId = req.user!.id;

  const subject = db.prepare('SELECT * FROM subjects WHERE id = ? OR slug = ?').get(subjectId, subjectId) as
    | { id: string; slug: string; name_en: string; name_hi: string; description_en: string; description_hi: string }
    | undefined;
  if (!subject) {
    res.status(404).json({ error: 'Subject not found' });
    return;
  }

  const chapters = db
    .prepare('SELECT * FROM chapters WHERE subject_id = ? ORDER BY sort_order ASC')
    .all(subject.id) as Array<{
    id: string;
    title_en: string;
    title_hi: string;
    description_en: string;
    description_hi: string;
    sort_order: number;
  }>;

  const lessons = db
    .prepare('SELECT * FROM lessons WHERE subject_id = ? ORDER BY sort_order ASC')
    .all(subject.id) as Array<{
    id: string;
    chapter_id: string;
    title_en: string;
    title_hi: string;
    topic_key: string;
    difficulty: string;
    duration_min: number;
    xp_reward: number;
    sort_order: number;
  }>;

  const progress = db
    .prepare('SELECT lesson_id, status, best_accuracy FROM learning_progress WHERE student_id = ? AND subject_id = ?')
    .all(studentId, subject.id) as Array<{ lesson_id: string; status: string; best_accuracy: number }>;

  const progMap = new Map(progress.map((p) => [p.lesson_id, p]));

  let foundCurrent = false;
  const mappedChapters = chapters.map((ch) => {
    const chLessons = lessons
      .filter((l) => l.chapter_id === ch.id)
      .map((l, idx) => {
        const p = progMap.get(l.id);
        let nodeState: 'completed' | 'current' | 'locked' = 'locked';
        if (p?.status === 'completed') {
          nodeState = 'completed';
        } else if (!foundCurrent) {
          nodeState = 'current';
          foundCurrent = true;
        } else if (idx === 0) {
          // Allow first lesson of any chapter to be accessible as current/unlocked
          nodeState = 'current';
        }
        return {
          ...l,
          nodeState,
          bestAccuracy: p?.best_accuracy ?? null,
        };
      });
    return { ...ch, lessons: chLessons };
  });

  res.json({ subject, chapters: mappedChapters });
});

app.get('/api/learning/lessons/:lessonId', requireAuth, (req, res) => {
  const { lessonId } = req.params;
  const lesson = db
    .prepare(
      `SELECT l.*, c.title_en as chapter_title_en, c.title_hi as chapter_title_hi,
              s.name_en as subject_name_en, s.name_hi as subject_name_hi
       FROM lessons l
       JOIN chapters c ON c.id = l.chapter_id
       JOIN subjects s ON s.id = l.subject_id
       WHERE l.id = ?`
    )
    .get(lessonId) as Record<string, unknown> | undefined;

  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }

  // Note: Do NOT send correct_answer_json before quiz submission!
  const questions = db
    .prepare(
      'SELECT id, lesson_id, q_type, prompt_en, prompt_hi, options_json, sort_order FROM questions WHERE lesson_id = ? ORDER BY sort_order ASC'
    )
    .all(lessonId) as Array<{
    id: string;
    lesson_id: string;
    q_type: string;
    prompt_en: string;
    prompt_hi: string;
    options_json: string;
    sort_order: number;
  }>;

  const progress = db
    .prepare('SELECT status, best_accuracy FROM learning_progress WHERE student_id = ? AND lesson_id = ?')
    .get(req.user!.id, lessonId);

  res.json({
    lesson: {
      ...lesson,
      content: JSON.parse(String(lesson.content_json)),
    },
    questions: questions.map((q) => ({
      id: q.id,
      lessonId: q.lesson_id,
      qType: q.q_type,
      promptEn: q.prompt_en,
      promptHi: q.prompt_hi,
      options: JSON.parse(q.options_json),
      sortOrder: q.sort_order,
    })),
    progress: progress || { status: 'not_started', best_accuracy: 0 },
  });
});

app.post('/api/learning/lessons/:lessonId/complete', requireAuth, requireRole('student'), (req, res) => {
  const { lessonId } = req.params;
  const studentId = req.user!.id;
  const timeSpentSec = Math.max(0, Math.min(7200, Number(req.body?.timeSpentSec) || 120));

  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId) as
    | { id: string; subject_id: string; topic_key: string; title_en: string }
    | undefined;
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }

  const existingProg = db
    .prepare('SELECT status, best_accuracy FROM learning_progress WHERE student_id = ? AND lesson_id = ?')
    .get(studentId, lessonId) as { status: string; best_accuracy: number } | undefined;

  if (!existingProg) {
    db.prepare(
      `INSERT INTO learning_progress (id, student_id, lesson_id, subject_id, topic_key, status, best_accuracy, attempts_count, time_spent_sec, completed_at)
       VALUES (?, ?, ?, ?, ?, 'completed', 0, 1, ?, datetime('now'))`
    ).run(crypto.randomUUID(), studentId, lessonId, lesson.subject_id, lesson.topic_key, timeSpentSec);
  } else {
    db.prepare(
      `UPDATE learning_progress SET status = 'completed', time_spent_sec = time_spent_sec + ?, completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now')
       WHERE student_id = ? AND lesson_id = ?`
    ).run(timeSpentSec, studentId, lessonId);
  }

  // Server-authoritative XP (20 XP per lesson, deduplicated)
  const reward = awardXPAndCoins({
    studentId,
    xpAmount: 20,
    coinsAmount: 10,
    sourceType: 'lesson_complete',
    sourceId: lessonId,
    description: `Completed lesson: ${lesson.title_en}`,
  });

  const dailyResult = reward.duplicate ? { challengeCompletedNow: false, bonusXp: 0 } : incrementDailyChallenge(studentId, { lessons: 1 });
  const smartChallenges = updateSmartChallengeProgress(studentId, {
    lessonId,
    topicKey: lesson.topic_key,
    subjectId: lesson.subject_id,
  });
  const unlockedBadges = evaluateAndUnlockBadges(studentId);
  const updatedProfile = buildUserProfile(studentId);

  res.json({
    reward,
    dailyResult,
    smartChallenges,
    unlockedBadges,
    profile: updatedProfile,
  });
});

app.post('/api/learning/quizzes/:lessonId/submit', requireAuth, requireRole('student'), (req, res) => {
  const { lessonId } = req.params;
  const studentId = req.user!.id;
  const { answers = {}, timeTakenSec = 60, clientAttemptId } = req.body ?? {};

  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId) as
    | { id: string; subject_id: string; topic_key: string; title_en: string; grade: number }
    | undefined;
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }

  // Idempotency check for offline sync replays
  if (typeof clientAttemptId === 'string' && clientAttemptId.length > 0) {
    const dup = db
      .prepare('SELECT * FROM quiz_attempts WHERE student_id = ? AND client_attempt_id = ?')
      .get(studentId, clientAttemptId) as Record<string, unknown> | undefined;
    if (dup) {
      res.json({
        alreadySynced: true,
        score: dup.score,
        totalQuestions: dup.total_questions,
        accuracy: dup.accuracy,
        xpAwarded: dup.xp_awarded,
        coinsAwarded: dup.coins_awarded,
        profile: buildUserProfile(studentId),
      });
      return;
    }
  }

  const questions = db
    .prepare('SELECT * FROM questions WHERE lesson_id = ? ORDER BY sort_order ASC')
    .all(lessonId) as Array<{
    id: string;
    q_type: string;
    prompt_en: string;
    prompt_hi: string;
    correct_answer_json: string;
    explanation_en: string;
    explanation_hi: string;
  }>;

  if (questions.length === 0) {
    res.status(400).json({ error: 'No quiz questions found for this lesson.' });
    return;
  }

  let score = 0;
  const breakdown = questions.map((q) => {
    const correctVal = JSON.parse(q.correct_answer_json);
    const userVal = answers[q.id];
    let isCorrect = false;

    if (q.q_type === 'fill_blank') {
      isCorrect = String(userVal ?? '').trim().toLowerCase() === String(correctVal).trim().toLowerCase();
    } else if (q.q_type === 'match') {
      if (userVal && typeof userVal === 'object' && typeof correctVal === 'object') {
        const keys = Object.keys(correctVal);
        isCorrect = keys.length > 0 && keys.every((k) => userVal[k] === correctVal[k]);
      }
    } else {
      isCorrect = String(userVal ?? '') === String(correctVal);
    }

    if (isCorrect) score++;
    return {
      questionId: q.id,
      isCorrect,
      userAnswer: userVal ?? null,
      correctAnswer: correctVal,
      explanationEn: q.explanation_en,
      explanationHi: q.explanation_hi,
    };
  });

  const accuracy = Math.round((score / questions.length) * 100);
  const isPerfect = score === questions.length;

  // Authoritative server reward rules:
  // Quiz completed = 30 XP (+ 15 coins), Perfect quiz = +50 XP bonus (+ 20 coins)
  // Prevent duplicate first-time quiz completion claims per lesson, plus allow practice XP capped cleanly
  const firstReward = awardXPAndCoins({
    studentId,
    xpAmount: 30,
    coinsAmount: 15,
    sourceType: 'quiz_complete',
    sourceId: lessonId,
    description: `Completed quiz: ${lesson.title_en}`,
  });

  let bonusReward = { awardedXp: 0, awardedCoins: 0, duplicate: true };
  if (isPerfect) {
    bonusReward = awardXPAndCoins({
      studentId,
      xpAmount: 50,
      coinsAmount: 20,
      sourceType: 'quiz_perfect',
      sourceId: lessonId,
      description: `Perfect score bonus on ${lesson.title_en}`,
    });
  }

  const totalXpAwarded = firstReward.awardedXp + bonusReward.awardedXp;
  const totalCoinsAwarded = firstReward.awardedCoins + bonusReward.awardedCoins;

  const attemptId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO quiz_attempts (id, client_attempt_id, student_id, lesson_id, score, total_questions, accuracy, time_taken_sec, xp_awarded, coins_awarded, answers_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    attemptId,
    typeof clientAttemptId === 'string' ? clientAttemptId : null,
    studentId,
    lessonId,
    score,
    questions.length,
    accuracy,
    Math.max(1, Number(timeTakenSec) || 60),
    totalXpAwarded,
    totalCoinsAwarded,
    JSON.stringify(answers)
  );

  // Update learning progress
  const existingProg = db
    .prepare('SELECT best_accuracy, attempts_count FROM learning_progress WHERE student_id = ? AND lesson_id = ?')
    .get(studentId, lessonId) as { best_accuracy: number; attempts_count: number } | undefined;

  if (!existingProg) {
    db.prepare(
      `INSERT INTO learning_progress (id, student_id, lesson_id, subject_id, topic_key, status, best_accuracy, attempts_count, time_spent_sec, completed_at)
       VALUES (?, ?, ?, ?, ?, 'completed', ?, 1, ?, datetime('now'))`
    ).run(
      crypto.randomUUID(),
      studentId,
      lessonId,
      lesson.subject_id,
      lesson.topic_key,
      accuracy,
      Math.max(1, Number(timeTakenSec) || 60)
    );
  } else {
    db.prepare(
      `UPDATE learning_progress SET status = 'completed', best_accuracy = MAX(best_accuracy, ?), attempts_count = attempts_count + 1,
       time_spent_sec = time_spent_sec + ?, completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now')
       WHERE student_id = ? AND lesson_id = ?`
    ).run(accuracy, Math.max(1, Number(timeTakenSec) || 60), studentId, lessonId);
  }

  // Update Personalized Learning Engine recommendation
  const studentSp = db.prepare('SELECT grade FROM student_profiles WHERE user_id = ?').get(studentId) as { grade: number };
  updateRecommendationsForTopic({
    studentId,
    subjectId: lesson.subject_id,
    topicKey: lesson.topic_key,
    accuracy,
    grade: studentSp?.grade ?? 7,
  });

  const dailyResult = incrementDailyChallenge(studentId, { questions: questions.length });
  const smartChallenges = updateSmartChallengeProgress(studentId, {
    lessonId,
    topicKey: lesson.topic_key,
    subjectId: lesson.subject_id,
  });
  const unlockedBadges = evaluateAndUnlockBadges(studentId);

  res.json({
    attemptId,
    score,
    totalQuestions: questions.length,
    accuracy,
    isPerfect,
    xpAwarded: totalXpAwarded + dailyResult.bonusXp + smartChallenges.smartBonusAwardedNow,
    coinsAwarded: totalCoinsAwarded,
    duplicateRewardSkipped: firstReward.duplicate && (!isPerfect || bonusReward.duplicate),
    dailyResult,
    smartChallenges,
    unlockedBadges,
    breakdown,
    profile: buildUserProfile(studentId),
  });
});

// ==========================================
// OFFLINE PACKAGE & SYNC ROUTES
// ==========================================

app.get('/api/offline/lesson-bundle/:lessonId', requireAuth, (req, res) => {
  const { lessonId } = req.params;
  const lesson = db
    .prepare(
      `SELECT l.*, c.title_en as chapter_title_en, c.title_hi as chapter_title_hi,
              s.name_en as subject_name_en, s.name_hi as subject_name_hi
       FROM lessons l
       JOIN chapters c ON c.id = l.chapter_id
       JOIN subjects s ON s.id = l.subject_id
       WHERE l.id = ?`
    )
    .get(lessonId) as Record<string, unknown> | undefined;

  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }

  const questions = db
    .prepare('SELECT * FROM questions WHERE lesson_id = ? ORDER BY sort_order ASC')
    .all(lessonId) as Array<Record<string, unknown>>;

  res.json({
    lesson: {
      ...lesson,
      content: JSON.parse(String(lesson.content_json)),
    },
    questions: questions.map((q) => ({
      id: q.id,
      lessonId: q.lesson_id,
      qType: q.q_type,
      promptEn: q.prompt_en,
      promptHi: q.prompt_hi,
      options: JSON.parse(String(q.options_json)),
      // Included in offline bundle for offline grading, verified by server on sync!
      correctAnswer: JSON.parse(String(q.correct_answer_json)),
      explanationEn: q.explanation_en,
      explanationHi: q.explanation_hi,
      sortOrder: q.sort_order,
    })),
    downloadedAt: new Date().toISOString(),
  });
});

// ==========================================
// GYAANMITRA AI TUTOR ROUTES
// ==========================================

app.get('/api/ai/status', requireAuth, (_req, res) => {
  res.json(getConfiguredAIProvider());
});

app.get('/api/tutor/history', requireAuth, requireRole('student'), (req, res) => {
  const messages = db
    .prepare('SELECT id, role, message, language, subject_context, created_at FROM tutor_conversations WHERE student_id = ? ORDER BY created_at ASC LIMIT 40')
    .all(req.user!.id);
  res.json({ messages });
});

app.post('/api/tutor/chat', requireAuth, requireRole('student'), rateLimit('tutor', 20, 60_000), async (req, res) => {
  const { question, language, mode, subjectContext, chapterContext, lessonContext, lessonId, model } = req.body ?? {};
  if (typeof question !== 'string' || question.trim().length < 2 || question.length > 600) {
    res.status(400).json({ error: 'Please enter a study question between 2 and 600 characters.' });
    return;
  }

  const studentId = req.user!.id;
  const sp = db.prepare('SELECT grade FROM student_profiles WHERE user_id = ?').get(studentId) as { grade: number } | undefined;
  const lang = language === 'hi' ? 'hi' : 'en';

  const history = db
    .prepare('SELECT role, message FROM tutor_conversations WHERE student_id = ? ORDER BY created_at DESC LIMIT 8')
    .all(studentId) as Array<{ role: 'user' | 'assistant'; message: string }>;
  history.reverse();

  db.prepare(
    'INSERT INTO tutor_conversations (id, student_id, role, message, language, subject_context) VALUES (?, ?, \'user\', ?, ?, ?)'
  ).run(crypto.randomUUID(), studentId, question.trim(), lang, String(subjectContext || ''));

  const tutorReply = await askGyaanMitra({
    studentId,
    studentName: req.user!.fullName.split(' ')[0],
    grade: sp?.grade ?? 7,
    language: lang,
    mode,
    subjectContext: typeof subjectContext === 'string' ? subjectContext : undefined,
    chapterContext: typeof chapterContext === 'string' ? chapterContext : undefined,
    lessonContext: typeof lessonContext === 'string' ? lessonContext : undefined,
    lessonId: typeof lessonId === 'string' ? lessonId : undefined,
    model: typeof model === 'string' ? model : undefined,
    question: question.trim(),
    history,
  });

  db.prepare(
    'INSERT INTO tutor_conversations (id, student_id, role, message, language, subject_context) VALUES (?, ?, \'assistant\', ?, ?, ?)'
  ).run(crypto.randomUUID(), studentId, tutorReply.reply, lang, String(tutorReply.contextUsed.subjectContext || ''));

  const dailyResult = incrementDailyChallenge(studentId, { tutor: 1 });
  const smartChallenges = updateSmartChallengeProgress(studentId, { tutorAsked: true });
  const unlockedBadges = evaluateAndUnlockBadges(studentId);

  res.json({
    ...tutorReply,
    dailyResult,
    smartChallenges,
    unlockedBadges,
    profile: buildUserProfile(studentId),
  });
});

// ==========================================
// ADAPTIVE AI QUIZ GENERATOR & GRADING
// ==========================================

app.post('/api/quizzes/generate', requireAuth, rateLimit('quiz-gen', 15, 60_000), async (req, res) => {
  const { topic = 'Fractions', subjectId = 'sub-math', subjectName, difficulty = 'medium', count = 4, language = 'en', model } = req.body ?? {};
  const safeTopic = String(topic).trim().slice(0, 80) || 'Fractions';
  const safeDifficulty = ['easy', 'medium', 'hard'].includes(String(difficulty))
    ? (String(difficulty) as 'easy' | 'medium' | 'hard')
    : 'medium';
  const safeLang = language === 'hi' ? 'hi' : 'en';
  const safeCount = Math.min(5, Math.max(3, Number(count) || 4));

  let grade = 7;
  if (req.user!.role === 'student') {
    const sp = db.prepare('SELECT grade FROM student_profiles WHERE user_id = ?').get(req.user!.id) as { grade: number } | undefined;
    if (sp) grade = sp.grade;
  }

  const subRow = db
    .prepare('SELECT id, name_en FROM subjects WHERE id = ? OR slug = ?')
    .get(String(subjectId), String(subjectId)) as { id: string; name_en: string } | undefined;

  const quiz = await generateAdaptiveQuiz({
    topic: safeTopic,
    subjectName: typeof subjectName === 'string' && subjectName.trim() ? subjectName.trim() : subRow?.name_en || 'Mathematics',
    grade,
    difficulty: safeDifficulty,
    count: safeCount,
    language: safeLang,
    model: typeof model === 'string' ? model : undefined,
  });

  const quizId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO generated_quizzes (id, creator_id, subject_id, topic_key, grade, difficulty, language, questions_json, provider, validated)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    quizId,
    req.user!.id,
    subRow?.id ?? null,
    quiz.topic,
    grade,
    quiz.difficulty,
    quiz.language,
    JSON.stringify(quiz.questions),
    quiz.provider
  );

  // Never send correct_answer before submission!
  const clientQuestions = quiz.questions.map(({ correct_answer: _hidden, ...rest }) => rest);

  res.status(201).json({
    quizId,
    topic: quiz.topic,
    subjectId: subRow?.id ?? null,
    subjectName: subRow?.name_en || subjectName || 'Mathematics',
    difficulty: quiz.difficulty,
    language: quiz.language,
    provider: quiz.provider,
    model: quiz.model,
    isFallback: quiz.isFallback,
    questions: clientQuestions,
  });
});

app.post('/api/quizzes/generated/:quizId/submit', requireAuth, requireRole('student'), rateLimit('quiz-submit', 20, 60_000), (req, res) => {
  const { quizId } = req.params;
  const studentId = req.user!.id;
  const answers = (req.body?.answers ?? {}) as Record<string, string>;

  const quizRow = db.prepare('SELECT * FROM generated_quizzes WHERE id = ?').get(quizId) as
    | {
        id: string;
        subject_id: string | null;
        topic_key: string;
        grade: number;
        questions_json: string;
      }
    | undefined;

  if (!quizRow) {
    res.status(404).json({ error: 'Generated quiz not found.' });
    return;
  }

  const questions = JSON.parse(quizRow.questions_json) as GeneratedQuestionItem[];
  let score = 0;
  const breakdown = questions.map((q) => {
    const userAnswer = String(answers[q.id] ?? '').trim();
    const isCorrect = userAnswer === q.correct_answer;
    if (isCorrect) score++;
    return {
      questionId: q.id,
      question: q.question,
      isCorrect,
      userAnswer: userAnswer || null,
      correctAnswer: q.correct_answer,
      explanation: q.explanation,
    };
  });

  const accuracy = Math.round((score / questions.length) * 100);

  const existingAttempt = db
    .prepare('SELECT id FROM generated_quiz_attempts WHERE quiz_id = ? AND student_id = ?')
    .get(quizId, studentId);

  let xpAwarded = 0;
  let coinsAwarded = 0;
  if (!existingAttempt) {
    const baseXp = accuracy >= 80 ? 35 : 20;
    const baseCoins = accuracy >= 80 ? 15 : 8;
    const reward = awardXPAndCoins({
      studentId,
      xpAmount: baseXp,
      coinsAmount: baseCoins,
      sourceType: 'adaptive_quiz',
      sourceId: quizId,
      description: `Completed Adaptive AI Quiz: ${quizRow.topic_key}`,
    });
    xpAwarded = reward.awardedXp;
    coinsAwarded = reward.awardedCoins;

    db.prepare(
      `INSERT INTO generated_quiz_attempts (id, quiz_id, student_id, score, total_questions, accuracy, xp_awarded, answers_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), quizId, studentId, score, questions.length, accuracy, xpAwarded, JSON.stringify(answers));
  }

  if (quizRow.subject_id) {
    updateRecommendationsForTopic({
      studentId,
      subjectId: quizRow.subject_id,
      topicKey: quizRow.topic_key,
      accuracy,
      grade: quizRow.grade,
    });
  }

  const dailyResult = incrementDailyChallenge(studentId, { questions: questions.length });
  const smartChallenges = updateSmartChallengeProgress(studentId, {
    topicKey: quizRow.topic_key,
    subjectId: quizRow.subject_id ?? undefined,
    adaptiveQuizCompleted: true,
  });
  const unlockedBadges = evaluateAndUnlockBadges(studentId);

  res.json({
    quizId,
    score,
    totalQuestions: questions.length,
    accuracy,
    xpAwarded: xpAwarded + dailyResult.bonusXp + smartChallenges.smartBonusAwardedNow,
    coinsAwarded,
    alreadySubmitted: Boolean(existingAttempt),
    breakdown,
    dailyResult,
    smartChallenges,
    unlockedBadges,
    profile: buildUserProfile(studentId),
  });
});

// ==========================================
// TEACHER DASHBOARD ROUTES (RBAC + OWNERSHIP)
// ==========================================

app.get('/api/teacher/overview', requireAuth, requireRole('teacher'), (req, res) => {
  const teacherId = req.user!.id;
  const tp = db
    .prepare('SELECT assigned_class_ids_json, subject_specialty FROM teacher_profiles WHERE user_id = ?')
    .get(teacherId) as { assigned_class_ids_json: string; subject_specialty: string } | undefined;

  const assignedClassIds: string[] = JSON.parse(tp?.assigned_class_ids_json || '[]');
  if (assignedClassIds.length === 0) {
    res.json({ classes: [], students: [], subjectAnalytics: [], topicGaps: [], assignments: [], lessons: [] });
    return;
  }

  const placeholders = assignedClassIds.map(() => '?').join(',');

  const classes = db
    .prepare(`SELECT * FROM classes WHERE id IN (${placeholders})`)
    .all(...assignedClassIds);

  const students = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.preferred_language, sp.grade, sp.class_id, sp.xp, sp.coins, sp.streak_days,
              COALESCE(ROUND(AVG(lp.best_accuracy)), 0) as avg_accuracy,
              COUNT(CASE WHEN lp.status = 'completed' THEN 1 END) as completed_lessons
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN learning_progress lp ON lp.student_id = u.id
       WHERE u.role = 'student' AND sp.class_id IN (${placeholders})
       GROUP BY u.id
       ORDER BY sp.xp DESC`
    )
    .all(...assignedClassIds) as Array<Record<string, unknown>>;

  const subjectAnalytics = db
    .prepare(
      `SELECT s.id, s.name_en, s.name_hi,
              COALESCE(ROUND(AVG(lp.best_accuracy)), 0) as avg_accuracy,
              COUNT(lp.id) as attempts
       FROM subjects s
       LEFT JOIN learning_progress lp ON lp.subject_id = s.id
       AND lp.student_id IN (SELECT user_id FROM student_profiles WHERE class_id IN (${placeholders}))
       GROUP BY s.id
       ORDER BY s.sort_order ASC`
    )
    .all(...assignedClassIds);

  const topicGaps = db
    .prepare(
      `SELECT lp.topic_key, ROUND(AVG(lp.best_accuracy)) as avg_accuracy, COUNT(DISTINCT lp.student_id) as student_count
       FROM learning_progress lp
       JOIN student_profiles sp ON sp.user_id = lp.student_id
       WHERE sp.class_id IN (${placeholders})
       GROUP BY lp.topic_key
       ORDER BY avg_accuracy ASC`
    )
    .all(...assignedClassIds);

  const assignments = db
    .prepare(
      `SELECT a.*, c.name as class_name, l.title_en as lesson_title_en, l.title_hi as lesson_title_hi
       FROM assignments a
       JOIN classes c ON c.id = a.class_id
       JOIN lessons l ON l.id = a.lesson_id
       WHERE a.teacher_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(teacherId);

  const lessons = db.prepare('SELECT id, title_en, title_hi, subject_id, topic_key FROM lessons ORDER BY sort_order ASC').all();

  res.json({
    classes,
    students,
    subjectAnalytics,
    topicGaps,
    assignments,
    lessons,
  });
});

app.get('/api/teacher/students/:studentId', requireAuth, requireRole('teacher'), (req, res) => {
  const { studentId } = req.params;
  const tp = db
    .prepare('SELECT assigned_class_ids_json FROM teacher_profiles WHERE user_id = ?')
    .get(req.user!.id) as { assigned_class_ids_json: string } | undefined;
  const assignedClassIds: string[] = JSON.parse(tp?.assigned_class_ids_json || '[]');

  const sp = db.prepare('SELECT class_id FROM student_profiles WHERE user_id = ?').get(studentId) as
    | { class_id: string }
    | undefined;
  if (!sp || !assignedClassIds.includes(sp.class_id)) {
    res.status(403).json({ error: 'Student is not in your assigned classes.' });
    return;
  }

  const profile = buildUserProfile(studentId);
  const progress = db
    .prepare(
      `SELECT lp.*, l.title_en, l.title_hi, s.name_en as subject_name_en
       FROM learning_progress lp
       JOIN lessons l ON l.id = lp.lesson_id
       JOIN subjects s ON s.id = lp.subject_id
       WHERE lp.student_id = ?`
    )
    .all(studentId);
  const recommendations = db.prepare('SELECT * FROM recommendations WHERE student_id = ?').all(studentId);

  res.json({ profile, progress, recommendations });
});

app.post('/api/teacher/assignments', requireAuth, requireRole('teacher'), (req, res) => {
  const { classId, lessonId, title, dueDate } = req.body ?? {};
  const tp = db
    .prepare('SELECT assigned_class_ids_json FROM teacher_profiles WHERE user_id = ?')
    .get(req.user!.id) as { assigned_class_ids_json: string } | undefined;
  const assignedClassIds: string[] = JSON.parse(tp?.assigned_class_ids_json || '[]');

  if (!assignedClassIds.includes(String(classId))) {
    res.status(403).json({ error: 'You can only assign work to your assigned classes.' });
    return;
  }
  if (typeof title !== 'string' || title.trim().length < 3 || typeof lessonId !== 'string') {
    res.status(400).json({ error: 'Assignment title and lesson are required.' });
    return;
  }

  const id = crypto.randomUUID();
  db.prepare('INSERT INTO assignments (id, teacher_id, class_id, lesson_id, title, due_date) VALUES (?, ?, ?, ?, ?, ?)').run(
    id,
    req.user!.id,
    classId,
    lessonId,
    title.trim(),
    typeof dueDate === 'string' && dueDate ? dueDate : new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10)
  );
  res.status(201).json({ id });
});

app.get('/api/teacher/ai-insights', requireAuth, requireRole('teacher'), rateLimit('teacher-ai', 15, 60_000), async (req, res) => {
  const teacherId = req.user!.id;
  const tp = db
    .prepare('SELECT assigned_class_ids_json FROM teacher_profiles WHERE user_id = ?')
    .get(teacherId) as { assigned_class_ids_json: string } | undefined;

  const assignedClassIds: string[] = JSON.parse(tp?.assigned_class_ids_json || '[]');
  if (assignedClassIds.length === 0) {
    res.json({
      metrics: { classNames: [], totalStudents: 0, averageAccuracy: 0, weakTopics: [], strugglingStudents: [] },
      summary: 'No classes are assigned yet.',
      provider: 'fallback',
      isFallback: true,
    });
    return;
  }

  const placeholders = assignedClassIds.map(() => '?').join(',');
  const classes = db.prepare(`SELECT name FROM classes WHERE id IN (${placeholders})`).all(...assignedClassIds) as Array<{
    name: string;
  }>;

  const students = db
    .prepare(
      `SELECT u.full_name, COALESCE(ROUND(AVG(CASE WHEN lp.best_accuracy > 0 THEN lp.best_accuracy END)), 0) as avg_accuracy
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN learning_progress lp ON lp.student_id = u.id
       WHERE u.role = 'student' AND sp.class_id IN (${placeholders})
       GROUP BY u.id`
    )
    .all(...assignedClassIds) as Array<{ full_name: string; avg_accuracy: number }>;

  const topicGaps = db
    .prepare(
      `SELECT lp.topic_key, ROUND(AVG(lp.best_accuracy)) as avg_accuracy, COUNT(DISTINCT lp.student_id) as student_count
       FROM learning_progress lp
       JOIN student_profiles sp ON sp.user_id = lp.student_id
       WHERE sp.class_id IN (${placeholders}) AND lp.best_accuracy > 0
       GROUP BY lp.topic_key
       HAVING avg_accuracy < 75
       ORDER BY avg_accuracy ASC`
    )
    .all(...assignedClassIds) as Array<{ topic_key: string; avg_accuracy: number; student_count: number }>;

  const gradedStudents = students.filter((s) => s.avg_accuracy > 0);
  const averageAccuracy =
    gradedStudents.length > 0
      ? Math.round(gradedStudents.reduce((acc, s) => acc + s.avg_accuracy, 0) / gradedStudents.length)
      : 0;

  const metrics = {
    classNames: classes.map((c) => c.name),
    totalStudents: students.length,
    averageAccuracy,
    weakTopics: topicGaps.map((t) => ({
      topic: t.topic_key,
      avgAccuracy: Math.round(t.avg_accuracy),
      studentsCount: t.student_count,
    })),
    strugglingStudents: students
      .filter((s) => s.avg_accuracy > 0 && s.avg_accuracy < 68)
      .map((s) => ({ name: s.full_name, avgAccuracy: Math.round(s.avg_accuracy) })),
  };

  const insights = await generateTeacherClassInsights(metrics);
  res.json({ metrics, ...insights });
});

// ==========================================
// PARENT DASHBOARD ROUTES (OWNERSHIP CHECK)
// ==========================================

app.get('/api/parent/overview', requireAuth, requireRole('parent'), (req, res) => {
  const pp = db
    .prepare('SELECT linked_student_ids_json FROM parent_profiles WHERE user_id = ?')
    .get(req.user!.id) as { linked_student_ids_json: string } | undefined;

  const linkedIds: string[] = JSON.parse(pp?.linked_student_ids_json || '[]');
  if (linkedIds.length === 0) {
    res.json({ children: [] });
    return;
  }

  const children = linkedIds
    .map((childId) => {
      const profile = buildUserProfile(childId);
      if (!profile) return null;
      const progress = db
        .prepare(
          `SELECT lp.*, l.title_en, l.title_hi, s.name_en as subject_en, s.name_hi as subject_hi
           FROM learning_progress lp
           JOIN lessons l ON l.id = lp.lesson_id
           JOIN subjects s ON s.id = lp.subject_id
           WHERE lp.student_id = ?
           ORDER BY lp.updated_at DESC`
        )
        .all(childId);
      const badges = db
        .prepare(
          `SELECT b.*, sb.earned_at FROM badges b
           JOIN student_badges sb ON sb.badge_id = b.id
           WHERE sb.student_id = ? ORDER BY sb.earned_at DESC`
        )
        .all(childId);
      const recommendations = db
        .prepare(
          `SELECT r.*, s.name_en as subject_en, s.name_hi as subject_hi
           FROM recommendations r
           JOIN subjects s ON s.id = r.subject_id
           WHERE r.student_id = ?`
        )
        .all(childId);
      const recentXp = db
        .prepare('SELECT * FROM xp_transactions WHERE student_id = ? ORDER BY created_at DESC LIMIT 6')
        .all(childId);
      return { profile, progress, badges, recommendations, recentXp };
    })
    .filter(Boolean);

  res.json({ children });
});

app.get('/api/parent/ai-report/:studentId', requireAuth, requireRole('parent'), rateLimit('parent-ai', 15, 60_000), async (req, res) => {
  const { studentId } = req.params;
  const pp = db
    .prepare('SELECT linked_student_ids_json FROM parent_profiles WHERE user_id = ?')
    .get(req.user!.id) as { linked_student_ids_json: string } | undefined;

  const linkedIds: string[] = JSON.parse(pp?.linked_student_ids_json || '[]');
  if (!linkedIds.includes(studentId)) {
    res.status(403).json({ error: 'You are not authorized to view reports for this student.' });
    return;
  }

  const profile = buildUserProfile(studentId);
  if (!profile || !('studentProfile' in profile) || !profile.studentProfile) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }

  const lang = req.query.lang === 'hi' ? 'hi' : req.query.lang === 'en' ? 'en' : req.user!.preferredLanguage;
  const learningProfile = buildPersonalizedLearningProfile(studentId);
  const completedLessons = (
    db
      .prepare("SELECT COUNT(*) as c FROM learning_progress WHERE student_id = ? AND status = 'completed'")
      .get(studentId) as { c: number }
  ).c;

  const metrics = {
    studentName: profile.fullName,
    grade: profile.studentProfile.grade,
    language: lang,
    xp: profile.studentProfile.xp,
    streakDays: profile.studentProfile.streakDays,
    completedLessons,
    averageAccuracy: learningProfile.overallAccuracy,
    strongTopics: learningProfile.strongSubjects.map((s) => `${s.nameEn} (${s.avgAccuracy}%)`),
    weakTopics: learningProfile.learningGaps.map((g) => `${g.topicKey} (${g.accuracy}%)`),
  };

  const result = await generateParentWeeklyReport(metrics);
  res.json({ metrics, ...result });
});

// ==========================================
// ADMIN DASHBOARD ROUTES (RBAC + AUDIT LOGS)
// ==========================================

app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const schools = db.prepare('SELECT * FROM schools').all();
  const classes = db.prepare('SELECT * FROM classes ORDER BY grade ASC').all();
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY sort_order ASC').all();
  const users = db
    .prepare('SELECT id, email, full_name, role, school_id, preferred_language, is_demo, created_at FROM users ORDER BY created_at DESC')
    .all();
  const lessons = db
    .prepare(
      `SELECT l.id, l.title_en, l.title_hi, l.grade, l.topic_key, l.difficulty, s.name_en as subject_name
       FROM lessons l JOIN subjects s ON s.id = l.subject_id ORDER BY s.sort_order ASC, l.sort_order ASC`
    )
    .all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 20').all();
  const stats = {
    totalUsers: users.length,
    totalStudents: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as { c: number }).c,
    totalLessons: lessons.length,
    totalCompletions: (
      db.prepare("SELECT COUNT(*) as c FROM learning_progress WHERE status = 'completed'").get() as { c: number }
    ).c,
  };

  res.json({ schools, classes, subjects, users, lessons, auditLogs, stats });
});

app.patch('/api/admin/users/:userId/role', requireAuth, requireRole('admin'), (req, res) => {
  const { userId } = req.params;
  const { role } = req.body ?? {};
  if (!['student', 'teacher', 'parent', 'admin'].includes(String(role))) {
    res.status(400).json({ error: 'Invalid role' });
    return;
  }
  if (userId === req.user!.id) {
    res.status(400).json({ error: 'You cannot change your own active admin role.' });
    return;
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId);
  logAudit(req.user!.id, 'UPDATE_ROLE', 'user', userId, `Changed role to ${role}`);
  res.json({ ok: true });
});

app.post('/api/admin/lessons', requireAuth, requireRole('admin'), (req, res) => {
  const { subjectId, grade, titleEn, titleHi, topicKey, difficulty, summaryEn } = req.body ?? {};
  if (!subjectId || !titleEn || !topicKey) {
    res.status(400).json({ error: 'Subject, title, and topic are required.' });
    return;
  }

  let chapter = db
    .prepare('SELECT id FROM chapters WHERE subject_id = ? LIMIT 1')
    .get(subjectId) as { id: string } | undefined;
  if (!chapter) {
    const chId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO chapters (id, subject_id, grade, title_en, title_hi, description_en, description_hi, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    ).run(chId, subjectId, Number(grade) || 7, topicKey, topicKey, '', '');
    chapter = { id: chId };
  }

  const lessonId = crypto.randomUUID();
  const content = {
    image: '/src/assets/images/hero_learning_adventure_1795416849901.jpg',
    simulationType: 'concept-cards',
    sections: [
      {
        heading_en: titleEn,
        heading_hi: titleHi || titleEn,
        body_en: summaryEn || `Interactive exploration of ${topicKey} for Class ${grade || 7}.`,
        body_hi: summaryEn || `${topicKey} का संवादात्मक अध्ययन।`,
        example_en: 'Explore with real-world examples from Indian daily life.',
        example_hi: 'दैनिक जीवन के उदाहरणों के साथ सीखें।',
      },
    ],
    checkpoint: {
      question_en: `Quick check: Have you reviewed the core idea of ${topicKey}?`,
      question_hi: `त्वरित जाँच: क्या आपने ${topicKey} की मुख्य बात समझी?`,
      options_en: ['Yes, ready for quiz', 'Need one more look'],
      options_hi: ['हाँ, प्रश्नोत्तरी के लिए तैयार', 'एक बार फिर देखें'],
      correctIndex: 0,
      hint_en: 'Select Yes once you finish reading.',
      hint_hi: 'पढ़ने के बाद हाँ चुनें।',
    },
  };

  db.prepare(
    'INSERT INTO lessons (id, chapter_id, subject_id, grade, title_en, title_hi, topic_key, difficulty, duration_min, xp_reward, sort_order, content_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 8, 20, 99, ?)'
  ).run(
    lessonId,
    chapter.id,
    subjectId,
    Math.min(10, Math.max(6, Number(grade) || 7)),
    String(titleEn).trim(),
    String(titleHi || titleEn).trim(),
    String(topicKey).trim(),
    ['foundational', 'practice', 'advanced'].includes(String(difficulty)) ? difficulty : 'foundational',
    JSON.stringify(content)
  );

  logAudit(req.user!.id, 'CREATE_LESSON', 'lesson', lessonId, `Created ${titleEn}`);
  res.status(201).json({ id: lessonId });
});

// ==========================================
// SERVER BOOTSTRAP (VITE MIDDLEWARE IN DEV)
// ==========================================

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`GyaanQuest server listening on http://localhost:${PORT}`);
  });
}

startServer();
