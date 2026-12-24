#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CLAUDE_DEFAULTS } from "./claude-models.mjs";

const HOME = process.env.HOME || process.env.USERPROFILE || os.homedir();
export const TRI_BODY_DIR = process.env.TRIAD_DATA_DIR || path.join(HOME, ".triad-studio");
export const CONFIG_PATH = path.join(TRI_BODY_DIR, "config.json");
export const EVENTS_PATH = path.join(TRI_BODY_DIR, "events.jsonl");
export const ACTIVE_PATH = path.join(TRI_BODY_DIR, "active.json");
export const QUOTA_CACHE_PATH = path.join(TRI_BODY_DIR, "quota-cache.json");
export const CONSULTS_DIR = path.join(TRI_BODY_DIR, "consults");

export const DEFAULT_CONFIG = {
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

export function ensureTriBodyDirs() {
  fs.mkdirSync(TRI_BODY_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(CONSULTS_DIR, { recursive: true });
}

export function atomicWriteJson(filePath, data) {
  ensureTriBodyDirs();
  const dir = path.dirname(filePath);
  const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, filePath);
}

export function readConfig() {
  ensureTriBodyDirs();
  if (!fs.existsSync(CONFIG_PATH)) {
    atomicWriteJson(CONFIG_PATH, DEFAULT_CONFIG);
    return structuredClone(DEFAULT_CONFIG);
  }
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      permissions: { ...DEFAULT_CONFIG.permissions, ...(raw.permissions ?? {}) },
      gemini: { ...DEFAULT_CONFIG.gemini, ...(raw.gemini ?? {}) },
      claude: { ...DEFAULT_CONFIG.claude, ...(raw.claude ?? {}) },
      codex: { ...DEFAULT_CONFIG.codex, ...(raw.codex ?? {}) }
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function writeConfig(partial) {
  const current = readConfig();
  const next = {
    ...current,
    ...partial,
    permissions: { ...current.permissions, ...(partial.permissions ?? {}) },
    gemini: { ...current.gemini, ...(partial.gemini ?? {}) },
    claude: {
      ...current.claude,
      ...(partial.claude ?? {})
    },
    codex: { ...current.codex, ...(partial.codex ?? {}) }
  };
  atomicWriteJson(CONFIG_PATH, next);
  return next;
}

export function newEventId(prefix = "evt") {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  return `${prefix}-${ts}-${crypto.randomBytes(3).toString("hex")}`;
}

export function appendEvent(event) {
  ensureTriBodyDirs();
  const record = {
    id: event.id ?? newEventId("evt"),
    timestamp: event.timestamp ?? new Date().toISOString(),
    ...(process.env.TRIAD_STUDIO_TURN ? { studioTurnId: process.env.TRIAD_STUDIO_TURN } : {}),
    ...event
  };
  fs.appendFileSync(EVENTS_PATH, JSON.stringify(record) + "\n", "utf8");
  return record;
}

export function readRecentEvents(limit = 100) {
  if (!fs.existsSync(EVENTS_PATH)) return [];
  const lines = fs.readFileSync(EVENTS_PATH, "utf8").split("\n").filter(Boolean);
  const parsed = [];
  for (let i = Math.max(0, lines.length - limit); i < lines.length; i++) {
    try {
      parsed.push(JSON.parse(lines[i]));
    } catch {
      // Skip malformed line
    }
  }
  return parsed.reverse();
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readActiveTasks() {
  if (!fs.existsSync(ACTIVE_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(ACTIVE_PATH, "utf8"));
    const items = Array.isArray(raw) ? raw : [];
    const now = Date.now();
    return items.filter((item) => {
      if (item.expiresAt && now > new Date(item.expiresAt).getTime()) return false;
      if (item.pid && !isPidAlive(item.pid)) return false;
      return true;
    });
  } catch {
    return [];
  }
}

export function upsertActiveTask(task) {
  const list = readActiveTasks().filter((x) => x.id !== task.id);
  list.unshift({
    startedAt: new Date().toISOString(),
    ...(process.env.TRIAD_STUDIO_TURN ? { studioTurnId: process.env.TRIAD_STUDIO_TURN } : {}),
    ...task
  });
  atomicWriteJson(ACTIVE_PATH, list);
  return list;
}

export function removeActiveTask(id) {
  const list = readActiveTasks().filter((x) => x.id !== id);
  atomicWriteJson(ACTIVE_PATH, list);
  return list;
}
