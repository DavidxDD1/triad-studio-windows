import { fileURLToPath } from "node:url";
import { groupThreads } from "./threads.js";
import { listChats, readChat, updateChat } from "./chats.js";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import type { ActiveRun, LedgerEntry, ModelOption, ModelsCatalog, ProjectSummary, QuotaSnapshot, StudioConfig, StudioSnapshot } from "./types.js";
import { resolveAgyBin } from "../runtime/scripts/cli.mjs";
import { CLAUDE_DEFAULTS, CLAUDE_MODELS } from "../runtime/scripts/claude-models.mjs";
import { buildDemoConversation, mergeInterventions, parseClaudeConsultConversation, parseCodexJobConversation, type AttachmentRef, type InterventionRecord, type ParsedConversation } from "./streamParser.js";

const execFileAsync = promisify(execFile);

const HOME = process.env.HOME || process.env.USERPROFILE || os.homedir();
export const TRI_BODY_DIR = process.env.TRIAD_DATA_DIR || path.join(HOME, ".triad-studio");
export const CONFIG_PATH = path.join(TRI_BODY_DIR, "config.json");
export const EVENTS_PATH = path.join(TRI_BODY_DIR, "events.jsonl");
export const ACTIVE_PATH = path.join(TRI_BODY_DIR, "active.json");
export const PROJECTS_PATH = path.join(TRI_BODY_DIR, "projects.json");
export const TITLES_PATH = path.join(TRI_BODY_DIR, "titles.json");
export const CONSULTS_DIR = path.join(TRI_BODY_DIR, "consults");
export const INTERVENTIONS_DIR = path.join(TRI_BODY_DIR, "interventions");
export const ATTACHMENTS_DIR = path.join(TRI_BODY_DIR, "attachments");
export const CODEX_JOBS_DIR = path.join(TRI_BODY_DIR, "jobs");
const PLUGIN_ROOT = process.env.TRIAD_RUNTIME_DIR || fileURLToPath(new URL("../runtime/", import.meta.url));
const QUOTA_SCRIPT = path.join(PLUGIN_ROOT, "scripts", "quota-check.mjs");
const CODEX_SHIM_SCRIPT = path.join(PLUGIN_ROOT, "scripts", "codex-exec-shim.mjs");
const POLICY_PATH = path.join(PLUGIN_ROOT, "rules", "AGENTS.md");

const DEFAULT_CONFIG: StudioConfig = {
  permissions: {
    fullAccess: true,
    geminiTurbo: true,
    codexAutoApprove: true,
    claudeAutoApprove: true
  },
  gemini: {
    model: "gemini-pro-orchestrator-neon",
    effort: "high"
  },
  claude: { ...CLAUDE_DEFAULTS },
  codex: {
    model: "gpt-6.3-astra",
    effort: "xhigh",
  },
  quotaCacheTtlSeconds: 90,
  studioPort: 4325,
  observatoryUrl: "http://127.0.0.1:4320"
};

