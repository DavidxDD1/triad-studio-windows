import { useId, type ReactNode } from 'react';
import './primitives.css';

export interface TabItem<T extends string = string> { value: T; label: ReactNode; content?: ReactNode; disabled?: boolean }
export interface TabsProps<T extends string = string> { label: string; items: readonly TabItem<T>[]; value: T; onChange: (value: T) => void; className?: string }
export function Tabs<T extends string>({ label, items, value, onChange, className = '' }: TabsProps<T>) {
  const id = useId();
  const enabled = items.filter(item => !item.disabled);
  const focusValue = enabled.some(item => item.value === value) ? value : enabled[0]?.value;
  return <div className={`s-ui ${className}`}>
    <div className="s-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => <button key={item.value} type="button" className="s-tab" role="tab" id={`${id}-tab-${index}`} aria-controls={item.content !== undefined ? `${id}-panel-${index}` : undefined} aria-selected={value === item.value} disabled={item.disabled} tabIndex={focusValue === item.value ? 0 : -1} onClick={() => onChange(item.value)} onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !enabled.length) return;
        event.preventDefault();
        const current = enabled.findIndex(entry => entry.value === item.value);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length;
        onChange(enabled[next].value);
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')[next]?.focus();
      }}>{item.label}</button>)}
    </div>
    {items.map((item, index) => item.content !== undefined && <div key={item.value} role="tabpanel" id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`} hidden={value !== item.value} tabIndex={0}>{item.content}</div>)}
  </div>;
}
