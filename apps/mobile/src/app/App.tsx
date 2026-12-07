import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { LazyMotion, domAnimation } from 'motion/react';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth } from '@/features/auth/authContext';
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

function AppGate() {
  const { ready, user, profile } = useAuth();

  if (!ready) {
    return null;
  }

  if (!user) {
    return <WelcomeScreen />;
  }

  if (!profile || !profile.profileCompleted) {
    return (
      <Suspense fallback={null}>
        <OnboardingScreen />
      </Suspense>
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
      void SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => {});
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
