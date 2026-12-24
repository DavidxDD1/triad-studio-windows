import type { ReactNode, MouseEventHandler } from 'react';
import './primitives.css';

export interface ListRowProps { leading?: ReactNode; title: ReactNode; description?: ReactNode; trailing?: ReactNode; timestamp?: string; dateTime?: string; onClick?: MouseEventHandler<HTMLButtonElement>; disabled?: boolean; className?: string }
export function ListRow({ leading, title, description, trailing, timestamp, dateTime, onClick, disabled, className = '' }: ListRowProps) {
  const contents = <>{leading}<span className="s-list-row-main"><span className="s-list-row-title">{title}</span>{description && <span className="s-list-row-description">{description}</span>}</span><span className="s-list-row-trailing">{trailing}{timestamp && <time dateTime={dateTime} className="s-list-row-time">{timestamp}</time>}</span></>;
  return onClick ? <button type="button" className={`s-ui s-list-row ${className}`} onClick={onClick} disabled={disabled}>{contents}</button> : <div className={`s-ui s-list-row ${className}`}>{contents}</div>;
}
