import { Button, Icon } from '@/design/components';
import { useAdminAuth } from './adminAuthContext';

export function NoAccessScreen() {
  const { signIn } = useAdminAuth();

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
          maxWidth: '420px',
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          borderRadius: 'var(--r-card-lg)',
          boxShadow: 'var(--shadow-md)',
          padding: '30px 24px',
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
        <h1 style={{ fontSize: '22px' }}>No access</h1>
        <p style={{ fontSize: '14px', color: 'var(--text-dim)', lineHeight: 1.5 }}>
          Your Google account does not have MuslimTube admin permissions. You have been signed out.
        </p>
        <Button variant="secondary" onClick={() => void signIn()}>
          Try another Google account
        </Button>
      </section>
    </main>
  );
}
