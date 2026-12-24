import type { HTMLAttributes, ReactNode } from 'react';
import './primitives.css';

export type CornerBadgeStatus = 'running' | 'complete' | 'waiting' | 'blocked';
export interface CornerBadgeProps { status: CornerBadgeStatus }
const statusLabels: Record<CornerBadgeStatus, string> = { running: '运行', complete: '完成', waiting: '等待', blocked: '拦截' };
export function CornerBadge({ status }: CornerBadgeProps) {
  return <span className={`s-corner-badge s-corner-badge--${status}`} role="img" aria-label={statusLabels[status]}>{({ running: '•', complete: '✓', waiting: '○', blocked: '‖' })[status]}</span>;
}
export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> { name: string; src?: string; status?: CornerBadgeStatus; children?: ReactNode }
export function Avatar({ name, src, status, children, className = '', ...props }: AvatarProps) {
  return <span {...props} className={`s-ui s-avatar ${className}`}>
    {src ? <img src={src} alt={name} /> : <span role="img" aria-label={name}>{children ?? name.trim().slice(0, 2).toUpperCase()}</span>}
    {status && <CornerBadge status={status} />}
  </span>;
}
