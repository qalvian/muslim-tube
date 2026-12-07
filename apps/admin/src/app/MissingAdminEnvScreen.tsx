import logoUrl from '@/assets/muslimtube.png';
import { Chip } from '@/design/components';
import type { AdminEnvKey } from '@/lib/env';

export function MissingAdminEnvScreen({ missing }: { missing: AdminEnvKey[] }) {
  const isDev = import.meta.env.DEV;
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
          maxWidth: '460px',
          width: '100%',
          background: 'var(--surface)',
          border: '1px solid var(--stroke)',
          borderRadius: 'var(--r-card-lg)',
          boxShadow: 'var(--shadow-md)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src={logoUrl} alt="" width={34} height={42} style={{ objectFit: 'contain' }} />
          <div>
            <h1 style={{ fontSize: '20px' }}>
              {isDev ? 'Admin environment needed' : 'Configuration error'}
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-dim)' }}>
              {isDev ? 'Missing Vite environment variables' : 'Please check Vercel environment variables.'}
            </p>
          </div>
        </div>
        {isDev ? (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {missing.map((k) => (
                <Chip key={k} tone="danger">
                  <code>{k}</code>
                </Chip>
              ))}
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-dim)' }}>
              Set these in root <code>.env</code> (or set <code>VITE_DEV_PREVIEW=true</code> in dev
              only to preview the Admin UI).
            </p>
          </>
        ) : null}
      </section>
    </main>
  );
}
