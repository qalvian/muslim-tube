import { useState, type FormEvent } from 'react';
import logoUrl from '@/assets/muslimtube.png';
import { Button, Chip, Icon, Input } from '@/design/components';
import { OtpCodeInput } from './OtpCodeInput';
import { useAdminAuth } from './adminAuthContext';

export function TotpChallengeScreen() {
  const { user, verifyTotp, signOut } = useAdminAuth();
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  const submitCode = async (overrideCode?: string) => {
    setError(null);
    if (mode === 'totp') {
      const cleaned = (overrideCode ?? code).replace(/\D+/g, '');
      if (cleaned.length !== 6) {
        setError('Enter the 6-digit code shown in Google Authenticator.');
        setShakeKey((k) => k + 1);
        return;
      }
      setBusy(true);
      try {
        await verifyTotp({ code: cleaned });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid verification code.');
        setShakeKey((k) => k + 1);
      } finally {
        setBusy(false);
      }
      return;
    }

    const cleanedRecovery = recoveryCode.trim().toUpperCase();
    if (cleanedRecovery.replace(/[^A-Z0-9]/g, '').length < 8) {
      setError('Enter one of your 8-character backup recovery codes (e.g. ABCD-EFGH).');
      return;
    }

    setBusy(true);
    try {
      await verifyTotp({ recoveryCode: cleanedRecovery });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup code invalid or already used.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitCode();
  };

  return (
    <main className="adm-auth-viewport">
      <section className="adm-auth-card" aria-labelledby="challenge-2fa-title">
        <div className="adm-auth-brand">
          <img src={logoUrl} alt="MuslimTube Admin" width={40} height={52} style={{ objectFit: 'contain' }} />
          <div style={{ minWidth: 0 }}>
            <Chip tone={user?.role === 'superadmin' ? 'gold' : 'emerald'}>
              2-Step Verification Required
            </Chip>
            <h1 id="challenge-2fa-title" className="adm-auth-title">
              Verify it&apos;s you
            </h1>
          </div>
        </div>

        <p className="adm-auth-account">
          Signed in as <strong>{user?.email}</strong> ({user?.role})
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="adm-step-body">
          {mode === 'totp' ? (
            <>
              <p className="adm-auth-copy">
                Enter or paste the current 6-digit code from <strong>Google Authenticator</strong>.
              </p>
              <OtpCodeInput
                value={code}
                onChange={(next) => {
                  setCode(next);
                  if (error) setError(null);
                }}
                onComplete={(completed) => void submitCode(completed)}
                disabled={busy}
                hasError={Boolean(error)}
                shakeKey={shakeKey}
                describedBy={error ? 'challenge-otp-error' : undefined}
              />
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <p className="adm-auth-copy">
                Enter one unused 8-character backup recovery code saved when you set up 2FA.
              </p>
              <Input
                label="Backup recovery code"
                value={recoveryCode}
                onChange={(e) => {
                  setRecoveryCode(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
                placeholder="ABCD-EFGH"
                autoComplete="off"
                autoFocus
                style={{ fontFamily: 'monospace', letterSpacing: '0.12em', textAlign: 'center', fontWeight: 700 }}
              />
            </div>
          )}

          {error ? (
            <div id="challenge-otp-error" className="adm-auth-alert" role="alert">
              {error}
            </div>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={busy}
            disabled={mode === 'totp' ? code.length < 6 : recoveryCode.trim().length < 8}
          >
            Verify &amp; Enter Dashboard
          </Button>
        </form>

        <div className="adm-challenge-links">
          <button
            type="button"
            className="adm-text-btn"
            onClick={() => {
              setMode((m) => (m === 'totp' ? 'recovery' : 'totp'));
              setError(null);
            }}
          >
            {mode === 'totp' ? 'Use a backup recovery code' : 'Use 6-digit Authenticator code'}
          </button>
          <button type="button" className="adm-text-btn" onClick={() => setHelpOpen((v) => !v)}>
            Lost your device?
          </button>
        </div>

        {helpOpen ? (
          <div className="adm-help-box">
            <strong>Locked out of Google Authenticator?</strong>
            <p>
              1. Switch to &ldquo;Use a backup recovery code&rdquo; and enter one of your 8 saved offline codes.
              <br />
              2. If all codes are unavailable, ask the Superadmin to verify your identity out-of-band and click{' '}
              <strong>Team → Reset 2FA</strong> for your account.
            </p>
          </div>
        ) : null}

        <div className="adm-auth-footer">
          <Icon name="shield" size={14} />
          <span>Repeated wrong codes trigger an automatic security lockout.</span>
          <button type="button" className="adm-text-btn" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
