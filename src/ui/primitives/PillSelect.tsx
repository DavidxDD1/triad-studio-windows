import type { ReactNode } from 'react';
import './primitives.css';

export interface PillOption<T extends string = string> { value: T; label: ReactNode; disabled?: boolean }
export interface PillSelectProps<T extends string = string> { label: string; options: readonly PillOption<T>[]; value: T; onChange: (value: T) => void; disabled?: boolean; className?: string }
export function PillSelect<T extends string>({ label, options, value, onChange, disabled = false, className = '' }: PillSelectProps<T>) {
  const enabled = options.filter(option => !option.disabled && !disabled);
  const focusValue = enabled.some(option => option.value === value) ? value : enabled[0]?.value;
  return <div role="radiogroup" aria-label={label} className={`s-ui s-pill-select ${className}`}>
    {options.map(option => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} tabIndex={focusValue === option.value ? 0 : -1} disabled={disabled || option.disabled} className="s-pill-option" onClick={() => onChange(option.value)} onKeyDown={event => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !enabled.length) return;
      event.preventDefault();
      const index = enabled.findIndex(item => item.value === option.value);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : (index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + enabled.length) % enabled.length;
      onChange(enabled[next].value);
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')[next]?.focus();
    }}>{option.label}</button>)}
  </div>;
}
