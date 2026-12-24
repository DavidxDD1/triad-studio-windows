import { Card } from '../primitives/Card';
import { AgentNode, type AgentNodeProps, type AgentNodeState } from './AgentNode';
import { agentNames, type Agent } from './AgentGlyph';
import { HandoffEdge, type HandoffEdgeProps } from './HandoffEdge';
import { PhaseRail, type PhaseId } from './PhaseRail';
import './domain.css';

export type ConsultReason = '审美定调' | '关键架构' | '卡壳·2轮' | '用户点名';
export type RouteLevel = 'L0' | 'L1' | 'L2';
export interface AgentQuota { pct: number; guard: number; resetAt: string }
export interface HandoffEvent { ts: string; jobId: string; from: Agent; to: Agent; kind: 'dispatch' | 'consult' | 'return' | 'verify' | 'block' | 'deliver'; reason?: ConsultReason; phase: PhaseId; route: RouteLevel; round?: number; quota?: Record<Agent, AgentQuota> }
export interface StageModel { lead: Agent; phase: PhaseId | null; states: Record<Agent, AgentNodeState>; edges: Record<'claude' | 'codex', HandoffEdgeProps>; narration: string }
/** Consume chronological events for one job; no network or wall-clock assumptions. */
export function deriveStageModel(events: readonly HandoffEvent[]): StageModel {
  const model: StageModel = { lead: 'gemini', phase: null, states: { claude: 'idle', gemini: 'idle', codex: 'idle' }, edges: { claude: { state: 'dormant' }, codex: { state: 'dormant' } }, narration: '暂无任务。由 Gemini 接收目标并开始调度。' };
  for (const event of events) {
    // Claude and Codex never communicate directly.
    if (event.from !== 'gemini' && event.to !== 'gemini') continue;
    const peer = event.from === 'gemini' ? event.to : event.from;
    if (peer === 'gemini') continue;
    model.phase = event.phase;
    if (event.kind === 'dispatch' || event.kind === 'consult') {
      model.lead = event.to;
      model.states = { claude: 'idle', codex: 'idle', gemini: 'waiting', [event.to]: 'lead' };
      // A stage has only one passing edge; the other retains a calm link.
      model.edges = { claude: { state: 'dormant' }, codex: { state: 'dormant' }, [peer]: { state: 'passing', label: event.kind === 'consult' ? `请示 · ${event.reason ?? '待补充理由'}` : `派单 #${event.jobId}` } };
      model.narration = event.kind === 'consult' ? `Gemini 因「${event.reason ?? '待补充理由'}」请示 Claude，等待回复（第 ${event.round ?? 1} 轮）。` : `Gemini 已将任务单 #${event.jobId} 派给 Codex，等待回传 Diff。`;
    } else if (event.kind === 'block') {
      model.lead = 'gemini';
      model.states = { claude: 'idle', codex: 'idle', gemini: 'lead', [peer]: 'blocked' };
      model.edges = { claude: { state: 'dormant' }, codex: { state: 'dormant' }, [peer]: { state: 'blocked', label: '额度预检 · 42' } };
      model.narration = `${agentNames[peer]} 的额度预检未通过，退出码 42；等待重置或明确确认继续。`;
    } else {
      model.lead = 'gemini';
      model.states = { claude: 'idle', codex: 'idle', gemini: 'lead' };
      model.edges = { claude: { state: 'dormant' }, codex: { state: 'dormant' }, [peer]: { state: event.kind === 'return' ? 'returned' : 'dormant', label: event.kind === 'return' ? `回传 #${event.jobId}` : undefined } };
      model.narration = event.kind === 'return' ? `${agentNames[peer]} 已回传任务 #${event.jobId} 的结果，Gemini 接手。` : event.kind === 'verify' ? `Gemini 正在验收任务 #${event.jobId}。` : `任务 #${event.jobId} 已交付。`;
    }
  }
  return model;
}
export interface TriAgentStageProps { events?: readonly HandoffEvent[]; nodes?: Partial<Record<Agent, Omit<AgentNodeProps, 'agent' | 'onSelect'>>>; edges?: Partial<Record<'claude' | 'codex', HandoffEdgeProps>>; phase?: PhaseId | null; skippedPhases?: readonly PhaseId[]; narration?: string; elapsed?: string; onAgentSelect?: (agent: Agent) => void; className?: string }
export function TriAgentStage({ events = [], nodes, edges, phase, skippedPhases = [], narration, elapsed, onAgentSelect, className = '' }: TriAgentStageProps) {
  const model = deriveStageModel(events);
  const agents: Agent[] = ['claude', 'gemini', 'codex'];
  const effectiveStates = Object.fromEntries(agents.map(agent => [agent, nodes?.[agent]?.state ?? model.states[agent]])) as Record<Agent, AgentNodeState>;
  const explicitLead = agents.find(agent => nodes?.[agent]?.state === 'lead');
  const lead = explicitLead ?? (effectiveStates[model.lead] === 'lead' ? model.lead : agents.find(agent => effectiveStates[agent] === 'lead'));
  const leftEdge = { ...model.edges.claude, ...edges?.claude };
  const rightEdge = { ...model.edges.codex, ...edges?.codex };
  if (leftEdge.state === 'passing' && rightEdge.state === 'passing') rightEdge.state = 'awaiting';
  const latestQuota = [...events].reverse().find(event => event.quota)?.quota;
  const renderNode = (agent: Agent) => <AgentNode agent={agent} {...nodes?.[agent]} state={effectiveStates[agent] === 'lead' && lead !== agent ? 'working' : effectiveStates[agent]} quota={nodes?.[agent]?.quota ?? latestQuota?.[agent]} onSelect={onAgentSelect} />;
  return <Card variant="hero" className={`s-stage ${className}`}>
    <div className="s-stage-scroll"><div className="s-stage-topology" aria-label="Claude ← Gemini → Codex">
      {renderNode('claude')}<HandoffEdge {...leftEdge} direction="left" />{renderNode('gemini')}<HandoffEdge {...rightEdge} direction="right" />{renderNode('codex')}
    </div></div>
    <PhaseRail current={phase === undefined ? model.phase : phase} skipped={skippedPhases} elapsed={elapsed} narration={narration ?? model.narration} />
  </Card>;
}
