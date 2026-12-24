import { Card } from '../primitives/Card';
import { QuotaGauge, type QuotaGaugeProps } from './QuotaGauge';
import type { Agent } from './AgentGlyph';
import './domain.css';

export type QuotaPool = Omit<QuotaGaugeProps, 'agent' | 'className'>;
export interface QuotaTriadProps { quotas: Record<Agent, QuotaPool>; className?: string }
export function QuotaTriad({ quotas, className = '' }: QuotaTriadProps) {
  return <Card className={`s-quota-triad ${className}`}>{(['gemini', 'claude', 'codex'] as const).map(agent => <QuotaGauge key={agent} agent={agent} {...quotas[agent]} />)}</Card>;
}
