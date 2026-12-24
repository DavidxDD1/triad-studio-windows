import { chatId, chooseProjectFolder, projectFolder, readChat } from "./chats.js";
import { canDictate, transcribe } from "./dictation.js";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { CLAUDE_DEFAULTS } from "../runtime/scripts/claude-models.mjs";
import { resolveAgyBin, resolveClidexBin, resolveCodexBin } from "../runtime/scripts/cli.mjs";

import {
  CODEX_JOBS_DIR,
  TRI_BODY_DIR,
  INTERVENTIONS_DIR,
  addCustomProject,
  cancelCodexTask,
  collectModelsCatalog,
  collectSnapshot,
  conversationTarget,
  readConfig,
  readCustomProjects,
  recoverInterruptedChats,
  readConversation,
  readInterventions,
  readEntryDetail,
  readPolicyDocument,
  removeCustomProject,
  resolveAttachmentFile,
  saveAttachment,
  saveConfig,
  saveIntervention,
  safeId,
  onQuotaUpdated
} from "./collectors.js";
import type { AttachmentRef, InterventionRecord } from "./streamParser.js";
import type { ActiveRun, LedgerEntry, StudioConfig } from "./types.js";
import { readProjectWorkflow, writeProjectWorkflow, validateWorkflow, DEFAULT_WORKFLOW } from "./workflow.js";
import { hasPendingWorkflows, controlWorkflowRun, getWorkflowRun, enqueueTurn, handleInstruction } from "./workflowRunner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "..", "dist");

const PORT = Number(process.env.PORT || readConfig().studioPort || 4325);
const HOST = "127.0.0.1";

const CLI_LOGIN_COMMANDS = {
  agy: "agy login",
  clidex: "clidex init",
  codex: "codex login"
} as const;

type CliProvider = keyof typeof CLI_LOGIN_COMMANDS;

