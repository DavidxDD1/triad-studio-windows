import type { ActiveRun, LedgerEntry } from "./types.js";
import type { InterventionRecord } from "./streamParser.js";

type Turn = { owner: string; record: InterventionRecord };
type Status = LedgerEntry["status"];

export interface Thread {
  entry: LedgerEntry;
  members: LedgerEntry[];
  turns: InterventionRecord[];
  codexId?: string;
}

const time = (ts: string) => Date.parse(ts) || 0;
const attention = (status: Status) => status === "failed" || status === "blocked";

// A run belongs to the turn which started it. A legacy run may itself have
// replies and children. Resolve the whole chain before pagination or filtering.
export function groupThreads(
  entries: Map<string, LedgerEntry>, runs: ActiveRun[],
  records: Map<string, InterventionRecord[]>, matchesReport: (id: string, reply: string) => boolean
) {
  const owners = new Map<string, Turn>();
  const links = new Map<string, Turn>();
  const consults = [...entries.values()].filter(e => e.channel === "claude" && e.detailSource?.type === "consult");
  for (const [owner, list] of records) {
    const parent = entries.get(owner);
    if (!parent) continue;
    for (const record of list) {
      const turn = { owner, record };
      owners.set(record.id, turn);
      if (record.linkedJobId && !links.has(record.linkedJobId)) links.set(record.linkedJobId, turn);
      if (record.linkedConsultId) links.set(record.linkedConsultId, turn);
      // Old Claude replies lack a report ID. Require the identical answer and
      // one unique report for this project within the original request window.
      else if (record.replyMarkdown && record.resultTs) {
        const candidates = consults.filter(e => e.id !== owner && e.cwd === parent.cwd &&
          time(e.timestamp) >= time(record.ts) && time(e.timestamp) <= time(record.resultTs!) &&
          matchesReport(e.id, record.replyMarkdown!));
        if (candidates.length === 1) links.set(candidates[0].id, turn);
      }
    }
  }
  for (const item of [...entries.values(), ...runs]) {
    const turn = item.studioTurnId && owners.get(item.studioTurnId);
    if (turn) links.set(item.id, turn);
  }
  function root(id: string) {
    const seen = new Set<string>();
    let current = id;
    while (links.has(current)) {
      if (seen.has(current)) return id;
      seen.add(current);
      current = links.get(current)!.owner;
    }
    return current;
  }

  const threads = new Map<string, Thread>();
  for (const member of entries.values()) {
    const id = root(member.id);
    const thread: Thread = threads.get(id) ?? { entry: { ...entries.get(id)! }, members: [], turns: [] };
    thread.members.push(member);
    thread.turns.push(...records.get(member.id) ?? []);
    threads.set(id, thread);
  }
  const active = new Map(runs.map(run => [run.id, { ...run, conversationId: root(run.id) }]));
  for (const { entry, turns } of threads.values()) {
    for (const turn of turns) {
      if (turn.status !== "running" || turn.workflowStatus === "paused" || turn.queued || turn.target === "note") continue;
      if (runs.some(r => r.studioTurnId === turn.id)) continue;
      const agent = turn.workflowAgent ?? (turn.routedTo && turn.routedTo !== "direct" ? turn.routedTo : turn.target);
      const id = "turn-" + turn.id;
      active.set(id, { id, conversationId: entry.id, agent, from: turn.workflowRunId ? turn.workflowEvents?.at(-2)?.agent ?? agent : "gemini", to: agent,
        domain: entry.domain, model: turn.workflowEvents?.at(-1)?.model ?? (agent === entry.channel ? entry.model : ""), cwd: entry.cwd,
        startedAt: turn.ts, source: "tri-body-active", summary: entry.summary });
    }
  }
  for (const thread of threads.values()) {
    const { entry, members, turns } = thread;
    turns.sort((a, b) => time(a.ts) - time(b.ts));
    const latest = turns.at(-1);
    const running = [...active.values()].filter(run => run.conversationId === entry.id);
    const codex = members.filter(m => m.detailSource?.type === "codex-job")
      .sort((a, b) => time(b.timestamp) - time(a.timestamp));
    const liveJobs = codex.filter(job => job.status === "running");
    const lastTarget = turns.slice().reverse().find(t => t.linkedJobId && codex.some(m => m.id === t.linkedJobId))?.linkedJobId;
    thread.codexId = liveJobs[0]?.id ?? lastTarget ?? codex[0]?.id;
    entry.runningCodexIds = liveJobs.map(job => job.id);
    const participants = new Set(members.filter(m => m.kind !== "chat" || !turns[0]?.workflowRunId).map(m => m.channel));
    for (const run of running) participants.add(run.agent);
    for (const turn of turns) {
      if (turn.workflowRunId) {
        for (const event of turn.workflowEvents ?? []) participants.add(event.agent);
        if (turn.workflowAgent) participants.add(turn.workflowAgent);
      } else if (turn.target !== "note") participants.add(turn.target);
      if (turn.replyMarkdown) participants.add("claude");
      if (turn.routedTo && turn.routedTo !== "direct") participants.add(turn.routedTo);
    }
    entry.participants = [...participants];
    if (!latest) continue;
    if (entry.kind === "chat" && turns[0]?.workflowRunId) {
      entry.from = turns[0].workflowEvents?.[0]?.agent ?? turns[0].workflowAgent ?? entry.from;
    }
    if (latest.workflowAgent) { entry.channel = entry.to = latest.workflowAgent; entry.model = latest.workflowEvents?.at(-1)?.model || entry.model; }

    // A background worker may finish after a later question was answered.
    // Keep failures visible until the next turn after the failure.
    const results = latest.workflowRunId ? [] : members.filter(m => (m.channel === "codex" && m.durationMs !== null &&
      time(m.timestamp) + m.durationMs >= time(latest.ts)) || links.get(m.id)?.record.id === latest.id ||
      m.id === latest.linkedJobId || (m.id === entry.id && m.channel === "codex" &&
        !latest.linkedJobId && (latest.target === "codex" || latest.routedTo === "codex")));
    const failed = results.find(m => attention(m.status));
    const busy = running.length || turns.some(t => t.status === "running") || members.some(m => m.status === "running");
    entry.status = busy ? "running" : latest.status && attention(latest.status) ? latest.status :
      failed?.status ?? (results.some(m => m.status === "cancelled") ? "cancelled" : latest.status ?? "completed");
    entry.needsHuman = attention(entry.status);
    if (turns.every(turn => !turn.ownerPid)) {
      const original = entries.get(entry.id)!;
      entry.legacyReadStamp = [original.timestamp, original.status, original.durationMs ?? ""].join("/");
    }
    entry.timestamp = latest.ts;
    entry.durationMs = busy ? null : Math.max(0, time(latest.resultTs || latest.ts) - time(latest.ts),
      ...results.map(m => time(m.timestamp) + (m.durationMs ?? 0) - time(latest.ts)));
  }
  return { threads, active, root, links };
}
