import { Chip } from '@/design/components';
import logoUrl from '@/assets/muslimtube.png';
import type { RequiredEnvKey } from '@/lib/env';

interface MissingEnvScreenProps {
  missing: RequiredEnvKey[];
}

export function MissingEnvScreen({ missing }: MissingEnvScreenProps) {
  const isDev = import.meta.env.DEV;

  return (
    <main
      style={{
        position: 'relative',
        zIndex: 1,
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        paddingTop: 'calc(24px + var(--sat))',
        paddingBottom: 'calc(24px + var(--sab))',
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: '440px',
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          boxShadow: 'var(--shadow-md)',
          borderRadius: 'var(--r-card-lg)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src={logoUrl} alt="MuslimTube" width={36} height={44} style={{ objectFit: 'contain' }} />
          <div>
            <h1 style={{ fontSize: '20px' }}>
              {isDev ? 'Environment configuration needed' : 'App configuration unavailable'}
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-dim)' }}>
              {isDev ? 'Developer startup check' : 'Please reinstall or update the app.'}
            </p>
          </div>
        </div>

        {isDev ? (
          <>
            <p style={{ fontSize: '14px', color: 'var(--text-dim)', lineHeight: 1.5 }}>
              Copy <code>.env.example</code> to <code>.env</code> in the project root and set these
              required variables:
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {missing.map((key) => (
                <Chip key={key} tone="danger">
                  <code>{key}</code>
                </Chip>
              ))}
            </div>

            <div
              style={{
                fontSize: '12.5px',
                color: 'var(--text-dim)',
                padding: '12px',
                borderRadius: 'var(--r-input)',
                background: 'var(--surface-tint)',
                border: '1px solid var(--stroke)',
                lineHeight: 1.5,
              }}
            >
              Or set <code>VITE_DEV_PREVIEW=true</code> in <code>.env</code> (dev only) to browse
              the UI with mock data. Never commit <code>.env</code> or add a Cloudinary secret.
            </div>
          </>
        ) : (
          <p style={{ fontSize: '14px', color: 'var(--text-dim)' }}>
            Required service configuration is missing from this build.
          </p>
        )}
      </section>
    </main>
  );
}
