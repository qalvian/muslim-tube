import { useEffect } from 'react';
import { LazyMotion, domAnimation } from 'motion/react';
import { AdminAuthProvider } from '@/features/auth/AdminAuthProvider';
import { useAdminAuth } from '@/features/auth/adminAuthContext';
import { AdminLoginScreen } from '@/features/auth/AdminLoginScreen';
import { NoAccessScreen } from '@/features/auth/NoAccessScreen';
import { TotpChallengeScreen } from '@/features/auth/TotpChallengeScreen';
import { TotpEnrollmentScreen } from '@/features/auth/TotpEnrollmentScreen';
import { Button, Icon } from '@/design/components';
import { validateAdminEnv } from '@/lib/env';
import { initPerformanceDetection } from '@/lib/performance';
import { DialogProvider } from '@/overlays';
import { AdminShell } from './AdminShell';
import { MissingAdminEnvScreen } from './MissingAdminEnvScreen';

function AdminGate() {
  const { ready, user, accessDenied, sessionError, refreshSession, signOut } = useAdminAuth();

  if (!ready) return null;
  if (accessDenied) return <NoAccessScreen />;
  if (sessionError && !user) {
    return (
      <main
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <section
          style={{
            width: '100%',
            maxWidth: '440px',
            background: 'var(--surface)',
            border: '1px solid var(--stroke)',
            borderRadius: 'var(--r-card-lg)',
            boxShadow: 'var(--shadow-md)',
            padding: '28px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <span
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '999px',
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shield" size={26} />
          </span>
          <h1 style={{ fontSize: '20px' }}>Connection or server issue</h1>
          <p style={{ fontSize: '13.5px', color: 'var(--text-dim)', lineHeight: 1.55 }}>{sessionError}</p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <Button onClick={() => void refreshSession()}>Retry</Button>
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </section>
      </main>
    );
  }
  if (!user) return <AdminLoginScreen />;
  if (!user.totpEnabled) return <TotpEnrollmentScreen />;
  if (!user.totpVerified) return <TotpChallengeScreen />;
  return <AdminShell />;
}

export function App() {
  const envCheck = validateAdminEnv();
  const blockedOnEnv = !envCheck.valid && !envCheck.devPreview;

  useEffect(() => {
    initPerformanceDetection();
  }, []);

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="ambient-bg" aria-hidden="true" />
      <DialogProvider>
        {blockedOnEnv ? (
          <MissingAdminEnvScreen missing={envCheck.missing} />
        ) : (
          <AdminAuthProvider>
            <AdminGate />
          </AdminAuthProvider>
        )}
      </DialogProvider>
    </LazyMotion>
  );
}
