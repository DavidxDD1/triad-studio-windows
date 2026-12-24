import type { ComponentPropsWithRef, ReactNode } from 'react';
import './primitives.css';

export type ButtonVariant = 'primary' | 'ink' | 'ghost' | 'quiet';
export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: 'small' | 'medium';
  loading?: boolean;
  fullWidth?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}
export function Button({ variant = 'ink', size = 'medium', loading = false, fullWidth = false, leadingIcon, trailingIcon, children, className = '', disabled, type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={`s-ui s-button s-button--${variant} s-button--${size} ${fullWidth ? 's-button--full' : ''} ${className}`}>
    <span className="s-button-content">{leadingIcon}{children}{trailingIcon}</span>
    {loading && <span className="s-button-loading" aria-hidden="true"><span className="s-loading-ring" /></span>}
  </button>;
}
