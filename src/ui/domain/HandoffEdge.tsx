import { Icon } from '../primitives/Icons';
import './domain.css';

export type HandoffEdgeState = 'dormant' | 'passing' | 'awaiting' | 'returned' | 'blocked';
export type HandoffDirection = 'left' | 'right';
export interface HandoffEdgeProps { state?: HandoffEdgeState; direction?: HandoffDirection; label?: string; className?: string }
export const handoffStateLabels: Record<HandoffEdgeState, string> = { dormant: '链路空闲', passing: '正在传球', awaiting: '等待回传至 Gemini', returned: '已回传至 Gemini', blocked: '守门拦截 · 退出码 42' };
/** direction is Gemini → peer. Awaiting and returned always reverse that direction. */
export function HandoffEdge({ state = 'dormant', direction = 'right', label, className = '' }: HandoffEdgeProps) {
  const returning = state === 'awaiting' || state === 'returned';
  const leftward = returning ? direction === 'right' : direction === 'left';
  return <div className={`s-ui s-handoff s-handoff--${state} ${className}`} role="img" aria-label={`${label ? `${label} · ` : ''}${handoffStateLabels[state]} · ${leftward ? '向左' : '向右'}`}>
    <span className="s-handoff-label s-caption" aria-hidden="true">{label ?? handoffStateLabels[state]}</span>
    <span className="s-handoff-line" data-left={leftward} aria-hidden="true">
      {state === 'passing' && <span className="s-flow-dash" />}
      {(state === 'passing' || state === 'awaiting') && <Icon name="chevronDown" size="sm" />}
      {state === 'returned' && <span className="s-return-dot" />}
    </span>
    {state === 'blocked' && <span className="s-edge-block s-mono" aria-hidden="true">‖ 42</span>}
  </div>;
}
