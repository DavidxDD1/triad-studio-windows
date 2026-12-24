import { Avatar, type CornerBadgeStatus } from '../primitives/Avatar';
import { ListRow } from '../primitives/ListRow';
import { AgentGlyph, agentNames } from './AgentGlyph';
import type { HandoffEvent } from './TriAgentStage';
import './domain.css';

export interface ActivityItem extends HandoffEvent { id?: string; summary?: string }
export interface ActivityFeedProps { events: readonly ActivityItem[]; onSelect?: (event: ActivityItem) => void; emptyMessage?: string; className?: string }
const kindLabels: Record<HandoffEvent['kind'], string> = { dispatch: '派单', consult: '请示', return: '回传', verify: '验收', block: '拦截', deliver: '交付' };
export function ActivityFeed({ events, onSelect, emptyMessage = '暂无动态。创建任务后，交接记录会显示在这里。', className = '' }: ActivityFeedProps) {
  return <div className={`s-ui s-activity-feed ${className}`} role="log" aria-label="实时动态" aria-live="polite" aria-relevant="additions">
    {events.length ? <ol>{events.map((event, index) => {
      const date = new Date(event.ts);
      const time = Number.isNaN(date.getTime()) ? event.ts : date.toLocaleTimeString('zh-CN', { hour12: false });
      const status: CornerBadgeStatus = event.kind === 'block' ? 'blocked' : event.kind === 'return' || event.kind === 'deliver' ? 'complete' : 'running';
      return <li key={event.id ?? `${event.ts}-${event.jobId}-${index}`}><ListRow leading={<Avatar name={agentNames[event.from]} status={status}><AgentGlyph agent={event.from} size="lg" decorative /></Avatar>} title={`${agentNames[event.from]} → ${agentNames[event.to]} · ${kindLabels[event.kind]}${event.reason ? ` · ${event.reason}` : ''}`} description={event.summary ?? `任务 #${event.jobId}${event.round ? ` · 第 ${event.round} 轮` : ''}`} timestamp={time} dateTime={Number.isNaN(date.getTime()) ? undefined : event.ts} onClick={onSelect ? () => onSelect(event) : undefined} /></li>;
    })}</ol> : <p className="s-empty">{emptyMessage}</p>}
  </div>;
}
