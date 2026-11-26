import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { Lang } from '../lib/i18n';
import {
  getSupabaseAuthConfig,
  resetPasswordWithToken,
  sendEmailOtp,
  sendForgotPasswordOtp,
  sendSignupOtp,
  verifyEmailOtp,
  verifyForgotPasswordOtp,
  verifySignupOtp,
  type EmailDeliveryMode,
  type SupabaseAuthConfig,
} from '../lib/supabase';
import type { UserRole, UserSession } from '../types';
import { KnowledgeDiorama3D } from './KnowledgeDiorama3D';
import { MotionReveal, TiltCard3D } from './MotionUI';
import { OtpCodeInput } from './OtpCodeInput';
import { PWAInstallButton } from './PWAControls';

interface AuthScreenProps {
  lang: Lang;
  onLanguageChange: (lang: Lang) => void;
  onAuthenticated: (user: UserSession) => void;
}

type AuthMode = 'otp' | 'login' | 'register' | 'forgot';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  lang,
  onLanguageChange,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthMode>('otp');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'student' | 'teacher' | 'parent'>('student');
  const [grade, setGrade] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Email OTP delivery config
  const [supaConfig, setSupaConfig] = useState<SupabaseAuthConfig | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);

  // Quick Passwordless OTP state
  const [otpStep, setOtpStep] = useState<'email' | 'code'>('email');
  const [otpCode, setOtpCode] = useState('');
  const [showNewUserOptions, setShowNewUserOptions] = useState(false);

  // Create Account (OTP-verified signup) state
  const [registerStep, setRegisterStep] = useState<'details' | 'otp'>('details');
  const [registerOtp, setRegisterOtp] = useState('');

  // Forgot Password (3-step OTP reset) state
  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'newPassword'>('email');
  const [forgotOtp, setForgotOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  useEffect(() => {
    getSupabaseAuthConfig()
      .then(setSupaConfig)
      .catch(() =>
        setSupaConfig({
          configured: false,
          url: null,
          anonKey: null,
          mode: 'preview',
          emailDelivery: 'preview',
          directEmailConfigured: false,
        })
      );
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const clearTransientOtpState = () => {
    setError(null);
    setOtpNotice(null);
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    clearTransientOtpState();
    if (next === 'otp') {
      setOtpStep('email');
      setOtpCode('');
    } else if (next === 'register') {
      setRegisterStep('details');
      setRegisterOtp('');
    } else if (next === 'forgot') {
      setForgotStep('email');
      setForgotOtp('');
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  const formatOtpDeliveryNotice = (targetEmail: string, deliveryMode: EmailDeliveryMode) => {
    if (deliveryMode === 'smtp' || deliveryMode === 'resend' || deliveryMode === 'supabase') {
      return lang === 'hi'
        ? `सत्यापन कोड ${targetEmail} पर भेज दिया गया है। कृपया अपना ईमेल इनबॉक्स (या स्पैम फ़ोल्डर) जाँचें।`
        : `A 6-digit verification code has been sent to ${targetEmail}. Please check your email inbox (or spam folder).`;
    }
    return lang === 'hi'
      ? `सत्यापन कोड ${targetEmail} पर भेजा गया है (डेवलपमेंट मोड: सर्वर कंसोल जाँचें या Settings → Secrets में SMTP जोड़ें)।`
      : `Verification code sent to ${targetEmail} (Dev mode: check server console or add SMTP/Resend in Secrets for live emails).`;
  };

  // 1. Quick Email OTP handlers
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError(lang === 'hi' ? 'कृपया सही ईमेल पता लिखें।' : 'Please enter a valid email address.');
      return;
    }

    clearTransientOtpState();
    setLoading(true);
    try {
      const res = await sendEmailOtp(trimmed, lang);
      setOtpStep('code');
      setOtpCode('');
      setResendCooldown(30);
      setOtpNotice(formatOtpDeliveryNotice(trimmed, res.mode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOtp = otpCode.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setError(lang === 'hi' ? 'कृपया 6-अंकों का OTP कोड दर्ज करें।' : 'Please enter the 6-digit OTP code.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await verifyEmailOtp({
        email,
        otp: cleanedOtp,
        fullName: fullName.trim() || undefined,
        role,
        grade,
        preferredLanguage: lang,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Password Sign-In handler
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  // 3. Create Account with Email OTP (2-step)
  const handleSendSignupOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setError(lang === 'hi' ? 'कृपया अपना पूरा नाम दर्ज करें।' : 'Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(lang === 'hi' ? 'कृपया सही ईमेल पता दर्ज करें।' : 'Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError(
        lang === 'hi'
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
          : 'Password must be at least 6 characters.'
      );
      return;
    }

    clearTransientOtpState();
    setLoading(true);
    try {
      const res = await sendSignupOtp({
        email: trimmedEmail,
        fullName: trimmedName,
        password,
        language: lang,
      });
      setRegisterStep('otp');
      setRegisterOtp('');
      setResendCooldown(30);
      setOtpNotice(formatOtpDeliveryNotice(trimmedEmail, res.mode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send registration OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOtp = registerOtp.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setError(lang === 'hi' ? 'कृपया 6-अंकों का OTP दर्ज करें।' : 'Please enter the 6-digit OTP code.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await verifySignupOtp({
        email,
        otp: cleanedOtp,
        fullName,
        password,
        role,
        grade,
        preferredLanguage: lang,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify registration OTP.');
    } finally {
      setLoading(false);
    }
  };

  // 4. Forgot Password with Email OTP (3-step)
  const handleSendForgotOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(lang === 'hi' ? 'कृपया सही ईमेल पता दर्ज करें।' : 'Please enter a valid email address.');
      return;
    }

    clearTransientOtpState();
    setLoading(true);
    try {
      const res = await sendForgotPasswordOtp({ email: trimmedEmail, language: lang });
      setForgotStep('otp');
      setForgotOtp('');
      setResendCooldown(30);
      setOtpNotice(formatOtpDeliveryNotice(trimmedEmail, res.mode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send password reset OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOtp = forgotOtp.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setError(lang === 'hi' ? 'कृपया 6-अंकों का OTP दर्ज करें।' : 'Please enter the 6-digit OTP code.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await verifyForgotPasswordOtp({ email, otp: cleanedOtp });
      setResetToken(res.resetToken);
      setForgotStep('newPassword');
      setOtpNotice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired reset OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompletePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError(
        lang === 'hi'
          ? 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
          : 'New password must be at least 6 characters.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(lang === 'hi' ? 'दोनों पासवर्ड मेल नहीं खा रहे हैं।' : 'Passwords do not match.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await resetPasswordWithToken({
        resetToken,
        newPassword,
        confirmPassword,
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoRole: UserRole) => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role: demoRole }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login unavailable');
    } finally {
      setLoading(false);
    }
  };

  const demoAccounts: Array<{
    role: UserRole;
    name: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      role: 'student',
      name: 'Ravi Kumar',
      subtitle: 'Class 7 · Hindi · Fractions · 420 XP',
      icon: <GraduationCap className="w-5 h-5 text-[#5146E5]" />,
    },
    {
      role: 'teacher',
      name: 'Meena Sharma',
      subtitle: 'Teacher · Class 7 & 8 Analytics',
      icon: <BookOpen className="w-5 h-5 text-[#36B879]" />,
    },
    {
      role: 'parent',
      name: 'Suresh Kumar',
      subtitle: 'Parent · Linked to Ravi Kumar',
      icon: <Users className="w-5 h-5 text-[#8065F5]" />,
    },
    {
      role: 'admin',
      name: 'Dr. Arvind Verma',
      subtitle: 'School Admin · Saraswati Vidyalaya',
      icon: <ShieldCheck className="w-5 h-5 text-[#D97706]" />,
    },
  ];

  const activeEmailDelivery = supaConfig?.emailDelivery || 'preview';
  const liveEmailReady =
    activeEmailDelivery === 'smtp' ||
    activeEmailDelivery === 'resend' ||
    activeEmailDelivery === 'supabase';

  const renderEmailDeliveryBanner = () => {
    if (!supaConfig) return null;
    if (mode !== 'otp' && mode !== 'register' && mode !== 'forgot') return null;

    return (
      <div
        className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 ${
          liveEmailReady
            ? 'border-[#36B879]/30 bg-[#36B879]/10 text-[#1F7A4D]'
            : 'border-[#5146E5]/25 bg-[#5146E5]/8 text-[#5146E5]'
        }`}
      >
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>
          {liveEmailReady
            ? lang === 'hi'
              ? 'लाइव ईमेल OTP सक्रिय · आपके ईमेल इनबॉक्स में कोड भेजा जाएगा'
              : 'Live Email OTP Active · Verification code will be sent to your email inbox'
            : lang === 'hi'
              ? 'ईमेल OTP भेजा जाएगा · अपने ईमेल इनबॉक्स की जाँच करें (या सेटिंग्स में SMTP जोड़ें)'
              : 'Email OTP will be sent to your inbox · Check your registered email'}
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#20243A] flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="border-b border-[#20243A]/8 bg-white/90 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-xl font-extrabold tracking-tight text-[#5146E5] font-display whitespace-nowrap shrink-0">
            GyaanQuest
          </div>

          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-[#777B8C]">
            <span>Learn · Play · Grow</span>
            <span aria-hidden="true">·</span>
            <span>Classes 6–10</span>
            <span aria-hidden="true">·</span>
            <span>Offline Ready</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center p-1 rounded-xl bg-[#FAFAF7] border border-[#20243A]/10">
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-[#5146E5] shadow-sm' : 'text-[#777B8C] hover:text-[#20243A]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('hi')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  lang === 'hi' ? 'bg-white text-[#5146E5] shadow-sm' : 'text-[#777B8C] hover:text-[#20243A]'
                }`}
              >
                हिन्दी
              </button>
            </div>
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 grid lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Story Hero */}
        <MotionReveal className="lg:col-span-7 flex flex-col justify-between rounded-3xl bg-white border border-[#20243A]/10 overflow-hidden shadow-sm">
          <KnowledgeDiorama3D
            variant="auth"
            lang={lang}
            className="h-72 sm:h-84 w-full"
            fallbackAlt="GyaanQuest floating learning islands adventure"
          >
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12162E]/90 via-[#12162E]/15 to-transparent" />
            <div className="pointer-events-none absolute bottom-5 left-6 right-6 text-white">
              <p className="text-xs font-semibold text-[#FFC857] mb-1">
                {lang === 'hi' ? 'कक्षा 6–10 · इंटरैक्टिव 3D लर्निंग वर्ल्ड' : 'Classes 6–10 · Interactive 3D Learning World'}
              </p>
              <h1 className="text-2xl sm:text-4xl font-extrabold font-display leading-tight text-balance">
                {lang === 'hi'
                  ? 'जहाँ पढ़ाई हर दिन एक नए अभियान जैसी लगे।'
                  : 'Where every lesson feels like exploring a new world.'}
              </h1>
            </div>
          </KnowledgeDiorama3D>

          <div className="p-6 sm:p-8 space-y-6">
            <p className="text-base text-[#777B8C] leading-relaxed">
              {lang === 'hi'
                ? 'रोटी के टुकड़ों से भिन्न सीखें, ज्ञानमित्र AI से सरल भाषा में हिंट पाएं, और बिना इंटरनेट के भी अपने पाठ पूरे करें।'
                : 'Explore interactive math & science worlds, get step-by-step hints from GyaanMitra AI, earn XP & badges, and download lessons to learn offline anytime.'}
            </p>

            {/* Quick Demo Explorer Section */}
            <div className="pt-4 border-t border-[#20243A]/8">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#20243A]">
                  {lang === 'hi' ? 'तुरंत डेमो प्रोफ़ाइल आज़माएँ' : 'Explore Sample Accounts (Demo Data)'}
                </h2>
                <span className="text-xs text-[#777B8C]">
                  {lang === 'hi' ? 'एक क्लिक में भूमिका बदलें' : '1-click role preview'}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {demoAccounts.map((acc) => (
                  <TiltCard3D key={acc.role} maxTilt={4} lift={-3}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleDemoLogin(acc.role)}
                      className="w-full h-full flex items-center gap-3 p-3.5 rounded-2xl border border-[#20243A]/10 bg-[#FAFAF7] hover:bg-white hover:border-[#5146E5]/40 hover:shadow-md text-left transition-all min-h-[64px]"
                    >
                      <div className="w-10 h-10 rounded-xl bg-white border border-[#20243A]/8 flex items-center justify-center shrink-0 shadow-xs">
                        {acc.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[#20243A] truncate">{acc.name}</div>
                        <div className="text-xs text-[#777B8C] truncate">{acc.subtitle}</div>
                      </div>
                    </button>
                  </TiltCard3D>
                ))}
              </div>
            </div>
          </div>
        </MotionReveal>

        {/* Right Authentication & Email OTP Card */}
        <MotionReveal
          delay={0.06}
          className="lg:col-span-5 rounded-3xl bg-white border border-[#20243A]/10 p-6 sm:p-8 shadow-sm flex flex-col justify-center"
        >
          {mode !== 'forgot' ? (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FAFAF7] border border-[#20243A]/8 mb-6">
              <button
                type="button"
                onClick={() => switchMode('otp')}
                className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'otp' ? 'bg-white text-[#5146E5] shadow-sm' : 'text-[#777B8C] hover:text-[#20243A]'
                }`}
              >
                {lang === 'hi' ? 'ईमेल OTP' : 'Email OTP'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-[#5146E5] shadow-sm' : 'text-[#777B8C] hover:text-[#20243A]'
                }`}
              >
                {lang === 'hi' ? 'पासवर्ड' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-[#5146E5] shadow-sm' : 'text-[#777B8C] hover:text-[#20243A]'
                }`}
              >
                {lang === 'hi' ? 'नया खाता' : 'Create Account'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5146E5] hover:underline mb-4 self-start"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'साइन इन पर वापस जाएँ' : 'Back to Sign In'}</span>
            </button>
          )}

          <h2 className="text-xl font-bold font-display text-[#20243A] mb-1">
            {mode === 'otp'
              ? lang === 'hi'
                ? 'ईमेल OTP से तुरंत लॉग इन करें'
                : 'Sign in with Email OTP'
              : mode === 'login'
                ? lang === 'hi'
                  ? 'वापस स्वागत है!'
                  : 'Welcome back, Explorer'
                : mode === 'register'
                  ? lang === 'hi'
                    ? 'OTP सत्यापन से नया खाता बनाएँ'
                    : 'Create your verified account'
                  : lang === 'hi'
                    ? 'ईमेल OTP से पासवर्ड रीसेट करें'
                    : 'Reset password via Email OTP'}
          </h2>
          <p className="text-sm text-[#777B8C] mb-4">
            {mode === 'otp'
              ? lang === 'hi'
                ? 'पासवर्ड की ज़रूरत नहीं—आपके ईमेल पर 6-अंकों का कोड आएगा।'
                : 'Passwordless sign-in via 6-digit verification code sent to your email.'
              : mode === 'login'
                ? lang === 'hi'
                  ? 'अपनी कक्षा और प्रगति देखने के लिए लॉग इन करें।'
                  : 'Enter your email and password to continue.'
                : mode === 'register'
                  ? lang === 'hi'
                    ? 'अपना विवरण भरें और ईमेल OTP से खाता सक्रिय करें।'
                    : 'Fill your details and verify your email inbox with a 6-digit OTP.'
                  : lang === 'hi'
                    ? 'अपने पंजीकृत ईमेल पर 6-अंकों का रीसेट कोड प्राप्त करें।'
                    : 'Verify your registered email inbox with a 6-digit OTP to set a new password.'}
          </p>

          {renderEmailDeliveryBanner()}

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={`${mode}-${otpStep}-${registerStep}-${forgotStep}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
          {/* MODE 1: QUICK PASSWORDLESS EMAIL OTP */}
          {mode === 'otp' &&
            (otpStep === 'email' ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#20243A] mb-1.5">
                    {lang === 'hi' ? 'ईमेल पता' : 'Email Address'}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="aarav@example.com"
                      className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowNewUserOptions((v) => !v)}
                    className="text-xs font-semibold text-[#5146E5] hover:underline"
                  >
                    {showNewUserOptions
                      ? lang === 'hi'
                        ? '− नए उपयोगकर्ता विकल्प छुपाएँ'
                        : '− Hide new account preferences'
                      : lang === 'hi'
                        ? '+ पहली बार आए हैं? नाम, भूमिका और कक्षा चुनें'
                        : '+ New explorer? Set name, role & class'}
                  </button>

                  {showNewUserOptions && (
                    <div className="mt-3 p-3.5 rounded-2xl border border-[#20243A]/10 bg-[#FAFAF7] space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#20243A] mb-1">
                          {lang === 'hi' ? 'पूरा नाम (वैकल्पिक)' : 'Full Name (optional)'}
                        </label>
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Aarav Sharma"
                          className="w-full rounded-xl border border-[#20243A]/15 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#5146E5]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#20243A] mb-1">
                            {lang === 'hi' ? 'भूमिका' : 'Role'}
                          </label>
                          <select
                            value={role}
                            onChange={(e) => setRole(e.target.value as 'student' | 'teacher' | 'parent')}
                            className="w-full rounded-xl border border-[#20243A]/15 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#5146E5]"
                          >
                            <option value="student">Student</option>
                            <option value="teacher">Teacher</option>
                            <option value="parent">Parent</option>
                          </select>
                        </div>
                        {role === 'student' && (
                          <div>
                            <label className="block text-xs font-semibold text-[#20243A] mb-1">
                              {lang === 'hi' ? 'कक्षा' : 'Class'}
                            </label>
                            <select
                              value={grade}
                              onChange={(e) => setGrade(Number(e.target.value))}
                              className="w-full rounded-xl border border-[#20243A]/15 bg-white px-3 py-2.5 text-sm focus:outline-none focus:border-[#5146E5]"
                            >
                              {[6, 7, 8, 9, 10].map((g) => (
                                <option key={g} value={g}>
                                  Class {g}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 min-h-[48px]"
                >
                  <Mail className="w-4 h-4" />
                  <span>
                    {loading
                      ? lang === 'hi'
                        ? 'ईमेल भेजा जा रहा है...'
                        : 'Sending Email OTP...'
                      : lang === 'hi'
                        ? 'ईमेल पर 6-अंकों का OTP भेजें'
                        : 'Send 6-Digit Email OTP'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {otpNotice && (
                  <div className="rounded-xl border border-[#5146E5]/25 bg-[#5146E5]/8 px-3.5 py-2.5 text-xs font-medium text-[#20243A]">
                    {otpNotice}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-[#20243A]">
                      {lang === 'hi' ? 'ईमेल से प्राप्त 6-अंकों का OTP दर्ज करें' : 'Enter 6-Digit Code from Email Inbox'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpStep('email');
                        setOtpCode('');
                        clearTransientOtpState();
                      }}
                      className="text-xs font-semibold text-[#5146E5] hover:underline"
                    >
                      {lang === 'hi' ? 'ईमेल बदलें' : 'Change email'}
                    </button>
                  </div>

                  <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={loading} autoFocus />
                </div>

                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#36B879] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#2E9E67] transition-colors disabled:opacity-60 min-h-[48px]"
                >
                  <span>
                    {loading
                      ? lang === 'hi'
                        ? 'सत्यापन हो रहा है...'
                        : 'Verifying OTP...'
                      : lang === 'hi'
                        ? 'OTP सत्यापित करें और प्रवेश करें'
                        : 'Verify OTP & Sign In'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-between pt-1 text-xs text-[#777B8C]">
                  <span className="truncate max-w-[190px]">{email}</span>
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={() => handleSendOtp()}
                    className="inline-flex items-center gap-1 font-semibold text-[#5146E5] hover:underline disabled:text-[#777B8C] disabled:no-underline"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>
                      {resendCooldown > 0
                        ? lang === 'hi'
                          ? `${resendCooldown}s में पुनः भेजें`
                          : `Resend in ${resendCooldown}s`
                        : lang === 'hi'
                          ? 'OTP पुनः भेजें'
                          : 'Resend OTP'}
                    </span>
                  </button>
                </div>
              </form>
            ))}

          {/* MODE 2: PASSWORD SIGN-IN */}
          {mode === 'login' && (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#20243A] mb-1.5">
                  {lang === 'hi' ? 'ईमेल पता' : 'Email Address'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ravi@gyaanquest.in"
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#20243A]">
                    {lang === 'hi' ? 'पासवर्ड' : 'Password'}
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-[#5146E5] hover:underline"
                  >
                    {lang === 'hi' ? 'पासवर्ड भूल गए?' : 'Forgot Password?'}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-11 py-3 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777B8C] hover:text-[#20243A]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-[#777B8C]">
                  Demo password for sample accounts:{' '}
                  <span className="font-mono font-semibold text-[#20243A]">gyaan123</span>
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 min-h-[48px]"
              >
                <span>
                  {loading
                    ? lang === 'hi'
                      ? 'प्रतीक्षा करें...'
                      : 'Signing in...'
                    : lang === 'hi'
                      ? 'प्रवेश करें'
                      : 'Sign In to GyaanQuest'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* MODE 3: CREATE ACCOUNT WITH EMAIL OTP VERIFICATION */}
          {mode === 'register' && (
            <div className="space-y-4">
              {/* 2-Step Progress Strip */}
              <div className="grid grid-cols-2 gap-2">
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-semibold border flex items-center gap-2 ${
                    registerStep === 'details'
                      ? 'border-[#5146E5] bg-[#5146E5]/8 text-[#5146E5]'
                      : 'border-[#36B879]/40 bg-[#36B879]/10 text-[#1F7A4D]'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white border border-current flex items-center justify-center text-[11px] font-bold">
                    {registerStep === 'otp' ? '✓' : '1'}
                  </span>
                  <span>{lang === 'hi' ? 'खाता विवरण' : 'Account Details'}</span>
                </div>
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-semibold border flex items-center gap-2 ${
                    registerStep === 'otp'
                      ? 'border-[#5146E5] bg-[#5146E5]/8 text-[#5146E5]'
                      : 'border-[#20243A]/10 bg-[#FAFAF7] text-[#777B8C]'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white border border-current flex items-center justify-center text-[11px] font-bold">
                    2
                  </span>
                  <span>{lang === 'hi' ? 'ईमेल OTP सत्यापन' : 'Verify Email OTP'}</span>
                </div>
              </div>

              {registerStep === 'details' ? (
                <form onSubmit={handleSendSignupOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#20243A] mb-1">
                      {lang === 'hi' ? 'पूरा नाम' : 'Full Name'}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aarav Sharma"
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#20243A] mb-1">
                        {lang === 'hi' ? 'भूमिका' : 'I am a'}
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as 'student' | 'teacher' | 'parent')}
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2.5 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      >
                        <option value="student">Student</option>
                        <option value="teacher">Teacher</option>
                        <option value="parent">Parent</option>
                      </select>
                    </div>

                    {role === 'student' && (
                      <div>
                        <label className="block text-xs font-semibold text-[#20243A] mb-1">
                          {lang === 'hi' ? 'कक्षा' : 'Class'}
                        </label>
                        <select
                          value={grade}
                          onChange={(e) => setGrade(Number(e.target.value))}
                          className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] px-3 py-2.5 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                        >
                          {[6, 7, 8, 9, 10].map((g) => (
                            <option key={g} value={g}>
                              Class {g}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#20243A] mb-1">
                      {lang === 'hi' ? 'ईमेल पता' : 'Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="aarav@gmail.com"
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#20243A] mb-1">
                      {lang === 'hi' ? 'पासवर्ड बनाएँ (कम से कम 6 अक्षर)' : 'Create Password (min 6 chars)'}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-11 py-2.5 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777B8C] hover:text-[#20243A]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    <Mail className="w-4 h-4" />
                    <span>
                      {loading
                        ? lang === 'hi'
                          ? 'ईमेल भेजा जा रहा है...'
                          : 'Sending Verification OTP...'
                        : lang === 'hi'
                          ? 'ईमेल पर सत्यापन OTP भेजें'
                          : 'Send Verification OTP to Inbox'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifySignupOtp} className="space-y-4">
                  {otpNotice && (
                    <div className="rounded-xl border border-[#5146E5]/25 bg-[#5146E5]/8 px-3.5 py-2.5 text-xs font-medium text-[#20243A]">
                      {otpNotice}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-[#20243A]">
                        {lang === 'hi' ? 'ईमेल से प्राप्त 6-अंकों का OTP दर्ज करें' : 'Enter 6-Digit Code from Email Inbox'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setRegisterStep('details');
                          setRegisterOtp('');
                          clearTransientOtpState();
                        }}
                        className="text-xs font-semibold text-[#5146E5] hover:underline"
                      >
                        {lang === 'hi' ? 'विवरण बदलें' : 'Edit details'}
                      </button>
                    </div>

                    <OtpCodeInput value={registerOtp} onChange={setRegisterOtp} disabled={loading} autoFocus />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || registerOtp.length !== 6}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#36B879] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#2E9E67] transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    <span>
                      {loading
                        ? lang === 'hi'
                          ? 'खाता बनाया जा रहा है...'
                          : 'Creating Account...'
                        : lang === 'hi'
                          ? 'OTP सत्यापित करें और खाता बनाएँ'
                          : 'Verify OTP & Create Account'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="flex items-center justify-between pt-1 text-xs text-[#777B8C]">
                    <span className="truncate max-w-[190px]">{email}</span>
                    <button
                      type="button"
                      disabled={loading || resendCooldown > 0}
                      onClick={() => handleSendSignupOtp()}
                      className="inline-flex items-center gap-1 font-semibold text-[#5146E5] hover:underline disabled:text-[#777B8C] disabled:no-underline"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>
                        {resendCooldown > 0
                          ? lang === 'hi'
                            ? `${resendCooldown}s में पुनः भेजें`
                            : `Resend in ${resendCooldown}s`
                          : lang === 'hi'
                            ? 'OTP पुनः भेजें'
                            : 'Resend OTP'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* MODE 4: FORGOT PASSWORD (3-STEP EMAIL OTP RESET) */}
          {mode === 'forgot' && (
            <div className="space-y-4">
              {/* 3-Step Progress Indicator */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: 'email', num: '1', labelEn: 'Email', labelHi: 'ईमेल' },
                  { key: 'otp', num: '2', labelEn: 'Verify OTP', labelHi: 'OTP' },
                  { key: 'newPassword', num: '3', labelEn: 'Password', labelHi: 'नया पासवर्ड' },
                ].map((step, idx) => {
                  const stepOrder = ['email', 'otp', 'newPassword'];
                  const currentIdx = stepOrder.indexOf(forgotStep);
                  const done = idx < currentIdx;
                  const active = idx === currentIdx;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-xl px-2.5 py-2 text-[11px] font-semibold border flex items-center gap-1.5 ${
                        done
                          ? 'border-[#36B879]/40 bg-[#36B879]/10 text-[#1F7A4D]'
                          : active
                            ? 'border-[#5146E5] bg-[#5146E5]/8 text-[#5146E5]'
                            : 'border-[#20243A]/10 bg-[#FAFAF7] text-[#777B8C]'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white border border-current flex items-center justify-center text-[10px] font-bold shrink-0">
                        {done ? '✓' : step.num}
                      </span>
                      <span className="truncate">{lang === 'hi' ? step.labelHi : step.labelEn}</span>
                    </div>
                  );
                })}
              </div>

              {forgotStep === 'email' && (
                <form onSubmit={handleSendForgotOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#20243A] mb-1.5">
                      {lang === 'hi' ? 'पंजीकृत ईमेल पता' : 'Registered Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="aarav@gmail.com"
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    <Mail className="w-4 h-4" />
                    <span>
                      {loading
                        ? lang === 'hi'
                          ? 'ईमेल भेजा जा रहा है...'
                          : 'Sending Reset OTP...'
                        : lang === 'hi'
                          ? 'ईमेल पर रीसेट OTP भेजें'
                          : 'Send Reset OTP to Inbox'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {forgotStep === 'otp' && (
                <form onSubmit={handleVerifyForgotOtp} className="space-y-4">
                  {otpNotice && (
                    <div className="rounded-xl border border-[#5146E5]/25 bg-[#5146E5]/8 px-3.5 py-2.5 text-xs font-medium text-[#20243A]">
                      {otpNotice}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-[#20243A]">
                        {lang === 'hi' ? 'ईमेल से प्राप्त 6-अंकों का रीसेट OTP दर्ज करें' : 'Enter 6-Digit Code from Email Inbox'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotStep('email');
                          setForgotOtp('');
                          clearTransientOtpState();
                        }}
                        className="text-xs font-semibold text-[#5146E5] hover:underline"
                      >
                        {lang === 'hi' ? 'ईमेल बदलें' : 'Change email'}
                      </button>
                    </div>

                    <OtpCodeInput value={forgotOtp} onChange={setForgotOtp} disabled={loading} autoFocus />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || forgotOtp.length !== 6}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5146E5] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {loading
                        ? lang === 'hi'
                          ? 'OTP जाँचा जा रहा है...'
                          : 'Verifying Code...'
                        : lang === 'hi'
                          ? 'OTP सत्यापित करें'
                          : 'Verify Reset Code'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="flex items-center justify-between pt-1 text-xs text-[#777B8C]">
                    <span className="truncate max-w-[190px]">{email}</span>
                    <button
                      type="button"
                      disabled={loading || resendCooldown > 0}
                      onClick={() => handleSendForgotOtp()}
                      className="inline-flex items-center gap-1 font-semibold text-[#5146E5] hover:underline disabled:text-[#777B8C] disabled:no-underline"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>
                        {resendCooldown > 0
                          ? lang === 'hi'
                            ? `${resendCooldown}s में पुनः भेजें`
                            : `Resend in ${resendCooldown}s`
                          : lang === 'hi'
                            ? 'OTP पुनः भेजें'
                            : 'Resend OTP'}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {forgotStep === 'newPassword' && (
                <form onSubmit={handleCompletePasswordReset} className="space-y-4">
                  <div className="rounded-xl border border-[#36B879]/30 bg-[#36B879]/10 px-3.5 py-2.5 text-xs font-medium text-[#1F7A4D] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {lang === 'hi'
                        ? 'ईमेल सत्यापित हो गया! अब अपना नया पासवर्ड सेट करें।'
                        : 'Email verified! Choose a new password for your account.'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#20243A] mb-1.5">
                      {lang === 'hi' ? 'नया पासवर्ड (कम से कम 6 अक्षर)' : 'New Password (min 6 chars)'}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-11 py-3 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      />
                      <button
                        type="button"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#777B8C] hover:text-[#20243A]"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#20243A] mb-1.5">
                      {lang === 'hi' ? 'नया पासवर्ड दोबारा लिखें' : 'Confirm New Password'}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#777B8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-[#20243A]/15 bg-[#FAFAF7] pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-[#5146E5] focus:bg-white"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#36B879] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#2E9E67] transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    <span>
                      {loading
                        ? lang === 'hi'
                          ? 'पासवर्ड सहेजा जा रहा है...'
                          : 'Updating Password...'
                        : lang === 'hi'
                          ? 'पासवर्ड अपडेट करें और लॉग इन करें'
                          : 'Update Password & Sign In'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </MotionReveal>
      </main>
    </div>
  );
};
