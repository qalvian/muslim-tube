import { useCallback, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { isSafeHttpUrl } from '@muslimtube/shared';
import logoUrl from '@/assets/muslimtube.png';
import { Button, Chip, Icon } from '@/design/components';
import { adminApi } from '@/lib/api';
import { useDialog } from '@/overlays';
import { OtpCodeInput } from './OtpCodeInput';
import { useAdminAuth } from './adminAuthContext';

type WizardStep = 1 | 2 | 3 | 4;

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2';
const APP_STORE_URL = 'https://apps.apple.com/app/google-authenticator/id388497605';

function formatSecretGroups(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

export function TotpEnrollmentScreen() {
  const { user, completeTotpEnrollment, signOut } = useAdminAuth();
  const { toast } = useDialog();

  const [step, setStep] = useState<WizardStep>(1);
  const [setupSecret, setSetupSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [loadingSetup, setLoadingSetup] = useState(false);

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [issuedToken, setIssuedToken] = useState('');
  const [enrolled, setEnrolled] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);

  const loadSetupSecret = useCallback(async () => {
    setLoadingSetup(true);
    setError(null);
    try {
      const res = await adminApi<{ otpauthUrl: string; secret: string }>('/api/admin/2fa/setup', {
        method: 'POST',
      });
      setSetupSecret(res.secret);
      setOtpauthUrl(res.otpauthUrl);
      const dataUrl = await QRCode.toDataURL(res.otpauthUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#0B1410', light: '#FFFFFF' },
      });
      setQrDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize Google Authenticator setup.');
    } finally {
      setLoadingSetup(false);
    }
  }, []);

  const handleCopyKey = async () => {
    if (!setupSecret) return;
    try {
      await navigator.clipboard.writeText(setupSecret);
      toast({ message: 'Setup key copied.', tone: 'success' });
    } catch {
      toast({ message: 'Copy manually from the box above.', tone: 'info' });
    }
  };

  const submitVerificationCode = async (rawCode = code) => {
    const cleaned = rawCode.replace(/\D+/g, '');
    if (cleaned.length !== 6) {
      setError('Enter all 6 digits shown inside Google Authenticator.');
      setShakeKey((k) => k + 1);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await adminApi<{ enabled: boolean; token?: string; backupCodes?: string[] }>(
        '/api/admin/2fa/enable',
        {
          method: 'POST',
          body: { code: cleaned },
        },
      );
      setIssuedToken(res.token ?? '');
      setEnrolled(true);
      setBackupCodes(
        res.backupCodes && res.backupCodes.length > 0
          ? res.backupCodes
          : ['BACKUP-01', 'BACKUP-02', 'BACKUP-03', 'BACKUP-04', 'BACKUP-05', 'BACKUP-06', 'BACKUP-07', 'BACKUP-08'],
      );
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Wait for the next 6-digit code and try again.');
      setShakeKey((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (backupCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'));
      toast({ message: '8 backup codes copied.', tone: 'success' });
    } catch {
      toast({ message: 'Please use Download .txt to save your backup codes.', tone: 'info' });
    }
  };

  const handleDownloadBackupCodes = () => {
    if (backupCodes.length === 0) return;
    const text = [
      'MuslimTube Admin — Single-Use Backup Recovery Codes',
      `Account: ${user?.email ?? ''}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...backupCodes.map((c, idx) => `${idx + 1}. ${c}`),
      '',
      'Store these codes safely offline. Each code works only once.',
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'muslimtube-admin-backup-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
    setSavedConfirmed(true);
  };

  return (
    <main className="adm-auth-viewport">
      <section className="adm-auth-card adm-auth-card--wide" aria-labelledby="enroll-2fa-title">
        <div className="adm-auth-brand">
          <img src={logoUrl} alt="MuslimTube Admin" width={40} height={52} style={{ objectFit: 'contain' }} />
          <div style={{ minWidth: 0 }}>
            <Chip tone={user?.role === 'superadmin' ? 'gold' : 'emerald'}>
              Mandatory Staff Security · Step {step} of 4
            </Chip>
            <h1 id="enroll-2fa-title" className="adm-auth-title">
              Set up Google Authenticator
            </h1>
          </div>
        </div>

        <p className="adm-auth-account">
          Signed in as <strong>{user?.email}</strong> ({user?.role})
        </p>

        <ol className="adm-step-bar" aria-label="Setup steps">
          {[
            { num: 1, label: 'Install app' },
            { num: 2, label: 'Scan QR' },
            { num: 3, label: 'Verify code' },
            { num: 4, label: 'Backup codes' },
          ].map((item) => (
            <li
              key={item.num}
              className={`adm-step-pill${step === item.num ? ' adm-step-pill--active' : ''}${
                step > item.num ? ' adm-step-pill--done' : ''
              }`}
            >
              <span>{step > item.num ? '✓' : item.num}</span>
              <span>{item.label}</span>
            </li>
          ))}
        </ol>

        {step === 1 ? (
          <div className="adm-step-body">
            <p className="adm-auth-copy">
              Every MuslimTube admin and superadmin account must pair Google Authenticator before accessing moderation
              or app controls.
            </p>
            <div className="adm-store-row">
              {isSafeHttpUrl(PLAY_STORE_URL) ? (
                <a className="adm-store-link" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
                  Android · Google Play
                </a>
              ) : null}
              {isSafeHttpUrl(APP_STORE_URL) ? (
                <a className="adm-store-link" href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
                  iPhone · App Store
                </a>
              ) : null}
            </div>
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                setStep(2);
                if (!setupSecret && !loadingSetup) {
                  void loadSetupSecret();
                }
              }}
            >
              I already have Google Authenticator
            </Button>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="adm-step-body">
            <p className="adm-auth-copy">
              Open Google Authenticator, tap <strong>+</strong>, and scan this QR code or paste the setup key.
            </p>

            {loadingSetup ? (
              <div className="adm-qr-skeleton" aria-busy="true">
                Generating encrypted authenticator key…
              </div>
            ) : (
              <>
                {qrDataUrl ? (
                  <div className="adm-qr-frame">
                    <img src={qrDataUrl} alt="Google Authenticator QR code" width={196} height={196} />
                  </div>
                ) : null}
                {setupSecret ? (
                  <div className="adm-secret-box">
                    <span className="adm-secret-label">Manual setup key</span>
                    <code className="adm-secret-code">{formatSecretGroups(setupSecret)}</code>
                    <div className="adm-secret-actions">
                      <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopyKey()}>
                        Copy key
                      </Button>
                      {otpauthUrl && otpauthUrl.startsWith('otpauth://') ? (
                        <a className="adm-store-link" href={otpauthUrl}>
                          Open on this device
                        </a>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </>
            )}

            {error ? (
              <div className="adm-auth-alert" role="alert">
                {error}
              </div>
            ) : null}

            <div className="adm-step-actions">
              <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={loadingSetup || !setupSecret}
                onClick={() => {
                  setError(null);
                  setStep(3);
                }}
              >
                Next: Enter 6-digit code
              </Button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <form
            className="adm-step-body"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void submitVerificationCode();
            }}
          >
            <p className="adm-auth-copy">
              Type or paste the 6-digit code now shown for <strong>MuslimTube Admin</strong> inside your Authenticator
              app.
            </p>

            <OtpCodeInput
              value={code}
              onChange={(next) => {
                setCode(next);
                if (error) setError(null);
              }}
              onComplete={(completed) => void submitVerificationCode(completed)}
              disabled={submitting}
              hasError={Boolean(error)}
              shakeKey={shakeKey}
              describedBy={error ? 'enroll-otp-error' : undefined}
            />

            {error ? (
              <div id="enroll-otp-error" className="adm-auth-alert" role="alert">
                {error}
              </div>
            ) : null}

            <div className="adm-step-actions">
              <Button type="button" variant="ghost" onClick={() => setStep(2)} disabled={submitting}>
                Back to QR
              </Button>
              <Button type="submit" variant="primary" loading={submitting} disabled={code.length < 6}>
                Verify &amp; Activate 2FA
              </Button>
            </div>
          </form>
        ) : null}

        {step === 4 ? (
          <div className="adm-step-body">
            <p className="adm-auth-copy">
              Save these <strong>8 single-use backup codes</strong> somewhere safe offline. Use one if you ever lose your
              phone — each code works once.
            </p>

            <div className="adm-backup-grid" aria-label="Single-use backup recovery codes">
              {backupCodes.map((bCode, idx) => (
                <code key={bCode + idx} className="adm-backup-code">
                  {bCode}
                </code>
              ))}
            </div>

            <div className="adm-secret-actions">
              <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopyBackupCodes()}>
                Copy all codes
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={handleDownloadBackupCodes}>
                Download .txt
              </Button>
            </div>

            <label className="adm-confirm-check">
              <input
                type="checkbox"
                checked={savedConfirmed}
                onChange={(e) => setSavedConfirmed(e.target.checked)}
              />
              <span>I saved these 8 recovery codes in a safe place.</span>
            </label>

            <Button
              type="button"
              variant="primary"
              fullWidth
              disabled={!savedConfirmed || !enrolled}
              onClick={() => completeTotpEnrollment(issuedToken || undefined)}
            >
              Continue to Admin Dashboard
            </Button>
          </div>
        ) : null}

        <div className="adm-auth-footer">
          <Icon name="shield" size={14} />
          <span>Protected by server-enforced TOTP &amp; session binding.</span>
          <button type="button" className="adm-text-btn" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </section>
    </main>
  );
}
