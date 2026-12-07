import { useState } from 'react';
import { m } from 'motion/react';
import logoUrl from '@/assets/muslimtube.png';
import { Button } from '@/design/components';
import { LegalDocumentSheet, type LegalDocType } from '@/features/legal/LegalDocumentSheet';
import { useAuth } from './authContext';

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44a5.51 5.51 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.57-5.15 3.57-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3.01c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.62H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function WelcomeScreen() {
  const { signIn, signingIn } = useAuth();
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  const openTerms = () => setLegalDoc('terms');
  const openPrivacy = () => setLegalDoc('privacy');

  return (
    <main
      style={{
        position: 'relative',
        zIndex: 1,
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '24px',
        paddingTop: 'calc(48px + var(--sat))',
        paddingBottom: 'calc(28px + var(--sab))',
        maxWidth: '440px',
        marginInline: 'auto',
      }}
    >
      <div />

      <m.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '16px',
        }}
      >
        <img
          src={logoUrl}
          alt="MuslimTube"
          width={76}
          height={96}
          style={{
            objectFit: 'contain',
            filter: 'drop-shadow(0 12px 24px rgba(15, 60, 40, 0.12))',
          }}
        />

        <h1 style={{ fontSize: 'var(--text-2xl)', fontWeight: 800, letterSpacing: '-0.03em' }}>
          MuslimTube
        </h1>

        <p
          style={{
            fontSize: 'var(--text-md)',
            color: 'var(--text-dim)',
            maxWidth: '300px',
            lineHeight: 1.5,
          }}
        >
          Calm reflections, curated Reels, and mindful community moments in one place.
        </p>
      </m.section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <Button
          variant="primary"
          fullWidth
          loading={signingIn}
          onClick={() => void signIn()}
          style={{
            background: '#FFFFFF',
            color: '#0B1410',
            border: '1px solid var(--stroke-strong)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {!signingIn ? <GoogleMark /> : null}
          <span>Continue with Google</span>
        </Button>

        <p
          style={{
            textAlign: 'center',
            fontSize: 'var(--text-xs)',
            color: 'var(--text-dim)',
            lineHeight: 1.5,
          }}
        >
          By continuing, you agree to our{' '}
          <button
            type="button"
            onClick={openTerms}
            style={{
              color: 'var(--emerald-deep)',
              fontWeight: 600,
              textDecoration: 'underline',
              minHeight: '32px',
            }}
          >
            Terms
          </button>{' '}
          and{' '}
          <button
            type="button"
            onClick={openPrivacy}
            style={{
              color: 'var(--emerald-deep)',
              fontWeight: 600,
              textDecoration: 'underline',
              minHeight: '32px',
            }}
          >
            Privacy Policy
          </button>
          .
        </p>
      </section>

      <LegalDocumentSheet docType={legalDoc} onClose={() => setLegalDoc(null)} />
    </main>
  );
}
