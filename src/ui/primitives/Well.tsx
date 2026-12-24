import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import './primitives.css';

export interface WellProps extends ComponentPropsWithRef<'div'> { tone?: 'default' | 'soft' }
export function Well({ tone = 'default', className = '', ...props }: WellProps) {
  return <div {...props} className={`s-ui s-well ${tone === 'soft' ? 's-well--soft' : ''} ${className}`} />;
}
export interface FieldProps { label: ReactNode; hint?: ReactNode; error?: string; mono?: boolean }
export type InputProps = ComponentPropsWithRef<'input'> & FieldProps;
export type TextareaProps = ComponentPropsWithRef<'textarea'> & FieldProps;

export function Input({ label, hint, error, mono = false, id, className = '', 'aria-describedby': describedBy, ...props }: InputProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const description = [describedBy, hint || error ? `${fieldId}-hint` : undefined].filter(Boolean).join(' ') || undefined;
  return <div className="s-ui s-field">
    <label className="s-field-label" htmlFor={fieldId}>{label}</label>
    <input {...props} id={fieldId} aria-describedby={description} aria-invalid={error ? true : props['aria-invalid']} className={`s-input ${mono ? 's-input--mono' : ''} ${className}`} />
    {(hint || error) && <span id={`${fieldId}-hint`} className="s-field-hint" role={error ? 'alert' : undefined}>{error ?? hint}</span>}
  </div>;
}
export function Textarea({ label, hint, error, mono = false, id, className = '', 'aria-describedby': describedBy, rows = 3, ...props }: TextareaProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const description = [describedBy, hint || error ? `${fieldId}-hint` : undefined].filter(Boolean).join(' ') || undefined;
  return <div className="s-ui s-field">
    <label className="s-field-label" htmlFor={fieldId}>{label}</label>
    <textarea {...props} rows={rows} id={fieldId} aria-describedby={description} aria-invalid={error ? true : props['aria-invalid']} className={`s-input ${mono ? 's-input--mono' : ''} ${className}`} />
    {(hint || error) && <span id={`${fieldId}-hint`} className="s-field-hint" role={error ? 'alert' : undefined}>{error ?? hint}</span>}
  </div>;
}
