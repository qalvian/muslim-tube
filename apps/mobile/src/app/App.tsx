import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { LazyMotion, domAnimation } from 'motion/react';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth } from '@/features/auth/authContext';
import {
  clearWelcomeWalkthroughPending,
  isWelcomeWalkthroughPending,
  WelcomeWalkthrough,
} from '@/features/auth/WelcomeWalkthrough';
import { WelcomeScreen } from '@/features/auth/WelcomeScreen';
import { validateEnv } from '@/lib/env';
import { initLowEndModeDetection } from '@/lib/performance';
import { DialogProvider } from '@/overlays';
import { MissingEnvScreen } from './MissingEnvScreen';
import { AppAnnouncementOverlays } from './AppAnnouncementOverlays';
import { Shell } from './Shell';
import { SplashOverlay } from './SplashOverlay';

const OnboardingScreen = lazy(() => import('@/features/auth/OnboardingScreen'));
const SPLASH_SHOWN_KEY = 'mt_splash_shown';

function AuthLoadingScreen() {
  return (
    <main
      aria-label="Signing in"
      style={{
        position: 'relative',
        zIndex: 1,
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '14px',
        padding: '24px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          width: '54px',
          height: '54px',
          borderRadius: '18px',
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          boxShadow: 'var(--shadow-md)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span className="mt-spinner" />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--ink)' }}>
          Signing you in
        </span>
        <span style={{ fontSize: '12.5px', color: 'var(--text-dim)' }}>
          Preparing your workspace…
        </span>
      </div>
    </main>
  );
}

function AppGate() {
  const { ready, profileLoading, user, profile } = useAuth();
  const [guideOpen, setGuideOpen] = useState(false);

  const pendingWelcome = Boolean(user?.uid && profile?.profileCompleted && isWelcomeWalkthroughPending(user.uid));
  const showWalkthrough = guideOpen || pendingWelcome;

  useEffect(() => {
    const onOpenGuide = () => setGuideOpen(true);
    window.addEventListener('mt-open-welcome-guide', onOpenGuide);
    return () => window.removeEventListener('mt-open-welcome-guide', onOpenGuide);
  }, []);

  if (!ready || (user && profileLoading && !profile?.profileCompleted)) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <WelcomeScreen />;
  }

  if (!profile || !profile.profileCompleted) {
    return (
      <Suspense fallback={<AuthLoadingScreen />}>
        <OnboardingScreen />
      </Suspense>
    );
  }

  if (showWalkthrough) {
    return (
      <WelcomeWalkthrough
        onComplete={() => {
          clearWelcomeWalkthroughPending(user.uid);
          setGuideOpen(false);
        }}
      />
    );
  }

  return <Shell />;
}

export function App() {
  const envCheck = validateEnv();
  const [showSplash, setShowSplash] = useState(() => {
    try {
      return sessionStorage.getItem(SPLASH_SHOWN_KEY) !== '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    initLowEndModeDetection();

    if (Capacitor.isNativePlatform()) {
      void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
      void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      // Hide OS static splash immediately on Frame 0 so our animated intro is seamless
      void SplashScreen.hide({ fadeOutDuration: 0 }).catch(() => {});
    }
  }, []);

  const handleSplashDone = useCallback(() => {
    try {
      sessionStorage.setItem(SPLASH_SHOWN_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setShowSplash(false);
  }, []);

  const blockedOnEnv = !envCheck.valid && !envCheck.devPreview;

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="ambient-bg" aria-hidden="true" />
      <DialogProvider>
        {blockedOnEnv ? (
          <MissingEnvScreen missing={envCheck.missing} />
        ) : (
          <AuthProvider>
            <AppGate />
            <AppAnnouncementOverlays />
          </AuthProvider>
        )}
        {showSplash && !blockedOnEnv ? <SplashOverlay onDone={handleSplashDone} /> : null}
      </DialogProvider>
    </LazyMotion>
  );
}
