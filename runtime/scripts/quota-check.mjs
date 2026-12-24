#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  QUOTA_CACHE_PATH,
  atomicWriteJson,
  readConfig
} from "./tri-body-telemetry.mjs";
import { resolveAgyBin as findAgyBin, resolveClidexBin as findClidexBin } from "./cli.mjs";

const HOME = process.env.HOME || process.env.USERPROFILE || os.homedir();
function resolveAgyBin() {
  return findAgyBin();
}

function resolveClidexBin() {
  return findClidexBin();
}

function fetchClidexBalance() {
  try {
    const out = execFileSync(resolveClidexBin(), ["status", "--json"], {
      windowsHide: true, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32" && path.extname(resolveClidexBin()).toLowerCase() === ".cmd"
    });
    const data = JSON.parse(out);
    // Clidex status reports money in micro-USD. Keep the public snapshot in
    // regular USD so the UI can display it next to the official quota.
    const microCandidates = [data?.available_micro, data?.balance_micro];
    const micro = microCandidates.map(value => typeof value === "number" ? value : Number.parseFloat(String(value ?? ""))).find(Number.isFinite);
    const candidates = [data?.balance, data?.availableBalance, data?.available_balance, data?.account?.balance, data?.data?.balance];
    const regular = candidates.map(value => typeof value === "number" ? value : Number.parseFloat(String(value ?? ""))).find(Number.isFinite);
    const balance = Number.isFinite(micro) ? micro / 1_000_000 : regular;
    return { ok: Number.isFinite(balance), balance: Number.isFinite(balance) ? balance : null, currency: "USD", error: Number.isFinite(balance) ? null : "clidex status 未返回余额" };
  } catch (err) {
    return { ok: false, balance: null, currency: "USD", error: "无法读取本机额度，请检查登录状态" };
  }
}

function stripAnsiAndSpinner(text) {
  // Remove ANSI escape sequences
  const noAnsi = text.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "");
  // For each line containing \r, keep the final carriage segment
  return noAnsi
    .split("\n")
    .map((line) => {
      const parts = line.split("\r");
      return parts[parts.length - 1];
    })
    .join("\n");
}

function parseAgyUsageText(raw) {
  const clean = stripAnsiAndSpinner(raw);
  const result = {
    gemini: {
      fiveHourRemaining: null,
      fiveHourResetsAt: null,
      weeklyRemaining: null,
      weeklyResetsAt: null
    },
    claude: {
      fiveHourRemaining: null,
      fiveHourResetsAt: null,
      weeklyRemaining: null,
      weeklyResetsAt: null
    }
  };

  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Example:
    // Gemini Models          Weekly Limit Remaining     99%   2026-12-18 23:23 CST
    // Gemini Models          Five Hour Limit Remaining  99%   2026-12-12 15:58 CST
    // Claude and GPT models  Weekly Limit Remaining     100%
    const m = line.match(
      /^(Gemini Models|Claude and GPT models)\s+(Weekly Limit Remaining|Five Hour Limit Remaining)\s+(\d+(?:\.\d+)?)%(?:\s+(.+))?$/i
    );
    if (!m) continue;
    const pool = m[1].toLowerCase().startsWith("gemini") ? "gemini" : "claude";
    const isWeekly = m[2].toLowerCase().startsWith("weekly");
    const pct = Number.parseFloat(m[3]);
    const reset = m[4]?.trim() || null;

    if (isWeekly) {
      result[pool].weeklyRemaining = pct;
      result[pool].weeklyResetsAt = reset;
    } else {
      result[pool].fiveHourRemaining = pct;
      result[pool].fiveHourResetsAt = reset;
    }
  }
  return result;
}

