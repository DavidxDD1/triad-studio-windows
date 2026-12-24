import type { StudioConfig, WorkflowAgent } from "../../server/types.js";
export interface Tool { id: string; label: string; file?: string; output: string; failed: boolean }
export function geminiSlug(model: StudioConfig["gemini"]): string;
export function acpModelValue(model: string, setting?: { options?: { value: string; name?: string }[] }): string;
export function runAgent(input: {
  agent: WorkflowAgent; config: StudioConfig; cwd: string; prompt: string; signal: AbortSignal;
  session?: string; classify?: boolean; onTool?: (tool: Tool) => void; onText?: (text: string) => void;
}): Promise<{ output: string; model: string; session?: string }>;
