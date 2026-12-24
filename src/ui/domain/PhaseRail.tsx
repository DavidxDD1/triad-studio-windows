import './domain.css';

export const phases = [
  { id: 'intake', label: '接收' }, { id: 'route', label: '分级' }, { id: 'consult', label: '请示' },
  { id: 'dispatch', label: '派单' }, { id: 'execute', label: '执行' }, { id: 'verify', label: '验收' }, { id: 'deliver', label: '交付' },
] as const;
export type PhaseId = typeof phases[number]['id'];
export type PhaseState = 'completed' | 'current' | 'pending' | 'skipped';
export interface PhaseRailProps { current?: PhaseId | null; skipped?: readonly PhaseId[]; states?: Partial<Record<PhaseId, PhaseState>>; elapsed?: string; narration?: string; className?: string }
export function PhaseRail({ current = 'intake', skipped = [], states, elapsed, narration, className = '' }: PhaseRailProps) {
  const index = phases.findIndex(phase => phase.id === current);
  return <div className={`s-ui s-phase-section ${className}`}>
    <ol className="s-phase-rail" aria-label="任务生命周期">
      {phases.map((phase, position) => {
        const state = states?.[phase.id] ?? (position === index ? 'current' : skipped.includes(phase.id) ? 'skipped' : position < index ? 'completed' : 'pending');
        return <li key={phase.id} className={`s-phase s-phase--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
          <span className="s-phase-dot" aria-hidden="true" /><span className="s-phase-label">{phase.label}</span>
          <span className="s-sr-only"> · {({ completed: '已完成', current: '当前', pending: '待处理', skipped: '已跳过' })[state]}</span>
          {state === 'current' && elapsed && <span className="s-phase-time s-mono">{elapsed}</span>}
        </li>;
      })}
    </ol>
    {narration && <p className="s-stage-narration s-small" role="status" aria-live="polite" aria-atomic="true">{narration}</p>}
  </div>;
}
