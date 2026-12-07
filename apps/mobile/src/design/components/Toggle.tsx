import './components.css';

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, disabled = false }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={['mt-toggle', checked ? 'mt-toggle--on' : ''].filter(Boolean).join(' ')}
    >
      <span className="mt-toggle__thumb" aria-hidden="true" />
    </button>
  );
}
