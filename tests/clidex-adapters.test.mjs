import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { acpModelValue } from "../runtime/scripts/agents.mjs";

test("Claude uses a matching ACP alias only when the pinned ID is unavailable", () => {
  const current = { value: "opus", name: "Opus 5.6" };
  const old = { value: "claude-opus-5-5", name: "Opus 5.5" };
  const exact = { value: "claude-opus-5-6", name: "Opus 5.6" };
  assert.equal(acpModelValue(exact.value, { options: [current, old] }), "opus");
  assert.equal(acpModelValue(old.value, { options: [current, old] }), old.value);
  assert.equal(acpModelValue(exact.value, { options: [current, exact] }), exact.value);
  assert.throws(() => acpModelValue(exact.value, { options: [{ value: "opus", name: "Opus 5.7" }] }), /未提供/);
  assert.throws(() => acpModelValue(exact.value, undefined), /不支持选择模型/);
});

test("Clidex ACP adapter completes an initialize → session → prompt exchange", { timeout: 10000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), "triad-clidex-"));
  const bin = join(home, "clidex-acp.mjs");
  const cwd = join(home, "project");
  mkdirSync(cwd);
  mkdirSync(join(home, ".triad-studio"), { recursive: true });
  writeFileSync(join(home, ".triad-studio", "config.json"), JSON.stringify({
    permissions: { fullAccess: true, geminiTurbo: true, codexAutoApprove: true, claudeAutoApprove: true }, claudeProvider: "clidex-acp",
    claude: { model: "claude-opus-5-5", effort: "medium", defaultModel: "claude-opus-5-5-medium", heavyModel: "claude-opus-5-5-high", fallbackModel: "claude-sonnet-5-5-medium", warnThresholdPercent: 35, blockThresholdPercent: 15, maxTimeoutSeconds: 10 }, codex: { model: "gpt-6.3-astra", effort: "xhigh" }
  }));
  writeFileSync(bin, `
    import readline from "node:readline";
    const out = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n");
    readline.createInterface({ input: process.stdin }).on("line", line => { const msg = JSON.parse(line);
      if (msg.method === "initialize") out({ id: msg.id, result: { protocolVersion: 1 } });
      else if (msg.method === "session/new") out({ id: msg.id, result: { sessionId: "s-test", configOptions: [
        { id: "model", options: [{ value: "opus", name: "Opus 5.6" }, { value: "claude-opus-5-5", name: "Opus 5.5" }] }
      ] } });
      else if (msg.method === "session/set_config_option") {
        if (msg.params.value !== "claude-opus-5-5") process.exit(3);
        out({ id: msg.id, result: { configOptions: [{ id: "model", currentValue: msg.params.value }] } });
      }
      else if (msg.method === "session/prompt") { out({ method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ACP_OK" } } } }); out({ id: msg.id, result: { stopReason: "end_turn" } }); }
    });
  `);
  const env = { ...process.env, HOME: home, USERPROFILE: home, CLIDEX_BIN: bin };
  const child = spawn(process.execPath, [join(process.cwd(), "runtime/scripts/claude-advisor.mjs"), "--reason", "explicit", "--summary", "ACP test", "--cwd", cwd, "--prompt", "reply"], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = ""; let stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk.toString(); });
  child.stderr.on("data", chunk => { stderr += chunk.toString(); });
  const [code] = await once(child, "close");
  try { assert.equal(code, 0, stderr); assert.equal(stdout.trim(), "ACP_OK"); assert.match(readFileSync(join(home, ".triad-studio", "events.jsonl"), "utf8"), /consult_done/); }
  finally { rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
