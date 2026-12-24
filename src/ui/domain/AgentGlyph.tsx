import { AgentLogo, type AgentLogoProps } from '../brand/AgentLogo';
import './domain.css';

export type Agent = 'gemini' | 'claude' | 'codex';
export const agentNames: Record<Agent, string> = { gemini: 'Gemini', claude: 'Claude', codex: 'Codex' };
export const agentRoles: Record<Agent, string> = { gemini: '调度中枢', claude: '只读顾问', codex: '执行交付' };
export interface AgentGlyphProps extends AgentLogoProps { decorative?: boolean }
export function AgentGlyph({ agent, decorative = false, ...props }: AgentGlyphProps) {
  return <AgentLogo agent={agent} role={decorative ? undefined : 'img'} aria-hidden={decorative || undefined}
    aria-label={decorative ? undefined : `${agentNames[agent]} · ${agentRoles[agent]}`} {...props} />;
}
