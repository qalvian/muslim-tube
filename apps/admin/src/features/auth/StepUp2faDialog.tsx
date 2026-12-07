import { useState, type FormEvent } from 'react';
import { Button, Icon, IconButton } from '@/design/components';
import '@/app/admin.css';
import { OtpCodeInput } from './OtpCodeInput';

interface StepUp2faDialogProps {
  open: boolean;
  actionLabel?: string;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}

export function StepUp2faDialog({
  open,
  actionLabel,
  onCancel,
  onConfirm,
}: StepUp2faDialogProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  if (!open) return null;

  const submitCode = (override?: string) => {
    const cleaned = (override ?? code).replace(/\D+/g, '');
    if (cleaned.length !== 6) {
      setError('Enter the 6-digit code shown in Google Authenticator.');
      setShakeKey((k) => k + 1);
      return;
    }
    setCode('');
    setError(null);
    onConfirm(cleaned);
  };

  const handleClose = () => {
    setCode('');
    setError(null);
    onCancel();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitCode();
  };

  return (
    <div
      className="adm-modal-backdrop"
      style={{ zIndex: 920 }}
      role="dialog"
      aria-modal="true"
      aria-label="Security confirmation"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="adm-modal-card" style={{ maxWidth: '430px' }}>
        <div className="adm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Icon name="shield" size={18} style={{ color: 'var(--emerald)' }} />
            <h3 style={{ fontSize: '16px' }}>Quick security check</h3>
          </div>
          <IconButton icon="close" label="Cancel" onClick={handleClose} />
        </div>

        <div className="adm-modal-body">
          <p style={{ fontSize: '13.5px', color: 'var(--text-dim)', lineHeight: 1.5 }}>
            Enter your 6-digit <strong>Google Authenticator</strong> code to confirm
            {actionLabel ? ` (${actionLabel})` : ' this action'}.
          </p>

          <form onSubmit={handleSubmit} className="adm-step-body">
            <OtpCodeInput
              value={code}
              onChange={(next) => {
                setCode(next);
                if (error) setError(null);
              }}
              onComplete={(completed) => submitCode(completed)}
              hasError={Boolean(error)}
              shakeKey={shakeKey}
              idPrefix="stepup-otp"
            />

            {error ? (
              <p className="adm-auth-alert" role="alert">
                {error}
              </p>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
              <Button type="button" variant="secondary" size="sm" onClick={handleClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={code.length < 6}>
                Confirm
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
