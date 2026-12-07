import { useEffect, useRef } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  shakeKey?: number;
  autoFocus?: boolean;
  idPrefix?: string;
  describedBy?: string;
}

const DIGITS_LENGTH = 6;

export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  shakeKey = 0,
  autoFocus = true,
  idPrefix = 'otp-digit',
  describedBy,
}: OtpCodeInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const cleanDigits = value.replace(/\D+/g, '').slice(0, DIGITS_LENGTH);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const focusIndex = Math.min(cleanDigits.length, DIGITS_LENGTH - 1);
    const id = window.setTimeout(() => {
      inputRefs.current[focusIndex]?.focus();
    }, 30);
    return () => window.clearTimeout(id);
    // Focus initial cell on mount or explicit error shake
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, shakeKey]);

  const setDigitAt = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D+/g, '');
    if (!digitsOnly) {
      const nextArr = cleanDigits.split('');
      nextArr.splice(index, 1);
      onChange(nextArr.join(''));
      return;
    }

    if (digitsOnly.length > 1) {
      const combined = (
        cleanDigits.slice(0, index) +
        digitsOnly +
        cleanDigits.slice(index + digitsOnly.length)
      )
        .replace(/\D+/g, '')
        .slice(0, DIGITS_LENGTH);
      onChange(combined);
      const nextFocus = Math.min(combined.length, DIGITS_LENGTH - 1);
      inputRefs.current[nextFocus]?.focus();
      if (combined.length === DIGITS_LENGTH) {
        onComplete?.(combined);
      }
      return;
    }

    const padded = cleanDigits.padEnd(DIGITS_LENGTH, ' ').split('');
    padded[index] = digitsOnly;
    const next = padded.join('').replace(/\s+/g, '').slice(0, DIGITS_LENGTH);
    onChange(next);
    if (index < DIGITS_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    if (next.length === DIGITS_LENGTH) {
      onComplete?.(next);
    }
  };

  return (
    <div
      key={shakeKey}
      className={`adm-otp-grid${hasError ? ' adm-otp-grid--error' : ''}`}
      role="group"
      aria-label="6-digit Google Authenticator verification code"
      aria-describedby={describedBy}
    >
      {Array.from({ length: DIGITS_LENGTH }, (_, idx) => {
        const char = cleanDigits[idx] ?? '';
        return (
          <input
            key={idx}
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            id={`${idPrefix}-${idx}`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={char}
            disabled={disabled}
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${idx + 1} of ${DIGITS_LENGTH}`}
            aria-invalid={hasError}
            className={`adm-otp-cell${hasError ? ' adm-otp-cell--error' : ''}${char ? ' adm-otp-cell--filled' : ''}`}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDigitAt(idx, e.target.value)}
            onPaste={(e) => {
              e.preventDefault();
              const pasted = e.clipboardData.getData('text').replace(/\D+/g, '').slice(0, DIGITS_LENGTH);
              if (!pasted) return;
              onChange(pasted);
              const targetIdx = Math.min(pasted.length, DIGITS_LENGTH - 1);
              inputRefs.current[targetIdx]?.focus();
              if (pasted.length === DIGITS_LENGTH) {
                onComplete?.(pasted);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace') {
                if (char) {
                  e.preventDefault();
                  const next = cleanDigits.slice(0, idx) + cleanDigits.slice(idx + 1);
                  onChange(next);
                } else if (idx > 0) {
                  e.preventDefault();
                  const next = cleanDigits.slice(0, idx - 1) + cleanDigits.slice(idx);
                  onChange(next);
                  inputRefs.current[idx - 1]?.focus();
                }
              } else if (e.key === 'ArrowLeft' && idx > 0) {
                e.preventDefault();
                inputRefs.current[idx - 1]?.focus();
              } else if (e.key === 'ArrowRight' && idx < DIGITS_LENGTH - 1) {
                e.preventDefault();
                inputRefs.current[idx + 1]?.focus();
              }
            }}
          />
        );
      })}
    </div>
  );
}
