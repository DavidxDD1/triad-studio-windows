import { useEffect, useId, useState, type ReactNode } from 'react';
import { Icon } from './Icons';
import './primitives.css';

export interface StatusPillProps { children: ReactNode; icon?: ReactNode; duration?: number; floating?: boolean; onDismiss?: () => void; className?: string }
/** Use duration={0} for a persistent status; only one floating pill is visible. */
export function StatusPill({ children, icon = <Icon name="check" size="sm" />, duration = 4000, floating = true, onDismiss, className = '' }: StatusPillProps) {
  const id = useId();
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(true);
    const replace = (event: Event) => { if ((event as CustomEvent<string>).detail !== id) setVisible(false); };
    if (floating) {
      window.dispatchEvent(new CustomEvent('studio:status-pill', { detail: id }));
      window.addEventListener('studio:status-pill', replace);
    }
    const timer = duration > 0 ? window.setTimeout(() => { setVisible(false); onDismiss?.(); }, duration) : undefined;
    return () => { window.clearTimeout(timer); window.removeEventListener('studio:status-pill', replace); };
  }, [id, duration, floating, children, onDismiss]);
  return visible ? <div className={`s-ui s-status-pill ${floating ? 's-status-pill--floating' : ''} ${className}`} role="status" aria-live="polite"><span aria-hidden="true">{icon}</span>{children}</div> : null;
}
