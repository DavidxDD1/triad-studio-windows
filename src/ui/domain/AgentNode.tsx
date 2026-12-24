import { AgentGlyph, agentNames, agentRoles, type Agent } from './AgentGlyph';
import './domain.css';

export type AgentNodeState = 'idle' | 'working' | 'thinking' | 'lead' | 'waiting' | 'blocked' | 'offline';
export interface AgentNodeProps { agent: Agent; state?: AgentNodeState; action?: string; elapsed?: string; quota?: { pct: number; guard: number }; onSelect?: (agent: Agent) => void; className?: string }
export const agentStateLabels: Record<AgentNodeState, string> = { idle: '待命', working: '工作中', thinking: '思考中', lead: '主导', waiting: '等待回传', blocked: '额度拦截', offline: '离线' };
export function AgentNode({ agent, state = 'idle', action, elapsed, quota, onSelect, className = '' }: AgentNodeProps) {
  const note = state === 'blocked' && quota ? quota.pct < quota.guard ? `额度 ${quota.pct}% < ${quota.guard}%` : `额度 ${quota.pct}% · 守门 ${quota.guard}%` : action ?? agentStateLabels[state];
  const content = <>
    <div className="s-agent-pedestal">
      {state === 'lead' && <span className="s-agent-lead s-caption">主导</span>}
      <span className="s-agent-ring" aria-hidden="true" />
      {(state === 'working' || state === 'thinking') && <span className="s-agent-pulse s-pulse-ring" aria-hidden="true" />}
      <AgentGlyph agent={agent} size="lg" decorative />
      {state === 'blocked' && <span className="s-agent-block" aria-hidden="true">‖</span>}
    </div>
    <span className="s-agent-name">{agentNames[agent]}{state === 'offline' ? ' · 离线' : ''}</span>
    <span className="s-caption s-muted">{agentRoles[agent]}</span>
    <span className="s-agent-action s-mono">{note}{elapsed ? ` · ${elapsed}` : ''}</span>
  </>;
  const classes = `s-ui s-agent-node s-agent-node--${state} ${className}`;
  return onSelect ? <button type="button" className={classes} aria-label={`${agentNames[agent]} · ${agentStateLabels[state]} · ${note}`} onClick={() => onSelect(agent)}>{content}</button> : <div className={classes} role="group" aria-label={`${agentNames[agent]} · ${agentStateLabels[state]}`}>{content}</div>;
}
