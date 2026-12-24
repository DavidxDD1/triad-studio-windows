import type { RouteLevel } from './TriAgentStage';
import './domain.css';

export interface RouteBadgeProps { route: RouteLevel; className?: string }
export function RouteBadge({ route, className = '' }: RouteBadgeProps) {
  return <span className={`s-ui s-route-badge s-route-badge--${route.toLowerCase()} s-mono ${className}`} aria-label={`${route} 任务分级${route === 'L2' ? ' · 需要只读请示' : ''}`}>{route === 'L2' && <span aria-hidden="true">○</span>}{route}</span>;
}
