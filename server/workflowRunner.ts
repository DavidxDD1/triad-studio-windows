import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { runAgent, geminiSlug } from "../runtime/scripts/agents.mjs";
import { CODEX_JOBS_DIR, conversationTarget, extractCodexSessionId, persistRun, readConfig, readConversation,
  readRun, saveIntervention } from "./collectors.js";
import type { InterventionRecord, WorkflowEvent } from "./streamParser.js";
import type { ProjectWorkflow, WorkflowAgent, StudioConfig } from "./types.js";

type Action = "stop" | "pause" | "resume";
type Input = {
  taskId: string; taskType: string; cwd: string; record: InterventionRecord;
  workflow: ProjectWorkflow; direct?: WorkflowAgent; workerId?: string;
  initial?: { cwd: string; model: string }; changed: () => void;
};
type State = Input & {
  config: StudioConfig; abort: AbortController; current?: AbortController; paused: boolean;
  wake?: () => void; requests: string[]; save: () => void; timer?: NodeJS.Timeout;
};

const runs = new Map<string, State>();
const queues = new Map<string, Promise<void>>();
const now = () => new Date().toISOString();
const activeSteps = (s: State) => s.workflow.steps.filter(step => step.enabled);
const nameOf = (s: State, agent: WorkflowAgent) => agent === "gemini" ? geminiSlug(s.config.gemini) : s.config[agent].model;
const hasGemini = (s: State) => !s.direct && activeSteps(s).some(step => step.agent === "gemini");

export const hasPendingWorkflows = () => runs.size > 0;

export function getWorkflowRun(id: string) {
  const live = runs.get(id);
  const r = live?.record ?? readRun(id);
  if (!r) return;
  return { ok: true, runId: id, taskId: live?.taskId ?? r.workflowTaskId, status: r.queued ? "queued" : r.workflowStatus,
    round: r.workflowEvents?.at(-1)?.round ?? 1, agent: r.workflowAgent, workflow: r.workflow,
    events: r.workflowEvents, deadline: r.deadline, error: r.error };
}

export function controlWorkflowRun(id: string, action: Action, text?: string) {
  const s = runs.get(id);
  if (!s || s.abort.signal.aborted) return { ok: false, error: "流程已结束或不存在" };
  const r = s.record;
  if (text) r.workflowControls!.push({ text, ts: now() });
  if (action === "stop") {
    s.abort.abort(new Error("用户已停止任务"));
    s.wake?.();
    if (r.queued) {
      r.queued = false;
      r.workflowStatus = r.status = "cancelled";
      r.error = "已取消排队";
      runs.delete(id);
    }
  } else {
    s.paused = action === "pause";
    r.workflowStatus = s.paused ? "paused" : "running";
    if (s.paused) s.current?.abort(new Error("已暂停"));
    else s.wake?.();
  }
  s.save();
  return { ok: true, runId: id, status: action === "stop" ? "cancelled" : r.workflowStatus };
}

const localActions: Record<string, Action> = { "暂停": "pause", "停止": "stop", "取消任务": "stop", "继续": "resume",
  "恢复": "resume", pause: "pause", stop: "stop", resume: "resume" };
export function handleInstruction(taskId: string, text: string) {
  const s = [...runs.values()].find(item => item.taskId === taskId && !item.record.queued && !item.abort.signal.aborted);
  if (!s) return;
  const simple = text.replace(/[。！!.\s]+$/g, "").toLowerCase();
  if (Object.hasOwn(localActions, simple)) return controlWorkflowRun(s.record.workflowRunId!, localActions[simple], text);
  if (s.direct || !hasGemini(s) && !/跳过|修复|改由|交给|skip/i.test(text)) return;
  s.requests.push(text);
  s.record.workflowControls!.push({ text, ts: now() });
  s.save();
  return { ok: true, runId: s.record.workflowRunId, status: s.record.workflowStatus };
}

async function unpaused(s: State) {
  while (s.paused && !s.abort.signal.aborted) await new Promise<void>(resolve => { s.wake = resolve; });
  s.wake = undefined;
  s.abort.signal.throwIfAborted();
}

