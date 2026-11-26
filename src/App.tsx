import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthScreen } from './components/AuthScreen';
import { ParentDashboard } from './components/ParentDashboard';
import { StudentOnboarding } from './components/StudentOnboarding';
import { StudentWorkspace } from './components/StudentWorkspace';
import { TeacherDashboard } from './components/TeacherDashboard';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import type { Lang } from './lib/i18n';
import { signOutSupabase } from './lib/supabase';
import type { UserSession } from './types';

export default function App() {
  const [user, setUser] = useState<UserSession | null>(null);
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('gq_lang');
      return saved === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  const handleLanguageChange = (nextLang: Lang) => {
    setLang(nextLang);
    try {
      localStorage.setItem('gq_lang', nextLang);
    } catch {
      // ignore storage quota errors
    }
    if (getAuthToken() && navigator.onLine) {
      apiFetch('/api/auth/language', {
        method: 'PATCH',
        body: JSON.stringify({ language: nextLang }),
      }).catch(() => {});
    }
  };

  const handleAuthenticated = (authenticatedUser: UserSession) => {
    setUser(authenticatedUser);
    if (authenticatedUser.preferredLanguage) {
      setLang(authenticatedUser.preferredLanguage);
      try {
        localStorage.setItem('gq_lang', authenticatedUser.preferredLanguage);
      } catch {
        // ignore
      }
    }
  };

  const handleSignOut = () => {
    signOutSupabase();
    setAuthToken(null);
    setUser(null);
  };

  let screen: React.ReactNode;
  if (!user) {
    screen = (
      <AuthScreen
        lang={lang}
        onLanguageChange={handleLanguageChange}
        onAuthenticated={handleAuthenticated}
      />
    );
  } else if (user.role === 'student') {
    if (!user.studentProfile?.onboardingCompleted) {
      screen = (
        <StudentOnboarding
          user={user}
          onLanguageChange={handleLanguageChange}
          onComplete={(updated) => setUser(updated)}
        />
      );
    } else {
      screen = (
        <StudentWorkspace
          user={user}
          lang={lang}
          onLanguageChange={handleLanguageChange}
          onUserUpdated={(updated) => setUser(updated)}
          onSignOut={handleSignOut}
        />
      );
    }
  } else if (user.role === 'teacher') {
    screen = <TeacherDashboard user={user} onSignOut={handleSignOut} />;
  } else if (user.role === 'parent') {
    screen = <ParentDashboard user={user} onSignOut={handleSignOut} />;
  } else {
    screen = <AdminDashboard user={user} onSignOut={handleSignOut} />;
  }

  return <MotionConfig reducedMotion="user">{screen}</MotionConfig>;
}
