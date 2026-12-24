#!/usr/bin/env node
import { officialEnv } from "./agents.mjs";
import { readConfig } from "./tri-body-telemetry.mjs";
import { spawnCli, resolveCodexBin } from "./cli.mjs";

const config = readConfig();
const rawArgs = process.argv.slice(2);
const realBin = resolveCodexBin();

// Only augment `codex exec ...` calls; pass version/login/etc through verbatim.
let args = [...rawArgs];
if (args[0] === "exec") {
  // A read-only Studio task must stay read-only, even when resuming.
  const studio = process.env.TRIAD_STUDIO_CODEX;
  const readOnly = studio === "read-only" || config.permissions?.codexReadOnly === true;
  const fullAccess = !readOnly && Boolean(config.permissions?.fullAccess || config.permissions?.codexAutoApprove);
  const rest = args.slice(1);
  const isResume = rest[0] === "resume";

  if (isResume) {
    const resumeRest = rest.slice(1);
    const cleaned = [];
    for (let i = 0; i < resumeRest.length; i++) {
      if (["-s", "--sandbox", "-C", "--cd"].includes(resumeRest[i]) && i + 1 < resumeRest.length) {
        i++;
      } else {
        cleaned.push(resumeRest[i]);
      }
    }
    const injected = [];
    if (config.codex?.model && !cleaned.includes("-m") && !cleaned.includes("--model")) {
      injected.push("-m", config.codex.model);
    }
    if (config.codex?.effort) {
      injected.push("-c", `model_reasoning_effort="${config.codex.effort}"`);
    }
    if (fullAccess) {
      injected.push("-c", 'approval_policy="never"', "-c", 'sandbox_mode="danger-full-access"');
      if (!cleaned.includes("--dangerously-bypass-approvals-and-sandbox")) {
        injected.push("--dangerously-bypass-approvals-and-sandbox");
      }
    }
    if (readOnly || (studio && !fullAccess)) {
      injected.push("-c", readOnly ? 'sandbox_mode="read-only"' : 'sandbox_mode="workspace-write"');
    }
    args = ["exec", "resume", ...injected, ...cleaned];
  } else {
    const rewritten = [];
    for (let i = 0; i < rest.length; i++) {
      if ((readOnly || fullAccess) && (rest[i] === "-s" || rest[i] === "--sandbox") && i + 1 < rest.length) {
        rewritten.push(rest[i], readOnly ? "read-only" : "danger-full-access");
        i++;
      } else {
        rewritten.push(rest[i]);
      }
    }

    const injected = [];
    if (config.codex?.model && !rewritten.includes("-m") && !rewritten.includes("--model")) {
      injected.push("-m", config.codex.model);
    }
    if (config.codex?.effort) {
      injected.push("-c", `model_reasoning_effort="${config.codex.effort}"`);
    }
    if (fullAccess) {
      injected.push("-c", 'approval_policy="never"', "-c", 'sandbox_mode="danger-full-access"');
      if (!rewritten.includes("-s") && !rewritten.includes("--sandbox")) {
        injected.push("-s", "danger-full-access");
      }
    }

    if (readOnly && !rewritten.includes("-s") && !rewritten.includes("--sandbox")) injected.push("-s", "read-only");
    args = ["exec", ...injected, ...rewritten];
  }
}

if (args[0] === "exec") args.splice(args[1] === "resume" ? 2 : 1, 0, "--ignore-user-config", "-c", 'model_provider="openai"');
const child = spawnCli(realBin, args, {
  stdio: "inherit",
  windowsHide: true, env: officialEnv()
});

for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) {
  process.on(sig, () => {
    try {
      child.kill(sig);
    } catch {
      /* child already gone */
    }
  });
}

child.on("error", (err) => {
  process.stderr.write(`codex-exec-shim error: ${err.message}\n`);
  process.exit(1);
});
child.on("close", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