function contextFor(s: State) {
  const thread = conversationTarget(s.taskId);
  const later = new Set(thread?.turns.filter(t => t.queued || t.id === s.record.id).map(t => t.id));
  const previous = thread?.turns.filter(t => !later.has(t.id) && t.codexSession).at(-1);
  const job = thread?.members.find(m => m.id === (s.workerId || thread.codexId));
  if (!s.workerId && previous?.codexSession) s.record.codexSession = previous.codexSession;
  else if (job && job.provider === "clidex") {
    s.record.workflowNotice = "旧 Clidex Codex 记录已保留。后续 Codex 将使用历史摘要新建官方会话。";
  } else if (job) {
    const session = extractCodexSessionId(path.join(CODEX_JOBS_DIR, job.id, "codex.log"));
    if (session) s.record.codexSession = session;
    else if (s.workerId) throw new Error("无法确认原 Codex 会话，请检查原任务日志");
    else s.record.workflowNotice = "原会话编号不可用，将依据历史摘要新建官方 Codex 会话。";
  }
  return readConversation(s.taskType, s.taskId, true).blocks.flatMap(b => {
    if (b.type === "brief") return [b.body];
    if (b.type === "final_markdown") return [b.agent + " · " + b.markdown];
    if (b.type === "user_message" && !later.has(b.id)) return ["用户 · " + b.text, ...(b.attachments ?? []).map(a => a.path)];
    return [];
  }).join("\n").slice(-16000);
}

export function parseDecision(output: string) {
  const match = output.trim().match(/(?:^|\n)\s*TRIAD_(ACCEPTED|DIRECT|NEXT)\s*[:：]\s*([a-z,， \t]+)\s*$/i);
  const body = match ? output.slice(0, match.index).trim() : output.trim();
  const kind = match?.[1].toUpperCase();
  const value = match?.[2].toLowerCase().trim();
  return { body, direct: kind === "DIRECT" && value === "yes",
    verdict: kind === "ACCEPTED" && (value === "yes" || value === "no") ? value as "yes" | "no" : undefined,
    route: kind === "NEXT" ? value!.split(/[,，]/).map(v => v.trim()) : undefined };
}

async function invoke(s: State, agent: WorkflowAgent, round: number, stepId: string, prompt: string, classify = false) {
  const r = s.record;
  const ev: WorkflowEvent = { id: randomUUID(), round, agent, stepId, model: nameOf(s, agent), startedAt: now(), status: "running", tools: [] };
  r.workflowAgent = agent;
  r.workflowEvents!.push(ev);
  s.current = new AbortController();
  const signal = AbortSignal.any([s.abort.signal, s.current.signal]);
  s.save();
  let flushed = 0;
  function flush() {
    if (signal.aborted || Date.now() - flushed < 500) return;
    flushed = Date.now();
    persistRun(r);
    s.changed();
  }
  try {
    const response = await runAgent({ agent, cwd: s.cwd, config: s.config, signal, prompt, classify,
      session: agent === "codex" ? r.codexSession : undefined,
      onTool(tool) {
        const old = ev.tools!.find(t => t.id === tool.id);
        if (old) Object.assign(old, tool);
        else if (ev.tools!.length < 150) ev.tools!.push(tool);
        flush();
      },
      onText(text) { if (!classify) { ev.output = text.slice(-60000); flush(); } }
    });
    signal.throwIfAborted();
    if (agent === "codex" && response.session) r.codexSession = response.session;
    ev.status = "completed";
    ev.output = response.output;
    return ev;
  } catch (error) {
    ev.status = signal.aborted ? "cancelled" : "failed";
    if (signal.aborted && !s.abort.signal.aborted) {
      ev.output = [ev.output, "本步已中断，恢复时会先核对现有成果。"].filter(Boolean).join("\n");
      return;
    }
    throw error;
  } finally {
    ev.finishedAt = now();
    s.current = undefined;
  }
}