function fetchAgyQuota() {
  const bin = resolveAgyBin();
  try {
    const out = execFileSync(bin, ["usage"], {
      windowsHide: true, encoding: "utf8",
      timeout: 25000,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const parsed = parseAgyUsageText(out);
    return { ok: true, ...parsed, error: null };
  } catch (err) {
    return {
      ok: false,
      gemini: { fiveHourRemaining: null, fiveHourResetsAt: null, weeklyRemaining: null, weeklyResetsAt: null },
      claude: { fiveHourRemaining: null, fiveHourResetsAt: null, weeklyRemaining: null, weeklyResetsAt: null },
      error: "无法读取本机额度，请检查登录状态"
    };
  }
}

function collectJsonlFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsonlFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      try {
        const stat = fs.statSync(full);
        out.push({ path: full, mtimeMs: stat.mtimeMs });
      } catch {
        // Ignore transient files
      }
    }
  }
  return out;
}

function fetchCodexQuota() {
  const sessionsRoot = path.join(HOME, ".codex", "sessions");
  const files = collectJsonlFiles(sessionsRoot).sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const file of files.slice(0, 10)) {
    try {
      const content = fs.readFileSync(file.path, "utf8");
      const lines = content.split("\n");
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line || !line.includes("rate_limits")) continue;
        const obj = JSON.parse(line);
        const rl = obj?.payload?.rate_limits;
        if (!rl || !rl.primary) continue;

        const used = typeof rl.primary.used_percent === "number" ? rl.primary.used_percent : null;
        const remaining = used === null ? null : Math.max(0, Math.round((100 - used) * 10) / 10);
        const resetsAt = rl.primary.resets_at ? new Date(rl.primary.resets_at * 1000).toISOString() : null;
        const secUsed = typeof rl.secondary?.used_percent === "number" ? rl.secondary.used_percent : null;
        const secRemaining = secUsed === null ? null : Math.max(0, Math.round((100 - secUsed) * 10) / 10);

        return {
          ok: true,
          remainingPercent: remaining,
          usedPercent: used,
          windowMinutes: rl.primary.window_minutes ?? null,
          resetsAt,
          secondaryRemainingPercent: secRemaining,
          secondaryWindowMinutes: rl.secondary?.window_minutes ?? null,
          planType: rl.plan_type ?? null,
          creditsBalance: rl.credits?.balance ? Number.parseFloat(rl.credits.balance) : null,
          sampledAt: obj.timestamp ?? new Date(file.mtimeMs).toISOString(),
          sourceFile: path.basename(file.path),
          error: null
        };
      }
    } catch {
      // Try next file
    }
  }

  return {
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
    error: "No rate_limits sample found in ~/.codex/sessions"
  };
}

export function getQuotaSnapshot({ force = false } = {}) {
  const config = readConfig();
  const ttlMs = (config.quotaCacheTtlSeconds ?? 90) * 1000;

  if (!force && fs.existsSync(QUOTA_CACHE_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(QUOTA_CACHE_PATH, "utf8"));
      const age = Date.now() - new Date(cached.sampledAt).getTime();
      if (age >= 0 && age < ttlMs && cached.claude?.currency === "USD") {
        return { ...cached, fromCache: true };
      }
    } catch {
      // Refresh on invalid cache
    }
  }

  const agy = fetchAgyQuota();
  const codex = fetchCodexQuota();
  const claude = fetchClidexBalance();
  const snapshot = {
    sampledAt: new Date().toISOString(),
    fromCache: false,
    gemini: {
      ok: agy.ok,
      ...agy.gemini,
      error: agy.error
    },
    claude, codex
  };

  atomicWriteJson(QUOTA_CACHE_PATH, snapshot);
  return snapshot;
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const asJson = args.includes("--json");
  const snap = getQuotaSnapshot({ force });

  if (asJson) {
    process.stdout.write(JSON.stringify(snap, null, 2) + "\n");
  } else {
    const fmt = (v) => (typeof v === "number" ? `${v}%` : "N/A");
    console.log(`Tri-Body Quota Snapshot (${snap.sampledAt}${snap.fromCache ? ", cached" : ""})`);
    console.log(`- Gemini : 5h ${fmt(snap.gemini.fiveHourRemaining)} | 7d ${fmt(snap.gemini.weeklyRemaining)}`);
    console.log("- Claude · Clidex USD", snap.claude.balance ?? "N/A");
    console.log(`- Codex  : 7d ${fmt(snap.codex.remainingPercent)} (resets ${snap.codex.resetsAt ?? "unknown"})`);
  }
}