export function readConfig(): StudioConfig {
  fs.mkdirSync(TRI_BODY_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2) + "\n", "utf8");
    return structuredClone(DEFAULT_CONFIG);
  }
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    return {
      ...DEFAULT_CONFIG,
      studioPort: raw.studioPort ?? DEFAULT_CONFIG.studioPort,
      observatoryUrl: raw.observatoryUrl ?? DEFAULT_CONFIG.observatoryUrl,
      quotaCacheTtlSeconds: raw.quotaCacheTtlSeconds ?? DEFAULT_CONFIG.quotaCacheTtlSeconds,
      permissions: {
        ...DEFAULT_CONFIG.permissions,
        ...(raw.permissions ?? {})
      },
      gemini: {
        ...DEFAULT_CONFIG.gemini,
        ...(raw.gemini ?? {})
      },
      claude: {
        ...DEFAULT_CONFIG.claude,
        ...(raw.claude ?? {})
      },
      codex: { model: raw.codex?.model || DEFAULT_CONFIG.codex.model, effort: raw.codex?.effort || DEFAULT_CONFIG.codex.effort }
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(input: Partial<StudioConfig>): StudioConfig {
  const current = readConfig();
  // Older installations used one override for all three agents.
  const previous = current.permissions;
  const requested = input.permissions;
  const flag = (next: unknown, fallback: boolean) => typeof next === "boolean" ? next : fallback;
  const geminiTurbo = flag(requested?.geminiTurbo, previous.fullAccess || previous.geminiTurbo);
  const claudeAutoApprove = flag(requested?.claudeAutoApprove, previous.claudeAutoApprove ?? previous.fullAccess);
  const codexReadOnly = flag(requested?.codexReadOnly, previous.codexReadOnly === true);
  const codexAutoApprove = !codexReadOnly && flag(requested?.codexAutoApprove, previous.fullAccess || previous.codexAutoApprove);

  const geminiModel = input.gemini?.model?.trim() || current.gemini.model;
  const geminiEffort = input.gemini?.effort?.trim() || current.gemini.effort;
  const claudeModel = input.claude?.model?.trim() || current.claude.model;
  const claudeEffort = input.claude?.effort?.trim() || current.claude.effort;
  const codexModel = input.codex?.model?.trim() || current.codex.model;
  const codexEffort = input.codex?.effort?.trim() || current.codex.effort;
  const next: StudioConfig = {
    ...current,
    permissions: {
      fullAccess: geminiTurbo && claudeAutoApprove && codexAutoApprove,
      geminiTurbo, claudeAutoApprove, codexAutoApprove, codexReadOnly
    },
    gemini: {
      model: geminiModel,
      effort: geminiEffort
    },
    claude: {
      ...current.claude,
      model: claudeModel,
      effort: claudeEffort,
      defaultModel: `${claudeModel}-${claudeEffort}`,
      heavyModel: `${claudeModel}-high`
    },
    codex: { model: codexModel, effort: codexEffort },
    studioPort: current.studioPort,
    observatoryUrl: typeof input.observatoryUrl === "string" && input.observatoryUrl.trim()
      ? input.observatoryUrl.trim()
      : current.observatoryUrl
  };

  fs.mkdirSync(TRI_BODY_DIR, { recursive: true, mode: 0o700 });
  const tmp = `${CONFIG_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, CONFIG_PATH);
  return next;
}

const FALLBACK_GEMINI_MODELS: ModelOption[] = [
  { value: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)", efforts: [] },
  { value: "gemini-4-neon", label: "Gemini 4 Neon", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { value: "gemini-4-carbon", label: "Gemini 4 Carbon", efforts: ["low", "medium", "high"] },
  { value: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", efforts: ["low", "medium", "high", "xhigh", "max"] }
];

const FALLBACK_CODEX_MODELS: ModelOption[] = [
  { value: "gpt-6.3-astra", label: "GPT-6.3-Astra", efforts: ["low", "medium", "high", "xhigh", "max", "ultra"] },
  { value: "gpt-6.2-astra", label: "GPT-6.2-Astra", efforts: ["low", "medium", "high", "xhigh", "max", "ultra"] },
  { value: "gpt-6.2-sol", label: "GPT-6.2-Sol", efforts: ["low", "medium", "high", "xhigh", "max", "ultra"] },
  { value: "gpt-6.1-sol", label: "GPT-6.1-Sol", efforts: ["low", "medium", "high", "xhigh", "max", "ultra"] }
];

const EFFORT_ORDER = ["low", "medium", "high", "xhigh", "max", "ultra"];

function formatSlugLabel(slug: string): string {
  return slug
    .split("-")
    .map((part) => {
      if (part.toLowerCase() === "gpt") return "GPT";
      if (/^\d/.test(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("-")
    .replace(/^GPT-(\d+(?:\.\d+)?)-/, "GPT-$1 ");
}

function readCodexConfigDefaultModel(): string | null {
  const tomlPath = path.join(HOME, ".codex", "config.toml");
  if (!fs.existsSync(tomlPath)) return null;
  try {
    const content = fs.readFileSync(tomlPath, "utf8");
    const header = content.split(/^\s*\[/m)[0] || content;
    const match = header.match(/^\s*model\s*=\s*["']([^"']+)["']/m);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function readCodexModelsFromDisk(): { models: ModelOption[]; latest: string | null } {
  const configured = readCodexConfigDefaultModel();
  const bySlug = new Map<string, ModelOption>();

  if (configured) {
    bySlug.set(configured, {
      value: configured,
      label: formatSlugLabel(configured),
      efforts: ["low", "medium", "high", "xhigh", "max", "ultra"]
    });
  }

  const cachePath = path.join(HOME, ".codex", "models_cache.json");
  if (fs.existsSync(cachePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8")) as {
        models?: Array<{
          slug?: string;
          display_name?: string;
          visibility?: string;
          supported_reasoning_levels?: Array<{ effort?: string } | string>;
        }>;
      };
      for (const item of parsed.models ?? []) {
        const slug = item.slug?.trim();
        if (!slug) continue;
        if (item.visibility === "hide" && slug !== configured) continue;
        const efforts = (item.supported_reasoning_levels ?? [])
          .map((e) => (typeof e === "string" ? e : e?.effort || ""))
          .filter(Boolean);
        const uniqueEfforts = efforts.length ? [...new Set(efforts)] : ["low", "medium", "high", "xhigh", "max"];
        bySlug.set(slug, {
          value: slug,
          label: item.display_name?.trim() || formatSlugLabel(slug),
          efforts: uniqueEfforts
        });
      }
    } catch { /* fallback below */ }
  }

  const currentConfigModel = readConfig().codex.model;
  if (currentConfigModel && !bySlug.has(currentConfigModel)) {
    bySlug.set(currentConfigModel, {
      value: currentConfigModel,
      label: formatSlugLabel(currentConfigModel),
      efforts: ["low", "medium", "high", "xhigh", "max", "ultra"]
    });
  }

  const list = bySlug.size > 0 ? [...bySlug.values()] : FALLBACK_CODEX_MODELS;
  const versionScore = (slug: string) => {
    const m = slug.match(/gpt-(\d+)(?:\.(\d+))?/i);
    if (!m) return 0;
    return Number(m[1]) * 100 + Number(m[2] ?? 0);
  };
  list.sort((a, b) => {
    if (a.value === configured && b.value !== configured) return -1;
    if (b.value === configured && a.value !== configured) return 1;
    const diff = versionScore(b.value) - versionScore(a.value);
    if (diff !== 0) return diff;
    return a.value.localeCompare(b.value);
  });

  return { models: list, latest: configured || list[0]?.value || null };
}

async function readAgyModelsLive(): Promise<{ gemini: ModelOption[] } | null> {
  const agyBin = resolveAgyBin();
  try {
    const { stdout } = await execFileAsync(agyBin, ["models"], { timeout: 15000, windowsHide: true });
    const clean = stdout.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "\n");
    const geminiMap = new Map<string, { label: string; efforts: Set<string> }>();

    for (const rawLine of clean.split("\n")) {
      const line = rawLine.trim();
      const match = line.match(/^([a-z0-9][a-z0-9._-]+)(?:\t+|\s{2,})(.+)$/);
      if (!match) continue;
      const slug = match[1];
      const display = match[2].trim();
      const effortMatch = slug.match(/^(.+)-(low|medium|high|xhigh|max)$/);
      if (!effortMatch) {
        if (slug.startsWith("gemini-pro-orchestrator")) geminiMap.set(slug, { label: display || slug, efforts: new Set<string>() });
        continue;
      }
      const base = effortMatch[1];
      const effort = effortMatch[2];
      const cleanLabel = display.replace(/\s*\((Low|Medium|High|XHigh|Max)\)\s*$/i, "").trim();

      if (!base.startsWith("gemini-")) continue;
      const existing = geminiMap.get(base) ?? { label: cleanLabel || base, efforts: new Set<string>() };
      existing.efforts.add(effort);
      geminiMap.set(base, existing);
    }

    const gemini = Array.from(geminiMap, ([value, info]) => ({
      value, label: info.label,
      efforts: [...info.efforts].sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b))
    }));
    return gemini.length ? { gemini } : null;
  } catch {
    return null;
  }
}

let cachedModelsCatalog: ModelsCatalog | null = null;
let cachedModelsAt = 0;

export async function collectModelsCatalog(force = false): Promise<ModelsCatalog> {
  const now = Date.now();
  if (!force && cachedModelsCatalog && now - cachedModelsAt < 5 * 60 * 1000) {
    // Always pick up fresh Codex config.toml / models_cache.json changes instantaneously.
    const codexFresh = readCodexModelsFromDisk();
    return {
      ...cachedModelsCatalog,
      codex: codexFresh.models,
      latestCodexModel: codexFresh.latest
    };
  }

  let codexCliVersion: string | null = null;
  try {
    const { stdout } = await execFileAsync(process.execPath, [CODEX_SHIM_SCRIPT, "--version"], { timeout: 5000 });
    codexCliVersion = stdout.trim() || null;
  } catch { /* ignore */ }

  const codexFresh = readCodexModelsFromDisk();
  const agyLive = await readAgyModelsLive();

  const catalog: ModelsCatalog = {
    fetchedAt: new Date().toISOString(),
    codexCliVersion,
    latestCodexModel: codexFresh.latest,
    gemini: agyLive?.gemini ?? cachedModelsCatalog?.gemini ?? FALLBACK_GEMINI_MODELS,
    claude: CLAUDE_MODELS,
    codex: codexFresh.models
  };
  cachedModelsCatalog = catalog;
  cachedModelsAt = Date.now();
  return catalog;
}

let inFlightQuota: Promise<QuotaSnapshot> | null = null;
let quotaChanged: (() => void) | undefined;
export function onQuotaUpdated(fn: () => void) { quotaChanged = fn; }
let lastQuota: QuotaSnapshot | null = null;

function fallbackQuota(config: StudioConfig, error: string): QuotaSnapshot {
  return {
    sampledAt: new Date().toISOString(),
    fromCache: false,
    gemini: { ok: false, fiveHourRemaining: null, fiveHourResetsAt: null, weeklyRemaining: null, weeklyResetsAt: null, error },
    claude: { ok: false, balance: null, currency: "USD", error },
    codex: {
      ok: false,
      remainingPercent: null,
      usedPercent: null,
      windowMinutes: null,
      resetsAt: null,
      secondaryRemainingPercent: null,
      secondaryWindowMinutes: null,
      planType: null,
      creditsBalance: null,
      sampledAt: null,
      sourceFile: null,
      error
    },
  };
}

export async function collectQuota(force = false): Promise<QuotaSnapshot> {
  if (inFlightQuota) return inFlightQuota;
  const config = readConfig();
  if (!force && lastQuota && Date.now() - Date.parse(lastQuota.sampledAt) < config.quotaCacheTtlSeconds * 1000) return lastQuota;

  const task = (async () => {
    await Promise.resolve();
    try {
      if (!fs.existsSync(QUOTA_SCRIPT)) return lastQuota = fallbackQuota(config, "quota-check.mjs not found");
      const args = [QUOTA_SCRIPT, "--json"];
      if (force) args.push("--force");
      const { stdout } = await execFileAsync(process.execPath, args, { timeout: 45000, windowsHide: true });
      const parsed = JSON.parse(stdout) as QuotaSnapshot;
      lastQuota = parsed;
      return parsed;
    } catch (err) {
      if (lastQuota) return { ...lastQuota, fromCache: true };
      return lastQuota = fallbackQuota(config, "额度查询超时或失败");
    } finally {
      inFlightQuota = null;
    }
  })();

  inFlightQuota = task;
  return task;
}

function normalizeProjectCwd(rawCwd: string | undefined): string {
  const trimmed = (rawCwd || "").trim();
  if (!trimmed) return path.join(HOME, "Documents", "triad-studio");
  if (trimmed === "~") return HOME;
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) return path.join(HOME, trimmed.slice(2));
  return path.resolve(trimmed);
}

function projectIdFromCwd(cwd: string): string {
  return Buffer.from(cwd, "utf8").toString("base64url");
}

function projectNameFromCwd(cwd: string): string {
  const base = path.basename(cwd);
  return base || cwd;
}

interface StoredProject {
  cwd: string;
  name?: string;
}

export function readCustomProjects(): StoredProject[] {
  if (!fs.existsSync(PROJECTS_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(PROJECTS_PATH, "utf8"));
    return Array.isArray(raw) ? raw.filter((p) => typeof p?.cwd === "string") : [];
  } catch {
    return [];
  }
}

export function addCustomProject(cwdInput: string, nameInput?: string): { ok: boolean; project?: StoredProject; error?: string } {
  const normalized = normalizeProjectCwd(cwdInput);
  if (!fs.existsSync(normalized) || !fs.statSync(normalized).isDirectory()) {
    return { ok: false, error: `目录不存在：${normalized}` };
  }
  const existing = readCustomProjects();
  const name = nameInput?.trim() || projectNameFromCwd(normalized);
  const next = existing.filter((p) => normalizeProjectCwd(p.cwd) !== normalized);
  next.unshift({ cwd: normalized, name });
  fs.mkdirSync(TRI_BODY_DIR, { recursive: true, mode: 0o700 });
  const tmp = `${PROJECTS_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, PROJECTS_PATH);
  return { ok: true, project: { cwd: normalized, name } };
}

export function removeCustomProject(projectId: string): boolean {
  const existing = readCustomProjects();
  const next = existing.filter((p) => projectIdFromCwd(normalizeProjectCwd(p.cwd)) !== projectId);
  if (next.length === existing.length) return false;
  fs.writeFileSync(PROJECTS_PATH, JSON.stringify(next, null, 2) + "\n", "utf8");
  return true;
}

function enrichEntryProject(entry: Omit<LedgerEntry, "needsHuman" | "projectId" | "projectName">): LedgerEntry {
  const normCwd = normalizeProjectCwd(entry.cwd);
  return {
    ...entry,
    cwd: normCwd,
    projectId: projectIdFromCwd(normCwd),
    projectName: projectNameFromCwd(normCwd),
    needsHuman: entry.status === "blocked" || entry.status === "failed"
  };
}
function isPidAlive(pid: unknown): boolean {
  if (typeof pid !== "number" || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

interface RawCodexMeta {
  studioTurnId?: string;
  id: string;
  kind?: string;
  status?: string;
  phase?: string;
  summary?: string;
  cwd?: string;
  pid?: number;
  startedAt?: string;
  createdAt?: string;
  finishedAt?: string;
  exitCode?: number;
  provider?: "official" | "clidex";
}

function readCodexJobs(): { active: ActiveRun[]; entries: LedgerEntry[] } {
  const active: ActiveRun[] = [];
  const entries: LedgerEntry[] = [];
  if (!fs.existsSync(CODEX_JOBS_DIR)) return { active, entries };

  const dirs = fs.readdirSync(CODEX_JOBS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const dir of dirs) {
    const metaPath = path.join(CODEX_JOBS_DIR, dir.name, "meta.json");
    if (!fs.existsSync(metaPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as RawCodexMeta;
      const id = meta.id || dir.name;
      const startedAt = meta.startedAt || meta.createdAt || new Date(fs.statSync(metaPath).mtimeMs).toISOString();
      const finishedAt = meta.finishedAt;
      let status: LedgerEntry["status"] = "completed";

      if (meta.status === "running" || meta.status === "starting") {
        status = isPidAlive(meta.pid) || (meta.status === "starting" && Date.now() - Date.parse(startedAt) < 10000)
          ? "running" : "failed";
      } else if (meta.status === "failed") {
        status = "failed";
      } else if (meta.status === "cancelled") {
        status = "cancelled";
      } else {
        status = "completed";
      }

      const durationMs =
        finishedAt && startedAt
          ? Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime())
          : null;

      const summary = meta.summary?.trim() || `${meta.kind ?? "task"} (${path.basename(meta.cwd || "") || "workspace"})`;

      if (status === "running") {
        active.push({
          id, studioTurnId: meta.studioTurnId,
          agent: "codex",
          from: "gemini",
          to: "codex",
          domain: "coding",
          model: "codex-pro",
          summary,
          cwd: meta.cwd || "",
          startedAt,
          source: "codex-job",
          provider: meta.provider || "official"
        });
      }

      entries.push(
        enrichEntryProject({
          id, studioTurnId: meta.studioTurnId,
          timestamp: startedAt,
          from: "gemini",
          to: "codex",
          channel: "codex",
          domain: meta.kind === "review" || meta.kind === "adversarial-review" ? "review" : "coding",
          kind: meta.kind || "task",
          model: "codex-pro",
          status,
          summary,
          cwd: meta.cwd || "",
          durationMs,
          quotaRemaining: null,
          guardNote: null,
          detailSource: { type: "codex-job", id },
          provider: meta.provider || "official"
        })
      );
    } catch {
      // Skip unreadable job metadata
    }
  }
  return { active, entries };
}

function readTriBodyActive(): ActiveRun[] {
  if (!fs.existsSync(ACTIVE_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(ACTIVE_PATH, "utf8"));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => !item.pid || isPidAlive(item.pid))
      .map((item) => ({
        id: String(item.id), studioTurnId: item.studioTurnId,
        agent: item.agent === "claude" ? "claude" : item.agent === "gemini" ? "gemini" : "codex",
        from: item.from || "gemini",
        to: item.to || item.agent || "codex",
        domain: item.domain || "general",
        model: item.model || "",
        summary: item.summary || "运行中任务",
        cwd: item.cwd || "",
        startedAt: item.startedAt || new Date().toISOString(),
        source: "tri-body-active" as const
      }));
  } catch {
    return [];
  }
}

interface RawTriEvent {
  studioTurnId?: string;
  id: string;
  refId?: string;
  jobId?: string;
  timestamp: string;
  type: string;
  from?: "gemini" | "codex" | "claude";
  to?: "gemini" | "codex" | "claude";
  domain?: string;
  kind?: string;
  model?: string;
  status?: LedgerEntry["status"];
  summary?: string;
  cwd?: string;
  durationMs?: number;
  quotaRemaining?: number | null;
  guardNote?: string;
  detail?: string;
  reportPath?: string;
  provider?: "official" | "clidex" | "agy";
}

function readTriBodyEvents(): LedgerEntry[] {
  if (!fs.existsSync(EVENTS_PATH)) return [];
  const lines = fs.readFileSync(EVENTS_PATH, "utf8").split("\n").filter(Boolean);
  const byKey = new Map<string, LedgerEntry>();

  for (const line of lines) {
    try {
      const ev = JSON.parse(line) as RawTriEvent;
      if (ev.type === "quota_snapshot") continue;
      const key = ev.jobId || ev.refId || ev.id;
      const existing = byKey.get(key);
      const to = ev.to ?? existing?.to ?? "codex";

      const next = enrichEntryProject({
        id: key, studioTurnId: ev.studioTurnId ?? existing?.studioTurnId,
        timestamp: ev.timestamp || existing?.timestamp || new Date().toISOString(),
        from: ev.from || "gemini",
        to,
        channel: to,
        domain: ev.domain || existing?.domain || (to === "claude" ? "aesthetic" : "coding"),
        kind: ev.kind || (to === "claude" ? "consult" : "task"),
        model: ev.model || existing?.model || (to === "gemini" ? "Gemini" : to === "claude" ? "Claude" : "codex-pro"),
        status: ev.status || existing?.status || "completed",
        summary: ev.summary || existing?.summary || key,
        cwd: ev.cwd || existing?.cwd || "",
        durationMs: typeof ev.durationMs === "number" ? ev.durationMs : existing?.durationMs ?? null,
        quotaRemaining: typeof ev.quotaRemaining === "number" ? ev.quotaRemaining : existing?.quotaRemaining ?? null,
        guardNote: ev.guardNote || ev.detail || existing?.guardNote || null,
        detailSource: ev.reportPath
          ? { type: "consult", id: key, path: ev.reportPath }
          : ev.jobId
            ? { type: "codex-job", id: ev.jobId }
            : { type: "event", id: key },
        provider: ev.provider || existing?.provider
      });

      byKey.set(key, next);
    } catch {
      // Ignore malformed line
    }
  }
  return Array.from(byKey.values());
}

export function readSavedTitles(): Record<string, string> {
  if (!fs.existsSync(TITLES_PATH)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(TITLES_PATH, "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function threadIndex(options: { simActiveRuns?: ActiveRun[]; simLedger?: LedgerEntry[] } = {}) {
  const codexData = readCodexJobs();
  const triActive = readTriBodyActive();
  const triEvents = readTriBodyEvents();

  // Merge ledger deduplicated by id (preferring richer codex-job status + tri-body domain/summary)
  const merged = new Map<string, LedgerEntry>();
  for (const job of codexData.entries) {
    merged.set(job.id, job);
  }
  for (const ev of triEvents) {
    const prev = merged.get(ev.id);
    if (prev) {
      merged.set(ev.id, {
        ...prev,
        studioTurnId: prev.studioTurnId ?? ev.studioTurnId,
        domain: ev.domain || prev.domain,
        summary: ev.summary || prev.summary
      });
    } else {
      merged.set(ev.id, ev);
    }
  }
  for (const chat of listChats()) {
    const { id, cwd, timestamp, summary, model, status } = chat;
    merged.set(id, enrichEntryProject({
      id, timestamp, summary, cwd, status, model, kind: "chat", domain: "general",
      from: "gemini", to: "gemini", channel: "gemini", detailSource: { type: "event", id },
      durationMs: status === "running" ? null : Math.max(0, Date.parse(chat.updated) - Date.parse(timestamp)),
      quotaRemaining: null, guardNote: null
    }));
  }
  for (const sim of options.simLedger ?? []) {
    merged.set(sim.id, enrichEntryProject(sim));
  }

  const records = new Map<string, InterventionRecord[]>();
  for (const id of merged.keys()) {
    const turns = readInterventions(id);
    if (turns.length) records.set(id, turns);
  }
  for (const ev of triEvents) {
    if (ev.status === "running" && ev.channel === "claude" && ev.studioTurnId && !triActive.some(a => a.id === ev.id)) {
      const turn = [...records.values()].flat().find(t => t.id === ev.studioTurnId);
      if (turn?.status && turn.status !== "running") ev.status = turn.status;
    }
  }
  const runs = [...codexData.active, ...triActive, ...(options.simActiveRuns ?? [])];
  const grouped = groupThreads(merged, runs, records, (id, reply) => {
    if (!safeId(id)) return false;
    try {
      const report = parseClaudeConsultConversation(path.join(CONSULTS_DIR, id + ".md"), id);
      return report.blocks.some(b => b.type === "final_markdown" && b.markdown === reply.trim());
    } catch { return false; }
  });
  return { ...grouped, merged };
}

export async function collectSnapshot(options: {
  forceQuota?: boolean;
  simActiveRuns?: ActiveRun[];
  simLedger?: LedgerEntry[];
} = {}): Promise<StudioSnapshot> {
  const config = readConfig();
  const quota = options.forceQuota ? await collectQuota(true) : lastQuota ?? fallbackQuota(config, "正在查询额度");
  if (!options.forceQuota && !inFlightQuota) void collectQuota().then(next => {
    if (next.sampledAt !== quota.sampledAt) quotaChanged?.();
  });
  const { threads, active, merged } = threadIndex(options);
  const savedTitles = readSavedTitles();

  const ledger = Array.from(threads.values(), thread => thread.entry)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 120)
    .map(entry => {
      const saved = savedTitles[entry.id];
      if (saved) {
        return { ...entry, summary: saved };
      }
      return entry;
    });

  // Build Project groups from custom projects + all discovered task cwds
  const projectMap = new Map<string, ProjectSummary>();
  for (const custom of readCustomProjects()) {
    const norm = normalizeProjectCwd(custom.cwd);
    const id = projectIdFromCwd(norm);
    projectMap.set(id, {
      id,
      name: custom.name || projectNameFromCwd(norm),
      cwd: norm,
      status: "idle",
      counts: { total: 0, running: 0, needsHuman: 0, completed: 0 },
      lastActivityAt: null,
      custom: true
    });
  }

  for (const entry of ledger) {
    let proj = projectMap.get(entry.projectId);
    if (!proj) {
      proj = {
        id: entry.projectId,
        name: entry.projectName,
        cwd: entry.cwd,
        status: "idle",
        counts: { total: 0, running: 0, needsHuman: 0, completed: 0 },
        lastActivityAt: null
      };
      projectMap.set(entry.projectId, proj);
    }
    entry.projectName = proj.name;
    proj.counts.total += 1;
    if (entry.status === "running") proj.counts.running += 1;
    if (entry.needsHuman) proj.counts.needsHuman += 1;
    if (entry.status === "completed") proj.counts.completed += 1;
    if (!proj.lastActivityAt || new Date(entry.timestamp).getTime() > new Date(proj.lastActivityAt).getTime()) {
      proj.lastActivityAt = entry.timestamp;
    }
  }

  const projects = Array.from(projectMap.values())
    .map((p) => ({
      ...p,
      status:
        p.counts.needsHuman > 0
          ? ("needs_human" as const)
          : p.counts.running > 0
            ? ("running" as const)
            : p.counts.completed > 0
              ? ("completed" as const)
              : ("idle" as const)
    }))
    .sort((a, b) => {
      const rank = (s: ProjectSummary["status"]) =>
        s === "running" ? 0 : s === "needs_human" ? 1 : s === "completed" ? 2 : 3;
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      const ta = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
      const tb = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
      return tb - ta;
    });

  const activeRuns = Array.from(active.values()).map((run) => {
    if (run.conversationId !== run.id) {
      const parent = run.conversationId && savedTitles[run.conversationId];
      return { ...run, summary: parent || run.summary.replaceAll(HOME + "/", "~/") };
    }
    const saved = savedTitles[run.id];
    if (saved) return { ...run, summary: saved };
    return run;
  });

  const executions = Array.from(merged.values());
  const stats = {
    totalDispatches: executions.filter((e) => !e.simulated).length,
    codexRuns: executions.filter((e) => !e.simulated && e.channel === "codex").length,
    claudeConsults: executions.filter((e) => !e.simulated && e.channel === "claude" && e.status !== "blocked").length,
    blockedConsults: executions.filter((e) => !e.simulated && e.status === "blocked").length,
    activeCodex: activeRuns.filter((a) => a.to === "codex").length,
    activeClaude: activeRuns.filter((a) => a.to === "claude").length
  };

  return {
    generatedAt: new Date().toISOString(),
    config,
    quota,
    projects,
    activeRuns,
    ledger,
    stats,
    simulationActive: (options.simActiveRuns?.length ?? 0) > 0
  };
}

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export function saveAttachment(input: {
  name: string;
  mimeType?: string;
  dataBase64: string;
  durationSeconds?: number;
}): { ok: true; attachment: AttachmentRef } | { ok: false; error: string } {
  const cleanName = path.basename(String(input.name || "attachment")).replace(/[^\w.\-\u4e00-\u9fff ]+/g, "_").trim() || "attachment";
  const b64 = String(input.dataBase64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!b64) return { ok: false, error: "附件内容为空" };
  const buf = Buffer.from(b64, "base64");
  if (buf.length === 0) return { ok: false, error: "附件内容为空" };
  if (buf.length > MAX_ATTACHMENT_BYTES) return { ok: false, error: "单个附件不能超过 20MB" };

  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const suffix = path.extname(cleanName).slice(0, 16);
  const ext = /^\.[a-z0-9_-]+$/i.test(suffix) ? suffix : "";
  const storedName = `${id}${ext}`;
  fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });
  const filePath = path.join(ATTACHMENTS_DIR, storedName);
  fs.writeFileSync(filePath, buf, { mode: 0o600 });

  const mime = (input.mimeType || "application/octet-stream").trim().toLowerCase();
  const kind: AttachmentRef["kind"] = mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file";
  const attachment: AttachmentRef = {
    id,
    name: cleanName,
    mimeType: mime,
    size: buf.length,
    kind,
    path: filePath,
    url: `/api/attachments/${encodeURIComponent(storedName)}`,
    ...(typeof input.durationSeconds === "number" && Number.isFinite(input.durationSeconds)
      ? { durationSeconds: Math.max(0, Math.round(input.durationSeconds)) }
      : {})
  };
  return { ok: true, attachment };
}

export function resolveAttachmentFile(storedName: string): string | null {
  const clean = path.basename(storedName);
  if (!clean || clean !== storedName || !/^[A-Za-z0-9._-]+$/.test(clean) || clean.includes("..")) return null;
  const full = path.join(ATTACHMENTS_DIR, clean);
  if (!full.startsWith(ATTACHMENTS_DIR) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return full;
}

export function safeId(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,179}$/.test(raw) || raw.includes("..")) return null;
  return raw;
}

