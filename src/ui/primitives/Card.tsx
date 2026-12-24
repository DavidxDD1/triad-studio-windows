import type { ComponentPropsWithRef } from 'react';
import './primitives.css';

export interface CardProps extends ComponentPropsWithRef<'div'> { variant?: 'default' | 'hero'; padding?: 'normal' | 'compact' }
export function Card({ variant = 'default', padding = 'normal', className = '', ...props }: CardProps) {
  return <div {...props} className={`s-ui s-card s-card--${variant} ${padding === 'compact' ? 's-card--compact' : ''} ${className}`} />;
}
