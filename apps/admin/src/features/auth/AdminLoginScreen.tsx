import logoUrl from '@/assets/muslimtube.png';
import { Button } from '@/design/components';
import { useAdminAuth } from './adminAuthContext';

export function AdminLoginScreen() {
  const { signIn, signingIn } = useAdminAuth();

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
          maxWidth: '400px',
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          borderRadius: 'var(--r-card-lg)',
          boxShadow: 'var(--shadow-lg)',
          padding: '32px 26px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        <img src={logoUrl} alt="MuslimTube Admin" width={54} height={72} style={{ objectFit: 'contain' }} />
        <div>
          <h1 style={{ fontSize: '24px' }}>MuslimTube Admin</h1>
          <p style={{ marginTop: '6px', fontSize: '14px', color: 'var(--text-dim)' }}>
            Sign in with an authorized staff Google account to moderate content and manage Reels.
          </p>
        </div>

        <Button variant="primary" fullWidth loading={signingIn} onClick={() => void signIn()}>
          Continue with Google
        </Button>

        <p style={{ fontSize: '12px', color: 'var(--text-faint)' }}>
          Compulsory Google Authenticator 2-Step Verification is enforced for all staff accounts.
        </p>
      </section>
    </main>
  );
}