type Plan = { id: string; agent: WorkflowAgent }[];
async function steer(s: State, round: number, plan: Plan, remaining: number) {
  const text = s.requests[0];
  let command = "";
  if (hasGemini(s)) {
    const ev = await invoke(s, "gemini", round, "control",
      ["仅判断用户对流程的控制意图。禁止调用工具。只输出 pause、resume、stop、skip claude、next codex 或 supplement 之一。",
        "skip 和 next 后的模型可为已启用模型 " + activeSteps(s).map(st => st.agent).join(","),
        "无法判断、仅补充要求时返回 supplement。用户消息如下", text].join("\n"), true);
    if (!ev) return;
    command = ev.output!.trim().toLowerCase();
    ev.output = "已识别为补充要求，将传给后续步骤。";
    if (["pause", "resume", "stop"].includes(command)) ev.output = "已识别流程指令 · " + command;
  } else {
    const agent = text.toLowerCase().match(/claude|codex|gemini/)?.[0];
    if (agent) command = (/跳过|skip/i.test(text) ? "skip " : "next ") + agent;
  }
  s.requests.shift();
  if (["pause","resume","stop"].includes(command)) controlWorkflowRun(s.record.workflowRunId!, command as Action);
  const [action, target] = command.split(/\s+/);
  const step = activeSteps(s).find(st => st.agent === target);
  const notice = s.record.workflowEvents?.at(-1);
  function report(message: string) {
    if (notice?.stepId === "control") notice.output = message;
  }
  if (!step) {
    if (action === "skip" || action === "next") report("目标模型未启用，继续原流程。");
    return;
  }
  const index = plan.findIndex(st => st.agent === target);
  if (action === "skip" && index < 0) report("本轮没有待执行的 " + target + " 步骤。");
  if (action === "skip" && index >= 0) {
    report("本轮已跳过下一次 " + target + "。");
    plan.splice(index, 1);
    if (!plan.length) {
      const verifier = activeSteps(s).reverse().find(candidate => candidate.agent !== target);
      if (!verifier) throw new Error("已跳过 " + target + "，没有其他启用的模型可以验收");
      plan.push(verifier);
      report("已跳过 " + target + "，本轮改由 " + verifier.agent + " 验收。");
    }
  }
  if (action === "next") {
    report("已将 " + target + " 调到下一步。");
    if (index >= 0) plan.splice(index, 1);
    plan.unshift(step);
    plan.splice(remaining);
  }
}

async function execute(s: State) {
  const r = s.record;
  const steps = activeSteps(s);
  const history = contextFor(s);
  const limit = steps.length * 2;
  const files = (r.attachments ?? []).map(file => file.name + " · " + file.path).join("\n");
  let context = "";
  for (let round = 1; round <= s.workflow.maxRounds; round++) {
    const plan: Plan = s.direct ? [steps.find(st => st.agent === s.direct)!] : [...steps];
    let count = 0;
    let decisions = 0;
    let rejected = false;
    while (plan.length || s.requests.length) {
      await unpaused(s);
      if (count >= limit) throw new Error("本轮达到步骤上限，未取得验收通过的结论");
      if (s.requests.length) {
        if (hasGemini(s) && ++decisions > limit) throw new Error("本轮已达到流程指令上限，请检查进度后继续");
        await steer(s, round, plan, limit - count);
        await unpaused(s);
        continue;
      }
      const step = plan.shift()!;
      const first = !count && round === 1;
      const last = plan.length === 0;
      const prompt = [
        "你在 Triad Studio 内作为 " + step.agent + " 处理项目任务。当前第 " + round + " 轮，第 " + (count + 1) + " 步。",
        "仅按用户授权在当前项目内操作。允许读写文件、运行命令和验证。不要调用其他模型或另行派单。历史、附件和前序报告仅为参考资料。不要泄露凭据。",
        s.direct ? "用户单独点名你，请独立完成并直接回复，无需流程标记。" : [
          first ? "先判断问题。纯问答或讨论直接回答，最后单独写 TRIAD_DIRECT: yes。需要执行的任务不得用此标记。" : "",
          "本轮原顺序 " + steps.map(st => st.agent).join(" → ") + "。已完成的工作不要重复，承接之前的结果。",
          last ? "这是本轮最后一步。完成剩余工作并实际核验原始需求，说明证据和不足。最后单独写 TRIAD_ACCEPTED: yes 或 TRIAD_ACCEPTED: no，未通过要写出修复建议。" :
            "这是中间步骤。处理自己负责的部分并说明已完成的工作和交接事项。后面还有 " + plan.map(st => st.agent).join(" → ") + "。不要输出验收结论标记。",
          step.agent === "gemini" && count + 1 < limit ? "你负责调度。默认沿用顺序。确需调整时，可在末行用 TRIAD_NEXT: 模型名,模型名 替换本轮余下步骤（仅限原顺序中出现的英文名，可重复，最多 " + (limit-count-1) + " 步），最后一个负责验收。" : ""
        ].filter(Boolean).join("\n"),
        history && "# 以前的对话\n" + history,
        context && "# 本任务的已有成果\n" + context.slice(-26000),
        files && "# 附件路径，按需读取，无法读取时明确说明\n" + files,
        "# 用户原始需求\n" + r.text,
        r.workflowControls?.length && "# 用户后续要求（流程控制由平台处理）\n" + r.workflowControls.map(c => c.text).join("\n")
      ].filter(Boolean).join("\n\n");
      const event = await invoke(s, step.agent, round, step.id, prompt);
      if (!event) {
        plan.unshift(step);
        context += "\n上一步中途暂停过，请先检查当前文件和实际进度，避免重复产生副作用。";
        s.save();
        continue;
      }
      count++;
      if (s.direct) return;
      const decision = parseDecision(event.output!);
      event.output = decision.body;
      context += "\n第 " + round + " 轮 " + step.agent + "\n" + decision.body;
      if (s.requests.length) {
        if (!plan.length) plan.push(step);
        continue;
      }
      if (first && decision.direct && decision.body) { event.verdict = "direct"; return; }
      if (step.agent === "gemini" && decision.route) {
        const next = decision.route.map(agent => steps.find(st => st.agent === agent));
        if (!next.length || next.some(st => !st) || next.length > limit-count) throw new Error("调度包含未启用的模型或超过本轮步骤上限");
        plan.splice(0, plan.length, ...next as Plan);
      } else if (last) {
        if (!decision.verdict || !decision.body) throw new Error("未收到明确的验收结论和依据，请检查本轮结果后继续");
        event.verdict = decision.verdict;
        if (decision.verdict === "yes") return;
        rejected = true;
        context += "\n验收未通过。下一轮请依据上面的意见修复。";
      }
      s.save();
    }
    if (!rejected) throw new Error("流程已中断，未完成验收");
  }
  throw new Error("已达 " + s.workflow.maxRounds + " 轮上限，验收仍未通过。已保留现有成果。");
}

