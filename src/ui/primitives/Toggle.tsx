import type { ComponentPropsWithRef, ReactNode } from 'react';
import './primitives.css';

export interface ToggleProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'onChange' | 'size'> { label: ReactNode; onChange?: (checked: boolean) => void }
export function Toggle({ label, onChange, className = '', ...props }: ToggleProps) {
  return <label className={`s-ui s-toggle-label ${className}`}><input {...props} type="checkbox" role="switch" className="s-toggle" onChange={event => onChange?.(event.target.checked)} /><span>{label}</span></label>;
}
