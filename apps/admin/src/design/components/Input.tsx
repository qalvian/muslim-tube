import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import './components.css';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string | null;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, className = '', id, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className="mt-field">
      {label ? (
        <label htmlFor={inputId} className="mt-field__label">
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        className={['mt-input', error ? 'mt-input--error' : '', className]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      />
      {error ? (
        <span role="alert" className="mt-field__error">
          {error}
        </span>
      ) : null}
    </div>
  );
});
