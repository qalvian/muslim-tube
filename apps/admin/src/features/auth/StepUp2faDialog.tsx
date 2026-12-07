import { useState, type FormEvent } from 'react';
import { Button, Icon, IconButton } from '@/design/components';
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitCode();
  };

  return (
    <div className="dlg-backdrop" role="dialog" aria-modal="true" aria-label="Security confirmation">
      <div className="dlg-panel" style={{ maxWidth: '420px', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Icon name="shield" size={18} />
            <h3 className="dlg-title">Quick security check</h3>
          </div>
          <IconButton
            icon="close"
            label="Cancel"
            onClick={() => {
              setCode('');
              setError(null);
              onCancel();
            }}
          />
        </div>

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

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setCode('');
                setError(null);
                onCancel();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={code.length < 6}>
              Confirm
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