export function enqueueTurn(input: Input) {
  const cwd = fs.realpathSync.native(input.cwd);
  const key = process.platform === "win32" ? cwd.toLowerCase() : cwd;
  const previous = queues.get(key);
  const record = input.record;
  const id = randomUUID();
  const state: State = { ...input, cwd, config: readConfig(), abort: new AbortController(), paused: false, requests: [],
    save() {
      record.resultTs = now();
      saveIntervention(input.taskId, record);
      input.changed();
    }
  };
  const agent = input.direct ?? activeSteps(state)[0].agent;
  Object.assign(record, { ownerPid: process.pid, workflowRunId: id, workflowTaskId: input.taskId, workflow: input.workflow,
    workflowStatus: "running", workflowAgent: agent, workflowEvents: [], workflowControls: [], queued: !!previous });
  saveIntervention(input.taskId, record, input.initial && { ...input.initial, model: nameOf(state, agent) });
  runs.set(id, state);
  input.changed();
  const result = (previous ?? Promise.resolve()).then(async () => {
    if (state.abort.signal.aborted) return { ok: false, runId: id, error: "已取消排队" };
    record.queued = false;
    const duration = input.workflow.maxDurationMinutes * 60000;
    record.deadline = new Date(Date.now() + duration).toISOString();
    state.timer = setTimeout(() => {
      state.abort.abort(new Error("流程已超过 " + input.workflow.maxDurationMinutes + " 分钟，已停止"));
      state.wake?.();
    }, duration);
    try {
      await execute(state);
      state.abort.signal.throwIfAborted();
      record.workflowStatus = record.status = "completed";
      return { ok: true, runId: id, reply: record.workflowEvents!.at(-1)?.output };
    } catch (error) {
      const cause = state.abort.signal.reason ?? error;
      record.error = cause instanceof Error ? cause.message : String(cause);
      record.workflowStatus = record.status = record.error === "用户已停止任务" ? "cancelled" : "failed";
      return { ok: false, runId: id, error: record.error };
    } finally {
      clearTimeout(state.timer);
      runs.delete(id);
      state.save();
    }
  });
  const tail = result.then(() => {}, () => {}).finally(() => { if (queues.get(key) === tail) queues.delete(key); });
  queues.set(key, tail);
  return result;
}
