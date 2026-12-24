import type { ComponentPropsWithRef, ReactNode } from 'react';
import './primitives.css';

export interface ActionTileProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> { icon: ReactNode; label: string; description?: string }
/** An action, not a selection. ConsultComposer supplies its own radio semantics. */
export function ActionTile({ icon, label, description, className = '', type = 'button', ...props }: ActionTileProps) {
  return <button {...props} type={type} className={`s-ui s-action-tile ${className}`}>
    <span className="s-action-tile-icon" aria-hidden="true">{icon}</span>
    <span className="s-action-tile-label">{label}</span>
    {description && <span className="s-caption s-muted">{description}</span>}
  </button>;
}