function resolveExecutable(bin: string): string | null {
  if (path.isAbsolute(bin) && fs.existsSync(bin)) return bin;
  try {
    const command = process.platform === "win32" ? "where.exe" : "which";
    const result = spawnSync(command, [bin], { encoding: "utf8", windowsHide: true });
    const first = result.stdout?.split(/\r?\n/).map(line => line.trim()).find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

function collectCliStatus() {
  const rows = [
    { provider: "agy" as const, label: "Gemini · agy", bin: resolveAgyBin(), hint: "使用 agy login 完成本机登录" },
    { provider: "clidex" as const, label: "Claude · Clidex", bin: resolveClidexBin(), hint: "使用 clidex init 完成本机配置" },
    { provider: "codex" as const, label: "Codex · 官方 CLI", bin: resolveCodexBin(), hint: "使用 codex login 完成本机登录" }
  ];
  return {
    generatedAt: new Date().toISOString(),
    items: rows.map(row => {
      const executable = resolveExecutable(row.bin);
      return {
        provider: row.provider,
        label: row.label,
        path: executable,
        available: Boolean(executable),
        loginCommand: CLI_LOGIN_COMMANDS[row.provider],
        hint: row.hint
      };
    })
  };
}

function openCliLogin(provider: unknown): { ok: true; command: string } | { ok: false; error: string } {
  if (typeof provider !== "string" || !(provider in CLI_LOGIN_COMMANDS)) return { ok: false, error: "无效的 CLI" };
  const command = CLI_LOGIN_COMMANDS[provider as CliProvider];
  if (process.platform !== "win32") return { ok: false, error: "登录引导目前只支持 Windows PowerShell" };
  try {
    const child = spawn("powershell.exe", ["-NoExit", "-ExecutionPolicy", "Bypass", "-Command", command], {
      detached: true,
      stdio: "ignore",
      windowsHide: false
    });
    child.unref();
    return { ok: true, command };
  } catch {
    return { ok: false, error: "无法打开 PowerShell" };
  }
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".webm": "audio/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".avif": "image/avif",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".ico": "image/x-icon"
};

let simActiveRuns: ActiveRun[] = [];
let simLedger: LedgerEntry[] = [];
let simTimers: NodeJS.Timeout[] = [];

function clearSimulation() {
  for (const t of simTimers) clearTimeout(t);
  simTimers = [];
  simActiveRuns = [];
  simLedger = [];
}

function localHost(host = "") {
  return host === "127.0.0.1:" + PORT || host === "localhost:" + PORT;
}

function isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!localHost(host)) return false;
  if (!origin) return true;
  return origin === "http://" + host || (process.env.TRIAD_DEV === "1" && origin === "http://127.0.0.1:5175");
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

async function readBody(req: http.IncomingMessage, maxBytes = 256 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    req.setEncoding("utf8");
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk.toString("utf8");
      if (raw.length > maxBytes) {
        req.destroy();
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(reqPath: string, res: http.ServerResponse) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Studio frontend not built yet. Run `npm run build`.");
    return;
  }

  const normalized = path.normalize(reqPath === "/" ? "/index.html" : reqPath).replace(/^(\.\.(\/|\\|$))+/, "");
  let target = path.join(DIST_DIR, normalized);
  if (!target.startsWith(DIST_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    target = path.join(DIST_DIR, "index.html");
  }

  const ext = path.extname(target);
  const headers: Record<string, string> = { "Content-Type": MIME[ext] || "application/octet-stream" };
  if (ext === ".html") headers["Cache-Control"] = "no-store";
  res.writeHead(200, headers);
  fs.createReadStream(target).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const host = req.headers.host || "";
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!localHost(host)) {
    sendJson(res, 403, { error: "Forbidden host" });
    return;
  }
  if (!isAllowedOrigin(req.headers.origin, host)) {
    sendJson(res, 403, { error: "Forbidden origin" });
    return;
  }

  const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  try {
    if (pathname === "/api/health" && req.method === "GET") {
      sendJson(res, 200, { ok: true, service: "triad-studio", version: 2, port: PORT, pid: process.pid,
        launcher: process.env.TRIAD_LAUNCHER || null, busy: hasPendingWorkflows() });
      return;
    }
    if (pathname === "/api/cli-status" && req.method === "GET") {
      sendJson(res, 200, collectCliStatus());
      return;
    }
    if (pathname === "/api/cli-login" && req.method === "POST") {
      const body = await readBody(req) as { provider?: unknown };
      const result = openCliLogin(body.provider);
      sendJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (pathname === "/api/snapshot" && req.method === "GET") {
      const forceQuota = url.searchParams.get("forceQuota") === "1";
      const snap = await collectSnapshot({ forceQuota, simActiveRuns, simLedger });
      sendJson(res, 200, snap);
      return;
    }

    if (pathname === "/api/quota/refresh" && req.method === "POST") {
      const snap = await collectSnapshot({ forceQuota: true, simActiveRuns, simLedger });
      broadcastSnapshot(snap);
      sendJson(res, 200, snap);
      return;
    }

    if (pathname === "/api/config" && req.method === "GET") {
      sendJson(res, 200, readConfig());
      return;
    }

    if (pathname === "/api/models" && req.method === "GET") {
      const catalog = await collectModelsCatalog(false);
      sendJson(res, 200, catalog);
      return;
    }

    if (pathname === "/api/models/refresh" && req.method === "POST") {
      const catalog = await collectModelsCatalog(true);
      sendJson(res, 200, catalog);
      return;
    }

    if (pathname === "/api/config" && req.method === "PUT") {
      const body = (await readBody(req)) as Partial<StudioConfig>;
      const next = saveConfig(body);
      const snap = await collectSnapshot({ forceQuota: false, simActiveRuns, simLedger });
      broadcastSnapshot(snap);
      sendJson(res, 200, next);
      return;
    }

    if (pathname.startsWith("/api/stream/") && req.method === "GET") {
      const parts = pathname.split("/").filter(Boolean);
      const type = decodeURIComponent(parts[2] || "");
      const id = decodeURIComponent(parts[3] || "");
      if (!safeId(id)) {
        sendJson(res, 400, { ok: false, error: "无效记录标识" });
        return;
      }
      if (["codex-job", "consult", "event"].includes(type)) {
        const parsed = readConversation(type, id);
        sendJson(res, parsed.ok ? 200 : 404, parsed);
        return;
      }
      sendJson(res, 404, { ok: false, error: "不支持的会话类型" });
      return;
    }

    if (pathname === "/api/dictation" && req.method === "GET") {
      sendJson(res, 200, { local: canDictate });
      return;
    }

    if (pathname === "/api/dictation" && req.method === "POST") {
      if (!canDictate || !req.headers["content-type"]?.startsWith("audio/")) {
        sendJson(res, 415, { ok: false });
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 20 * 1024 * 1024) {
          sendJson(res, 413, { ok: false });
          return;
        }
        chunks.push(chunk);
      }
      const controller = new AbortController();
      res.once("close", () => controller.abort());
      try {
        const text = await transcribe(Buffer.concat(chunks), url.searchParams.get("lang") || "", controller.signal);
        sendJson(res, 200, { ok: true, text });
      } catch {
        if (!res.destroyed) sendJson(res, 422, { ok: false });
      }
      return;
    }

    if (pathname === "/api/attachments" && req.method === "POST") {
      const body = (await readBody(req, 30 * 1024 * 1024)) as {
        name?: string;
        mimeType?: string;
        dataBase64?: string;
        durationSeconds?: number;
      };
      if (!body || typeof body.dataBase64 !== "string") {
        sendJson(res, 400, { ok: false, error: "缺少附件内容" });
        return;
      }
      const saved = saveAttachment({
        name: body.name || "attachment",
        mimeType: body.mimeType,
        dataBase64: body.dataBase64,
        durationSeconds: body.durationSeconds
      });
      sendJson(res, saved.ok ? 200 : 400, saved);
      return;
    }

    if (pathname.startsWith("/api/attachments/") && req.method === "GET") {
      const storedName = decodeURIComponent(pathname.slice("/api/attachments/".length));
      const fullPath = resolveAttachmentFile(storedName);
      if (!fullPath) {
        sendJson(res, 404, { ok: false, error: "附件不存在" });
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600"
      });
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    if (pathname === "/api/projects/choose" && req.method === "POST") {
      if (!req.headers["content-type"]?.startsWith("application/json")) {
        sendJson(res, 415, { ok: false });
        return;
      }
      try {
        sendJson(res, 200, { ok: true, cwd: await chooseProjectFolder() });
      } catch {
        sendJson(res, 500, { ok: false, error: "无法打开文件夹选择器" });
      }
      return;
    }

    if (pathname === "/api/projects/workflow" && req.method === "GET") {
      const cwdParam = url.searchParams.get("cwd") || "";
      if (!cwdParam.trim()) { sendJson(res, 400, { ok: false, error: "缺少项目目录" }); return; }
      const cwd = projectFolder(cwdParam, "");
      if (!fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) { sendJson(res, 404, { ok: false, error: "项目目录不存在" }); return; }
      const workflow = readProjectWorkflow(cwd);
      sendJson(res, 200, { ok: true, configured: Boolean(workflow), workflow: workflow ?? DEFAULT_WORKFLOW });
      return;
    }

    if (pathname === "/api/projects/workflow" && req.method === "PUT") {
      const body = await readBody(req) as { cwd?: string; workflow?: unknown };
      if (!body?.cwd?.trim() || body.workflow === undefined) { sendJson(res, 400, { ok: false, error: "缺少项目目录或流程配置" }); return; }
      const cwd = projectFolder(body.cwd, "");
      readProjectWorkflow(cwd);
      const result = writeProjectWorkflow(cwd, body.workflow);
      sendJson(res, result.ok ? 200 : 400, result);
      return;
    }

    const runMatch = pathname.match(/^\/api\/runs\/([^/]+)(?:\/control)?$/);
    if (runMatch && req.method === "GET" && !pathname.endsWith("/control")) {
      const runId = decodeURIComponent(runMatch[1]);
      const run = getWorkflowRun(runId);
      sendJson(res, run ? 200 : 404, run ?? { ok: false, error: "流程运行不存在" });
      return;
    }
    if (runMatch && pathname.endsWith("/control") && req.method === "POST") {
      const body = await readBody(req) as { action?: string };
      if (!["pause", "resume", "stop"].includes(body?.action || "")) { sendJson(res, 400, { ok: false, error: "无效的流程控制命令" }); return; }
      const result = controlWorkflowRun(decodeURIComponent(runMatch[1]), body.action as "pause" | "resume" | "stop");
      sendJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === "/api/intervene" && req.method === "POST") {
      const body = await readBody(req) as Record<string, unknown> | null;
      const rawTarget = body?.target === undefined ? "gemini" : body.target;
      const validAttachments = (body?.attachments ?? []) as AttachmentRef[];
      if (!Array.isArray(validAttachments) || validAttachments.length > 10 || validAttachments.some(file => {
        if (!file || typeof file.name !== "string" || typeof file.path !== "string" ||
          typeof file.mimeType !== "string" || !["file", "image", "audio"].includes(file.kind)) return true;
        const stored = path.basename(file.path);
        return path.parse(stored).name !== file.id || file.url !== "/api/attachments/" + encodeURIComponent(stored)
          || resolveAttachmentFile(stored) !== file.path || fs.statSync(file.path).size !== file.size;
      })) {
        sendJson(res, 400, { ok: false, error: "请提供有效附件" });
        return;
      }
      const rawText = typeof body?.text === "string" ? body.text.trim() : "";
      if (!body || !safeId(body.taskId) || typeof body.taskType !== "string" || !["codex-job", "consult", "event"].includes(body.taskType) ||
        typeof rawTarget !== "string" || !["gemini", "note", "codex", "claude"].includes(rawTarget) ||
        (!rawText && validAttachments.length === 0) ||
        rawText.length > 64000 || (body.cwd !== undefined && typeof body.cwd !== "string") ||
        (body.taskSummary !== undefined && typeof body.taskSummary !== "string") ||
        (body.interventionId !== undefined && !safeId(body.interventionId))) {
        sendJson(res, 400, { ok: false, error: "请提供有效任务和消息" });
        return;
      }
      const starting = body.newChat === true;
      const thread = starting ? undefined : conversationTarget(body.taskId as string);
      const taskId = thread?.entry.id ?? body.taskId as string;
      if (thread) {
        body.taskType = thread.entry.detailSource?.type ?? body.taskType;
        body.cwd = thread.entry.cwd;
      }
      if (body.workerId !== undefined && !thread?.members.some(m => m.id === body.workerId && m.detailSource?.type === "codex-job")) {
        sendJson(res, 400, { ok: false, error: "无效任务标识" });
        return;
      }
      const target = rawTarget as InterventionRecord["target"];
      const text = rawText || `已附带 ${validAttachments.length} 个附件`;
      const mention = text.match(/^[@＠](codex|claude|gemini)(?![a-z0-9_-])/i)?.[1].toLowerCase();
      const direct = (mention ?? (target === "gemini" || target === "note" ? undefined : target)) as "gemini" | "codex" | "claude" | undefined;
      const existingChat = readChat(taskId);
      if (starting) {
        if (!chatId.test(taskId) || target === "note" || body.taskType !== "event" || body.interventionId ||
            (body.projectName !== undefined && typeof body.projectName !== "string")) {
          sendJson(res, 400, { ok: false, error: "请提供有效任务和消息" });
          return;
        }
        if (existingChat) {
          sendJson(res, 409, { ok: false, error: "这条消息不能重复提交" });
          return;
        }
        try {
          body.cwd = String(body.cwd ?? "").trim() ? projectFolder(String(body.cwd), "") : "";
        } catch (error) {
          sendJson(res, 400, { ok: false, error: error instanceof Error && !("code" in error) ? error.message : "添加项目失败" });
          return;
        }
      } else if (existingChat) {
        if (body.taskType !== "event") {
          sendJson(res, 409, { ok: false, error: "请等待当前回复完成" });
          return;
        }
        if (!fs.statSync(existingChat.cwd, { throwIfNoEntry: false })?.isDirectory()) {
          sendJson(res, 400, { ok: false, error: "目录不存在：" + existingChat.cwd });
          return;
        }
        body.cwd = existingChat.cwd;
      }
      const conversation = starting
        ? { ok: true, title: text.slice(0, 120), blocks: [], status: "queued" }
        : readConversation(String(body.taskType), taskId, true);
      if (!conversation.ok) {
        sendJson(res, 404, { ok: false, error: "任务不存在" });
        return;
      }
      const previous = body.interventionId ? readInterventions(taskId).find((item) => item.id === body.interventionId) : undefined;
      if (body.interventionId && (!previous || previous.text !== text || previous.target !== target ||
          !["blocked", "failed"].includes(previous.status || ""))) {
        sendJson(res, 409, { ok: false, error: "这条消息不能重复提交" });
        return;
      }
      const record: InterventionRecord = {
        id: previous?.id || randomUUID(), ts: previous?.ts || new Date().toISOString(), target, text,
        ...(validAttachments.length ? { attachments: validAttachments } : {}),
        status: target === "note" ? "completed" : "running", resultTs: new Date().toISOString()
      };
      if (target === "note") {
        saveIntervention(taskId, record);
        void pushLatest(false);
        sendJson(res, 200, { ok: true, interventionId: record.id });
        return;
      }
      if (!starting && !validAttachments.length && !body.interventionId && !body.workerId && !/^[@＠]/u.test(text)) {
        const control = handleInstruction(taskId, text);
        if (control) { sendJson(res, control.ok ? 200 : 409, control); return; }
      }
      let cwd = String(body.cwd ?? "");
      if ((!starting || cwd) && (!path.isAbsolute(cwd) || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory())) {
        sendJson(res, 400, { ok: false, error: "项目目录不存在" }); return;
      }
      const existing = cwd ? readProjectWorkflow(cwd) : null;
      if (!existing && body.workflow === undefined) {
        sendJson(res, 409, { ok: false, error: "请先配置项目流程", needsWorkflow: true }); return;
      }
      const validated = validateWorkflow(existing ?? body.workflow);
      if (!validated.ok) { sendJson(res, 400, validated); return; }
      const workflow = validated.workflow;
      if (direct && !workflow.steps.some(st => st.agent === direct && st.enabled)) {
        sendJson(res, 400, { ok: false, error: "请先在项目流程中启用 " + direct }); return;
      }
      if (!cwd) cwd = projectFolder("", String(body.projectName ?? ""));
      if (!existing) {
        const saved = writeProjectWorkflow(cwd, workflow);
        if (!saved.ok) { sendJson(res, 400, saved); return; }
      }
      if (starting && !readCustomProjects().some(project => project.cwd === cwd)) {
        const added = addCustomProject(cwd);
        if (!added.ok) { sendJson(res, 400, added); return; }
      }
      const result = enqueueTurn({
        taskId, taskType: String(body.taskType), cwd, record, workflow, direct,
        initial: starting ? { cwd, model: readConfig().gemini.model } : undefined,
        workerId: body.workerId as string | undefined,
        changed: scheduleBroadcast
      });
      if (body.respondAsync === true) {
        sendJson(res, 202, { ok: true, interventionId: record.id, runId: record.workflowRunId });
      } else {
        const answer = await result;
        sendJson(res, answer.ok ? 200 : 500, { ...answer, interventionId: record.id });
      }
      return;
    }

    if (/^\/api\/jobs\/[^/]+\/cancel$/.test(pathname) && req.method === "POST") {
      const id = decodeURIComponent(pathname.split("/")[3]);
      if (!safeId(id)) {
        sendJson(res, 400, { ok: false, error: "无效任务标识" });
        return;
      }
      const result = await cancelCodexTask(id);
      void pushLatest(false);
      sendJson(res, result.ok ? 200 : 500, result);
      return;
    }

    if (pathname.startsWith("/api/detail/") && req.method === "GET") {
      const parts = pathname.split("/").filter(Boolean);
      const type = decodeURIComponent(parts[2] || "");
      const id = decodeURIComponent(parts[3] || "");
      const detail = readEntryDetail(type, id);
      sendJson(res, detail.ok ? 200 : 404, detail);
      return;
    }

    if (pathname === "/api/projects" && req.method === "POST") {
      const body = (await readBody(req)) as { cwd?: string; name?: string };
      if (!body.cwd?.trim()) {
        sendJson(res, 400, { ok: false, error: "请输入项目目录路径" });
        return;
      }
      const result = addCustomProject(body.cwd, body.name);
      if (!result.ok) {
        sendJson(res, 400, result);
        return;
      }
      const snap = await collectSnapshot({ forceQuota: false, simActiveRuns, simLedger });
      broadcastSnapshot(snap);
      sendJson(res, 200, { ok: true, project: result.project, snapshot: snap });
      return;
    }

    if (pathname.startsWith("/api/projects/") && req.method === "DELETE") {
      const projectId = decodeURIComponent(pathname.slice("/api/projects/".length));
      removeCustomProject(projectId);
      const snap = await collectSnapshot({ forceQuota: false, simActiveRuns, simLedger });
      broadcastSnapshot(snap);
      sendJson(res, 200, { ok: true, snapshot: snap });
      return;
    }

    if (pathname === "/api/policy" && req.method === "GET") {
      sendJson(res, 200, readPolicyDocument());
      return;
    }

    if (pathname === "/api/demo/pulse" && req.method === "POST") {
      const mode = url.searchParams.get("mode") || "flow";
      triggerDemoSimulation(mode);
      const snap = await collectSnapshot({ forceQuota: false, simActiveRuns, simLedger });
      broadcastSnapshot(snap);
      sendJson(res, 200, { ok: true, mode, message: "演练流转已启动（纯本地演示，不消耗额度）" });
      return;
    }

    if (pathname.startsWith("/api/")) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }

    serveStatic(pathname, res);
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

const wss = new WebSocketServer({
  server,
  path: "/ws",
  verifyClient: (info: { origin: string; req: http.IncomingMessage }) => isAllowedOrigin(info.origin, info.req.headers.host)
});

function broadcastSnapshot(snap: unknown) {
  const payload = JSON.stringify({ type: "snapshot", data: snap });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

async function pushLatest(forceQuota = false) {
  const snap = await collectSnapshot({ forceQuota, simActiveRuns, simLedger });
  broadcastSnapshot(snap);
}

function triggerDemoSimulation(mode = "flow") {
  clearSimulation();
  const now = new Date().toISOString();
  const simConsultId = "demo-consult-aesthetic";
  const simCodexId = "demo-codex-motion";

  if (mode === "blocked") {
    simLedger = [
      {
        id: "demo-consult-blocked",
        timestamp: now,
        from: "gemini",
        to: "claude",
        channel: "claude",
        domain: "aesthetic",
        kind: "consult",
        model: CLAUDE_DEFAULTS.defaultModel,
        status: "blocked",
        needsHuman: true,
        projectId: "",
        projectName: "triad-studio",
        summary: "[演练] 触发退出码 42 守门拦截演示",
        cwd: "~/Documents/triad-studio",
        durationMs: 0,
        quotaRemaining: 12,
        guardNote: "本地演练 · Claude 剩余 12% < 15% 拦截阈值（exit 42）",
        detailSource: null,
        simulated: true
      }
    ];
    simTimers.push(
      setTimeout(() => {
        clearSimulation();
        void pushLatest(false);
      }, 10000)
    );
    return;
  }

  // Step 1 (0s - 3.5s): Gemini -> Claude aesthetic direction
  simActiveRuns = [
    {
      id: simConsultId,
      agent: "claude",
      from: "gemini",
      to: "claude",
      domain: "aesthetic",
      model: CLAUDE_DEFAULTS.defaultModel,
      summary: "[演练] 动效开场分镜与排版节奏定调",
      cwd: "~/Documents/triad-studio",
      startedAt: now,
      source: "simulation"
    }
  ];
  simLedger = [
    {
      id: simConsultId,
      timestamp: now,
      from: "gemini",
      to: "claude",
      channel: "claude",
      domain: "aesthetic",
      kind: "consult",
      model: CLAUDE_DEFAULTS.defaultModel,
      status: "running",
      needsHuman: false,
      projectId: "",
      projectName: "triad-studio",
      summary: "[演练] 动效开场分镜与排版节奏定调",
      cwd: "~/Documents/triad-studio",
      durationMs: null,
      quotaRemaining: 100,
      guardNote: "本地演练 · 未实际消耗额度",
      detailSource: null,
      simulated: true
    }
  ];

  // Step 2 (3.5s - 7.5s): Claude returns, Gemini dispatches to Codex
  simTimers.push(
    setTimeout(() => {
      const t2 = new Date().toISOString();
      simActiveRuns = [
        {
          id: simCodexId,
          agent: "codex",
          from: "gemini",
          to: "codex",
          domain: "motion",
          model: "codex-pro",
          summary: "[演练] 按定调规范批量生成 Remotion 动效组件与单测",
          cwd: "~/Documents/triad-studio",
          startedAt: t2,
          source: "simulation"
        }
      ];
      simLedger = [
        {
          id: simCodexId,
          timestamp: t2,
          from: "gemini",
          to: "codex",
          channel: "codex",
          domain: "motion",
          kind: "task",
          model: "codex-pro",
          status: "running",
          needsHuman: false,
          projectId: "",
          projectName: "triad-studio",
          summary: "[演练] 按定调规范批量生成 Remotion 动效组件与单测",
          cwd: "~/Documents/triad-studio",
          durationMs: null,
          quotaRemaining: null,
          guardNote: "本地演练 · 未实际消耗额度",
          detailSource: null,
          simulated: true
        },
        {
          ...simLedger[0],
          status: "completed",
          durationMs: 3500
        }
      ];
      void pushLatest(false);
    }, 3500)
  );

  // Step 3 (8s): Both done, clear active
  simTimers.push(
    setTimeout(() => {
      simActiveRuns = [];
      simLedger = simLedger.map((item) =>
        item.status === "running" ? { ...item, status: "completed", durationMs: 4200 } : item
      );
      void pushLatest(false);
    }, 8000)
  );

  // Step 4 (16s): Clean demo rows from memory
  simTimers.push(
    setTimeout(() => {
      clearSimulation();
      void pushLatest(false);
    }, 16000)
  );
}

wss.on("connection", async (ws) => {
  const snap = await collectSnapshot({ forceQuota: false, simActiveRuns, simLedger });
  ws.send(JSON.stringify({ type: "snapshot", data: snap }));
});

// Watch local telemetry & Codex jobs directory for live updates
let debounceTimer: NodeJS.Timeout | null = null;
function scheduleBroadcast() {
  if (debounceTimer) return;
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void pushLatest(false);
  }, 250);
}

for (const dir of [TRI_BODY_DIR, CODEX_JOBS_DIR, INTERVENTIONS_DIR]) {
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.watch(dir, { recursive: dir === CODEX_JOBS_DIR }, () => scheduleBroadcast()).on("error", () => {
      // Periodic reconciliation remains available if the OS exhausts watchers.
    });
  } catch {
    // Non-fatal if watch unavailable
  }
}

// Periodic reconciliation every 15 seconds
setInterval(() => {
  if (wss.clients.size > 0) {
    void pushLatest(false);
  }
}, 15000);

onQuotaUpdated(() => {
  void pushLatest(false);
});

server.listen(PORT, HOST, () => {
  recoverInterruptedChats();
  console.log(`Studio server listening on http://${HOST}:${PORT}`);

  void collectSnapshot({ forceQuota: false, simActiveRuns, simLedger });
});