const RUNS_DIR = path.join(TRI_BODY_DIR, "runs");
export function readRun(id: string): InterventionRecord | undefined {
  if (!safeId(id)) return;
  try { return JSON.parse(fs.readFileSync(path.join(RUNS_DIR, id + ".json"), "utf8")); }
  catch { return; }
}
export function persistRun(record: InterventionRecord) {
  if (!record.workflowRunId || !safeId(record.workflowRunId)) throw new Error("无效流程编号");
  fs.mkdirSync(RUNS_DIR, { recursive: true, mode: 0o700 });
  const file = path.join(RUNS_DIR, record.workflowRunId + ".json");
  fs.writeFileSync(file + ".tmp", JSON.stringify(record), { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
}

export function readInterventions(taskId: string): InterventionRecord[] {
  if (!safeId(taskId)) return [];
  const file = path.join(INTERVENTIONS_DIR, `${taskId}.jsonl`);
  if (!fs.existsSync(file)) return [];
  const records = new Map<string, InterventionRecord>();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    try {
      const record = JSON.parse(line) as InterventionRecord;
      if (safeId(record.id) && ["gemini", "note", "codex", "claude"].includes(record.target) && typeof record.text === "string" && Number.isFinite(Date.parse(record.ts))) {
        records.set(record.id, record);
      }
    } catch { /* An interrupted final append must not hide previous messages. */ }
  }
  return [...records.values()].map(r => r.workflowRunId ? readRun(r.workflowRunId) ?? r : r).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
}

export function saveIntervention(taskId: string, record: InterventionRecord, initial?: { cwd: string; model: string }): void {
  if (!safeId(taskId) || !safeId(record.id)) throw new Error("无效记录标识");
  fs.mkdirSync(INTERVENTIONS_DIR, { recursive: true });
  if (record.workflowRunId) {
    const known = fs.existsSync(path.join(RUNS_DIR, record.workflowRunId + ".json"));
    persistRun(record);
    if (known) {
      if (readInterventions(taskId).at(-1)?.id === record.id) updateChat(taskId, record, initial);
      return;
    }
  }
  // Append full revisions; reading reduces them by ID, retaining a single user turn.
  const fd = fs.openSync(path.join(INTERVENTIONS_DIR, `${taskId}.jsonl`), "a+", 0o600);
  try {
    const size = fs.fstatSync(fd).size;
    const last = Buffer.alloc(1);
    if (size) fs.readSync(fd, last, 0, 1, size - 1);
    const separator = size && last[0] !== 10 ? "\n" : "";
    fs.writeSync(fd, separator + JSON.stringify(record) + "\n");
  } finally { fs.closeSync(fd); }
  if (!record.dispatchTs || readInterventions(taskId).at(-1)?.id === record.id) updateChat(taskId, record, initial);
}

// The router runs in the studio process. A crashed server cannot finish a
// pending turn. Resolve its log and summary together so the next turn can run.
export function recoverInterruptedChats() {
  if (!fs.existsSync(INTERVENTIONS_DIR)) return;
  for (const name of fs.readdirSync(INTERVENTIONS_DIR)) {
    if (!name.endsWith(".jsonl")) continue;
    const id = name.slice(0, -6);
    const chat = readChat(id);
    for (const turn of readInterventions(id)) {
      if (turn.status !== "running" || isPidAlive(turn.ownerPid ?? chat?.pid)) continue;
      saveIntervention(id, { ...turn, queued: false, status: "failed", workflowStatus: turn.workflowRunId ? "failed" : undefined,
        workflowEvents: turn.workflowEvents?.map(e => e.status === "running" ? { ...e, status: "failed" } : e),
        error: "工作台重启，回复已中断", resultTs: new Date().toISOString() });
    }
  }
}

export function conversationTarget(id: string) {
  const { root, threads } = threadIndex();
  return threads.get(root(id));
}

export function readConversation(type: string, id: string, remember = false): ParsedConversation {
  const { threads, root, links } = threadIndex();
  const thread = threads.get(root(id));
  if (!thread) return readSingleConversation(type, id, remember);
  const { entry, members } = thread;
  const result = readSingleConversation(entry.detailSource?.type ?? type, entry.id, remember);
  result.status = entry.status;
  const multiple = members.filter(m => m.channel === "codex").length > 1;
  if (multiple && entry.channel === "codex") {
    result.blocks = result.blocks.map(b => b.type === "user_message" || ("agent" in b && b.agent !== "codex") ?
      b : { ...b, worker: entry.summary });
  }
  for (const child of members) {
    if (child.id === entry.id) continue;
    const turn = links.get(child.id)?.record;
    const part = readSingleConversation(child.detailSource?.type ?? "event", child.id, remember);
    // A consultation is already rendered from its parent's saved reply. Keep
    // user turns subsequently sent from that legacy child, without the prompt.
    const copied = child.channel === "claude" && turn &&
      (turn.linkedConsultId ? turn.linkedConsultId === child.id : part.blocks.some(b =>
        b.type === "final_markdown" && b.markdown === turn.replyMarkdown?.trim()));
    const start = turn?.dispatchTs || turn?.resultTs || turn?.ts || child.timestamp;
    for (const block of part.blocks) {
      if (block.type === "brief") continue;
      if (copied && /^(final|comment|guard)-\d+$/.test(block.id)) continue;
      if (child.channel === "claude" && turn?.status === "running" && block.id === child.id + "-pending") continue;
      if ("live" in block && block.live && child.status !== "running") continue;
      const ts = !block.ts || Date.parse(block.ts) < Date.parse(start) ? start : block.ts;
      const worker = multiple && child.channel === "codex" && block.type !== "user_message" ? child.summary : undefined;
      result.blocks.push({ ...block, id: child.id + "/" + block.id, ts, worker });
    }
    if (child.channel === "codex" && (child.status === "failed" || child.status === "cancelled")) {
      result.blocks.push({ id: child.id + "/status", type: "guard_notice", agent: "codex", code: 1,
        title: child.status === "failed" ? "任务失败" : "已取消", message: child.summary,
        ts: new Date(Math.max(Date.parse(start), Date.parse(child.timestamp) + (child.durationMs ?? 0))).toISOString() });
    }
    result.summaryCounts.commands += part.summaryCounts.commands;
    result.summaryCounts.filesChanged += part.summaryCounts.filesChanged;
    result.summaryCounts.commentaryTurns += part.summaryCounts.commentaryTurns;
  }
  result.blocks.sort((a, b) => Date.parse(a.ts || "") - Date.parse(b.ts || ""));
  return result;
}

function readSingleConversation(type: string, id: string, remember: boolean): ParsedConversation {
  if (!safeId(id)) throw new Error("无效记录标识");
  let parsed: ParsedConversation;
  const chat = type === "event" ? readChat(id) : null;
  if (chat) return mergeInterventions({
    ok: true, title: readSavedTitles()[id] || chat.summary, status: chat.status,
    agent: "gemini", model: chat.model, blocks: [], rawText: "",
    summaryCounts: { commands: 0, filesChanged: 0, commentaryTurns: 0 }
  }, readInterventions(id));
  if (id.startsWith("demo-")) parsed = buildDemoConversation(id);
  else if (type === "codex-job") parsed = parseCodexJobConversation(path.join(CODEX_JOBS_DIR, id), id);
  else parsed = parseClaudeConsultConversation(path.join(CONSULTS_DIR, `${id}.md`), id);

  // Blocked consultations have telemetry but no report file.
  if (!parsed.ok) {
    const event = readTriBodyEvents().find((item) => item.id === id);
    if (event) parsed = {
      ...parsed, ok: true, title: event.summary, status: event.status, agent: event.channel, model: event.model,
      blocks: event.status === "blocked" || event.status === "failed"
        ? [{ id: `${id}-notice`, type: "guard_notice", code: event.status === "blocked" ? 42 : 1, title: event.status === "blocked" ? "额度不足" : "任务失败", message: event.guardNote || event.summary, ts: event.timestamp }]
        : [{ id: `${id}-pending`, type: "commentary", agent: event.channel, title: "等待回复", text: "", live: event.status === "running", ts: event.timestamp }]
    };
  }
  const savedTitle = readSavedTitles()[id];
  if (parsed.ok && savedTitle) {
    parsed.title = savedTitle;
  }
  const records = readInterventions(id);
  if (parsed.ok && (remember || records.length)) {
    // Text logs have no per-block clock. Freeze first-observed times before an
    // intervention so later log appends cannot move earlier turns past the user.
    fs.mkdirSync(INTERVENTIONS_DIR, { recursive: true });
    const timelinePath = path.join(INTERVENTIONS_DIR, `${id}.timeline.json`);
    let timeline: Record<string, string> = {};
    try {
      const saved = JSON.parse(fs.readFileSync(timelinePath, "utf8"));
      if (saved && typeof saved === "object" && !Array.isArray(saved)) timeline = saved;
    } catch { /* First observation. */ }
    let changed = false;
    parsed.blocks = parsed.blocks.map((block) => {
      if ("live" in block && block.live) return { ...block, ts: new Date().toISOString() };
      if (!timeline[block.id]) {
        timeline[block.id] = block.ts || new Date().toISOString();
        changed = true;
      }
      return { ...block, ts: timeline[block.id] };
    });
    if (changed) {
      const tmp = `${timelinePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(timeline), { mode: 0o600 });
      fs.renameSync(tmp, timelinePath);
    }
  }
  if (type === "codex-job" && records.length) {
    // Resumed CLI logs echo internal instructions. Keep only the initial brief.
    const first = parsed.blocks.find(b => b.type === "brief");
    parsed.blocks = parsed.blocks.filter(b => b.type !== "brief" || b === first);
  }
  return mergeInterventions(parsed, records);
}

const activeResumeGenerations = new Map<string, number>();

async function interruptProcessTree(pid: number): Promise<void> {
  if (!isPidAlive(pid)) return;
  if (process.platform === "win32") {
    await execFileAsync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { timeout: 5000 }).catch(() => {});
    return;
  }
  try {
    await execFileAsync("pkill", ["-TERM", "-P", String(pid)], { timeout: 3000 }).catch(() => {});
  } catch { /* ignore */ }
  try {
    process.kill(pid, "SIGTERM");
  } catch { /* already gone */ }

  const deadline = Date.now() + 2500;
  while (Date.now() < deadline && isPidAlive(pid)) {
    await new Promise((r) => setTimeout(r, 120));
  }
  if (isPidAlive(pid)) {
    try {
      await execFileAsync("pkill", ["-KILL", "-P", String(pid)], { timeout: 2000 }).catch(() => {});
    } catch { /* ignore */ }
    try {
      process.kill(pid, "SIGKILL");
    } catch { /* already gone */ }
  }
}

export async function cancelCodexTask(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!safeId(id)) return { ok: false, error: "无效任务标识" };
  const metaPath = path.join(CODEX_JOBS_DIR, id, "meta.json");
  if (!fs.existsSync(metaPath)) return { ok: false, error: "任务不存在" };
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as RawCodexMeta;
    activeResumeGenerations.set(id, (activeResumeGenerations.get(id) ?? 0) + 1);
    if ((meta.status === "running" || meta.status === "starting") && typeof meta.pid === "number" && isPidAlive(meta.pid)) {
      await interruptProcessTree(meta.pid);
    }
    const updated = { ...meta, status: "cancelled", phase: "cancelled by user", finishedAt: new Date().toISOString() };
    fs.writeFileSync(metaPath, JSON.stringify(updated, null, 2) + "\n", "utf8");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function extractCodexSessionId(logPath: string): string | null {
  if (!fs.existsSync(logPath)) return null;
  const content = fs.readFileSync(logPath, "utf8");
  // Only trust the original CLI banner, never pasted log excerpts or a
  // project-wide "last session" which may belong to a parallel conversation.
  return content.split(/^user\r?$/m, 1)[0].match(/^session id:[ \t]*([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\s*$/im)?.[1] ?? null;
}

export function readEntryDetail(type: string, id: string): {
  ok: boolean;
  title: string;
  meta: Record<string, unknown>;
  body: string;
  filePath?: string;
} {
  const cleanId = safeId(id);
  if (!cleanId) {
    return { ok: false, title: "Invalid ID", meta: {}, body: "无效的记录标识。" };
  }

  if (type === "codex-job") {
    const jobDir = path.join(CODEX_JOBS_DIR, cleanId);
    const metaPath = path.join(jobDir, "meta.json");
    const outputPath = path.join(jobDir, "output.txt");
    const logPath = path.join(jobDir, "codex.log");
    if (!fs.existsSync(metaPath)) {
      return { ok: false, title: cleanId, meta: {}, body: "未找到对应 Codex 任务记录。" };
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    let body = "";
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
      body = fs.readFileSync(outputPath, "utf8").slice(0, 120000);
    } else if (fs.existsSync(logPath)) {
      const log = fs.readFileSync(logPath, "utf8");
      body = log.length > 80000 ? "... [tail]\n" + log.slice(-80000) : log;
    } else {
      body = "(暂无输出内容)";
    }
    return {
      ok: true,
      title: meta.summary || cleanId,
      meta,
      body,
      filePath: fs.existsSync(outputPath) ? outputPath : logPath
    };
  }

  if (type === "consult") {
    const reportPath = path.join(CONSULTS_DIR, `${cleanId}.md`);
    if (!fs.existsSync(reportPath)) {
      return { ok: false, title: cleanId, meta: {}, body: "未找到对应 Claude 顾问报告。" };
    }
    const body = fs.readFileSync(reportPath, "utf8").slice(0, 120000);
    return {
      ok: true,
      title: `Claude 顾问报告 · ${cleanId}`,
      meta: { consultId: cleanId },
      body,
      filePath: reportPath
    };
  }

  return { ok: false, title: cleanId, meta: {}, body: "该事件无独立正文归档。" };
}

export function readPolicyDocument(): { path: string; content: string } {
  if (!fs.existsSync(POLICY_PATH)) {
    return { path: POLICY_PATH, content: "# Tri-Body Policy\n\n未找到全局 AGENTS.md 文件。" };
  }
  return {
    path: POLICY_PATH,
    content: fs.readFileSync(POLICY_PATH, "utf8")
  };
}
