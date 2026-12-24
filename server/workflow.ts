import fs from "node:fs";
import path from "node:path";

import type { WorkflowAgent, ProjectWorkflow, ProjectWorkflowStep as WorkflowStep } from "./types.js";
export type { WorkflowAgent, ProjectWorkflow, WorkflowStep };

export type WorkflowValidation =
  | { ok: true; workflow: ProjectWorkflow }
  | { ok: false; error: string };

export const DEFAULT_WORKFLOW: ProjectWorkflow = {
  version: 1,
  steps: [],
  maxRounds: 3,
  maxDurationMinutes: 30
};

function workflowPath(cwd: string) { return path.join(cwd, ".triad", "workflow.json"); }

export function readProjectWorkflow(cwd: string): ProjectWorkflow | null {
  const file = workflowPath(cwd);
  if (!fs.existsSync(file)) return null;
  let validation: WorkflowValidation;
  try { validation = validateWorkflow(JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""))); }
  catch { throw new Error(".triad/workflow.json 无法读取，请检查文件内容与权限"); }
  if (!validation.ok) throw new Error(".triad/workflow.json 配置错误，" + validation.error);
  return validation.workflow;
}

export function validateWorkflow(input: unknown): WorkflowValidation {
  if (!input || typeof input !== "object") return { ok: false, error: "流程配置必须是对象" };
  const raw = input as Record<string, unknown>;
  if (raw.version !== undefined && raw.version !== 1) return { ok: false, error: "不支持的流程配置版本" };
  if (!Array.isArray(raw.steps)) return { ok: false, error: "流程步骤必须是数组" };
  if (raw.steps.length > 16) return { ok: false, error: "最多配置 16 个流程步骤" };
  const steps: WorkflowStep[] = [];
  const maxRounds = raw.maxRounds ?? 3;
  const maxDurationMinutes = raw.maxDurationMinutes ?? 30;
  if (typeof maxRounds !== "number" || !Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 8)
    return { ok: false, error: "轮数必须为 1 到 8 的整数" };
  if (typeof maxDurationMinutes !== "number" || !Number.isInteger(maxDurationMinutes) || maxDurationMinutes < 5 || maxDurationMinutes > 180)
    return { ok: false, error: "时限必须为 5 到 180 分钟的整数" };
  for (const [index, item] of raw.steps.entries()) {
    if (!item || typeof item !== "object") return { ok: false, error: `第 ${index + 1} 个步骤无效` };
    const row = item as Record<string, unknown>;
    if (typeof row.agent !== "string" || !["gemini", "claude", "codex"].includes(row.agent)) return { ok: false, error: `第 ${index + 1} 个步骤模型无效` };
    if (row.id !== undefined && (typeof row.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(row.id))) return { ok: false, error: `第 ${index + 1} 个步骤 ID 无效` };
    if (row.enabled !== undefined && typeof row.enabled !== "boolean") return { ok: false, error: `第 ${index + 1} 个步骤启用状态无效` };
    const id = String(row.id ?? "step-" + (index + 1));
    if (steps.some(step => step.id === id)) return { ok: false, error: "流程步骤 ID 重复" };
    steps.push({ id, agent: row.agent as WorkflowAgent, enabled: row.enabled !== false });
  }
  const workflow: ProjectWorkflow = { version: 1, steps, maxRounds, maxDurationMinutes };
  if (!workflow.steps.some(step => step.enabled)) return { ok: false, error: "至少启用一个模型步骤" };
  return { ok: true, workflow };
}

export function writeProjectWorkflow(cwd: string, input: unknown): { ok: true; workflow: ProjectWorkflow } | { ok: false; error: string } {
  const validation = validateWorkflow(input);
  if (!validation.ok) return validation;
  const workflow = validation.workflow;
  if (!path.isAbsolute(cwd) || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, error: "项目目录不存在" };
  const directory = path.join(cwd, ".triad");
  if (fs.lstatSync(directory, { throwIfNoEntry: false })?.isSymbolicLink()) return { ok: false, error: ".triad 不能是目录链接" };
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = workflowPath(cwd);
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(workflow, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temp, file);
  return { ok: true, workflow };
}

export function enabledWorkflowSteps(workflow: ProjectWorkflow): WorkflowStep[] {
  return workflow.steps.filter(step => step.enabled);
}
