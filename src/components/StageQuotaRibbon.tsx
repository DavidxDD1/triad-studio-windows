import type { StudioSnapshot } from "../types";
import { AGENT_BRAND, AgentLogo, type Agent } from "../ui";

interface StageQuotaRibbonProps {
  snapshot: StudioSnapshot;
  selectedAgent: "all" | Agent;
  onSelectAgent: (agent: "all" | Agent) => void;
}

export function StageQuotaRibbon({ snapshot, selectedAgent, onSelectAgent }: StageQuotaRibbonProps) {
  return <section className="sp-status-strip" aria-label="模型状态">
    {(["claude", "gemini", "codex"] as const).map((agent) => {
      const running = snapshot.activeRuns.some((run) => run.to === agent || (agent === "gemini" && run.from === agent));
      return <button key={agent} type="button" aria-pressed={selectedAgent === agent} onClick={() => onSelectAgent(selectedAgent === agent ? "all" : agent)}>
        <AgentLogo agent={agent} size="sm" /><span>{AGENT_BRAND[agent].name}</span><span className="sp-status-label">· {running ? agent === "codex" ? "执行中" : agent === "claude" ? "请示中" : "调度中" : agent === "gemini" ? "就绪" : "待命"}</span>
        {running && <span className="sp-breathing-dot" aria-hidden="true" />}
      </button>;
    })}
  </section>;
}
