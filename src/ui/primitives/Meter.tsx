import './primitives.css';

export interface MeterProps { value: number; max?: number; min?: number; guard?: number; guardLabel?: string; label: string; className?: string }
export function Meter({ value, max = 100, min = 0, guard, guardLabel, label, className = '' }: MeterProps) {
  const upper = Number.isFinite(max) && max > min ? max : min + 100;
  const safe = Number.isFinite(value) ? Math.min(upper, Math.max(min, value)) : min;
  const percent = (safe - min) / (upper - min) * 100;
  const tick = guard !== undefined && Number.isFinite(guard) ? Math.min(100, Math.max(0, (guard - min) / (upper - min) * 100)) : undefined;
  return <div className={`s-ui s-meter ${className}`} role="meter" aria-label={label} aria-valuenow={safe} aria-valuemin={min} aria-valuemax={upper} aria-valuetext={`${safe}${upper === 100 && min === 0 ? '%' : ''}${tick !== undefined ? `，守门 ${guard}` : ''}`}>
    <div className="s-meter-track"><span className="s-meter-fill" style={{ width: `${percent}%` }} />{tick !== undefined && <span className="s-meter-tick" style={{ left: `${tick}%` }} />}</div>
    {tick !== undefined && <span className="s-meter-tick-label" style={{ left: `${tick}%` }} aria-hidden="true">{guardLabel ?? guard}</span>}
  </div>;
}
