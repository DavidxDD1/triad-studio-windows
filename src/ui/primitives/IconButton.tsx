import type { ComponentPropsWithRef } from 'react';
import { Icon } from './Icons';
import './primitives.css';

export interface IconButtonProps extends ComponentPropsWithRef<'button'> { label: string; variant?: 'ghost' | 'fab' }
export function IconButton({ label, variant = 'ghost', className = '', type = 'button', title, children, ...props }: IconButtonProps) {
  return <button {...props} type={type} aria-label={label} data-tip={title ?? label} className={`s-ui s-icon-button s-icon-button--${variant} ${className}`}>{children}</button>;
}
export type FABProps = Omit<IconButtonProps, 'variant' | 'label'> & { label?: string; fixed?: boolean };
export function FAB({ label = '打开命令面板 · ⌘K', fixed = true, className = '', children = <Icon name="plus" />, ...props }: FABProps) {
  return <IconButton {...props} label={label} variant="fab" className={`${fixed ? 's-fab' : ''} ${className}`}>{children}</IconButton>;
}
