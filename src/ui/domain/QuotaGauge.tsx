import { useEffect, useState } from 'react';
import { Meter } from '../primitives/Meter';
import { AgentGlyph, agentNames, type Agent } from './AgentGlyph';
import './domain.css';

export interface QuotaGaugeProps { agent: Agent; remaining: number | null; guard?: number; resetLabel?: string; resetAt?: string; className?: string }
export function formatQuotaReset(resetAt: string, now = Date.now()): string {
  const deadline = Date.parse(resetAt);
  if (!Number.isFinite(deadline)) return '时间待更新';
  const minutes = Math.max(0, Math.ceil((deadline - now) / 60_000));
  if (!minutes) return '待刷新';
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}
export function QuotaGauge({ agent, remaining, guard = 20, resetLabel, resetAt, className = '' }: QuotaGaugeProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!resetAt || resetLabel || !Number.isFinite(Date.parse(resetAt))) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [resetAt, resetLabel]);
  const value = remaining !== null && Number.isFinite(remaining) ? Math.max(0, Math.min(100, remaining)) : null;
  const threshold = Math.max(0, Math.min(100, guard));
  const blocked = value !== null && value < threshold;
  return <section className={`s-ui s-quota-gauge ${blocked ? 's-quota-gauge--blocked' : ''} ${className}`} aria-label={`${agentNames[agent]} 额度`}>
    <div className="s-quota-header"><span className="s-inline"><AgentGlyph agent={agent} size="sm" decorative /><span className="s-caption">{agentNames[agent]}</span></span>{(resetLabel || resetAt) && <time className="s-quota-reset s-mono" dateTime={resetAt}>重置 {resetLabel ?? (resetAt ? formatQuotaReset(resetAt, now) : '')}</time>}</div>
    <div className="s-quota-value"><span className="s-mono">{value ?? '—'}{value !== null && <span className="s-quota-unit">%</span>}</span>{blocked && <span className="s-caption">▲ 低于守门</span>}</div>
    <Meter value={value ?? 0} guard={threshold} guardLabel={`${threshold}`} label={`${agentNames[agent]} 剩余额度${value === null ? '，尚未读取' : ''}`} />
    <div className="s-quota-footer s-caption s-muted"><span>{value === null ? '尚未读取额度' : '剩余额度'}</span><span>守门 {threshold}%</span></div>
  </section>;
}
