import { useState, type FormEvent } from 'react';
import { Button, Chip, IconButton } from '@/design/components';
import '@/app/admin.css';
import { adminApi, clearAdmin2faToken } from '@/lib/api';
import { useDialog } from '@/overlays';
import { OtpCodeInput } from './OtpCodeInput';
import { useAdminAuth } from './adminAuthContext';

interface TotpSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function TotpSettingsModal({ open, onClose }: TotpSettingsModalProps) {
  const { user, refreshSession } = useAdminAuth();
  const { toast, confirm } = useDialog();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  if (!open || !user) return null;

  const handleResetOwn2fa = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = code.replace(/\D+/g, '');
    if (cleaned.length !== 6) {
      setError('Enter your current 6-digit Authenticator code to rotate your key.');
      setShakeKey((k) => k + 1);
      return;
    }

    const ok = await confirm({
      title: 'Rotate 2FA key?',
      message:
        'Compulsory 2FA remains active. Rotating clears your current secret and immediately opens setup for a fresh QR code and 8 new backup codes.',
      confirmText: 'Rotate key',
      destructive: true,
    });
    if (!ok) return;

    setBusy(true);
    setError(null);
    try {
      await adminApi<{ enabled: boolean; reenrollRequired?: boolean }>('/api/admin/2fa/disable', {
        method: 'POST',
        body: { code: cleaned },
      });
      await clearAdmin2faToken();
      await refreshSession();
      toast({ message: 'Existing key cleared. Complete new QR setup now.', tone: 'info' });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rotate 2FA key.');
      setShakeKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="adm-modal-backdrop"
      style={{ zIndex: 920 }}
      role="dialog"
      aria-modal="true"
      aria-label="Google Authenticator 2FA Status"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="adm-modal-card" style={{ maxWidth: '460px' }}>
        <div className="adm-modal-header">
          <h3 style={{ fontSize: '16px' }}>Google Authenticator 2FA</h3>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </div>

        <div className="adm-modal-body" style={{ gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-dim)' }}>{user.email}</span>
            <Chip tone="emerald">Compulsory · Active</Chip>
          </div>

          <p style={{ fontSize: '13px', color: 'var(--text-dim)', lineHeight: 1.5 }}>
            Google Authenticator 2-Step Verification is mandatory for all staff accounts and enforced by the backend on
            every privileged request.
          </p>

          <form onSubmit={(e) => void handleResetOwn2fa(e)} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <p style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink)' }}>
              Rotate Authenticator key &amp; generate new backup codes
            </p>
            <OtpCodeInput
              value={code}
              onChange={(next) => {
                setCode(next);
                if (error) setError(null);
              }}
              disabled={busy}
              hasError={Boolean(error)}
              shakeKey={shakeKey}
              autoFocus={false}
            />
            {error ? (
              <p className="adm-auth-alert" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="danger" fullWidth loading={busy} disabled={code.length < 6}>
              Rotate Key &amp; Re-enroll
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
