import { execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { augmentPath, resolveAgyBin, resolveClidexBin, resolveCodexBin, spawnCli } from "./cli.mjs";

export function officialEnv() {
  const env = augmentPath();
  for (const key of Object.keys(env)) {
    if (/^(?:CLIDEX_API_KEY|TRIAD_CODEX_(?:HOME|PROVIDER)|OPENAI_(?:BASE_URL|API_BASE|API_KEY)|CODEX_API_KEY)$/i.test(key)) delete env[key];
  }
  if (env.CODEX_HOME && /\.codex-clidex[\\/]?$/i.test(env.CODEX_HOME)) delete env.CODEX_HOME;
  return env;
}

export function geminiSlug({ model, effort }) {
  if (model.startsWith("gemini-pro-orchestrator") || /-(low|medium|high|xhigh|max)$/.test(model)) return model;
  return model + "-" + (model.includes("carbon") && ["xhigh", "max"].includes(effort) ? "high" : effort === "max" ? "xhigh" : effort);
}

// Clidex can advertise the latest Opus under "opus" and older releases by exact ID.
// The alias moves over time, so only use it when its advertised version matches.
export function acpModelValue(model, setting) {
  const pinned = /^claude-(opus|sonnet|haiku)-(\d+)-(\d+)$/.exec(model);
  if (!pinned) return model;
  if (!setting) throw new Error("Clidex ACP 不支持选择模型，无法确认 " + model);
  const choices = setting.options ?? [];
  if (!choices.length || choices.some(o => o.value === model)) return model;
  const [, family, major, minor] = pinned;
  const alias = choices.find(o => o.value === family);
  const name = alias?.name?.trim().toLowerCase().replace(/^claude\s+/, "");
  if (name === family + " " + major + "." + minor) return family;
  throw new Error("当前 Clidex 会话未提供 " + model + "，请在设置中选择可用的 Claude 模型。");
}

function terminate(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode) return;
  if (process.platform === "win32") {
    execFile("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 5000 }, err => {
      if (err && child.exitCode === null) child.kill();
    });
  } else {
    try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill(); }
  }
}

const clean = text => String(text ?? "").replace(/(?:Bearer\s+|sk-)[\w.-]{8,}/gi, "[已隐藏]").slice(0, 8000);

export function runAgent({ agent, config, cwd, prompt, signal, session, onTool = () => {}, onText = () => {}, classify = false }) {
  signal.throwIfAborted();
  const { permissions: p } = config;
  const model = agent === "gemini" ? geminiSlug(config.gemini) : config[agent].model;
  const bin = agent === "gemini" ? resolveAgyBin() : agent === "codex" ? resolveCodexBin() : resolveClidexBin();
  const auto = Boolean(p.fullAccess || p.claudeAutoApprove);
  const args = agent === "gemini" ? [
    "--model", model, "--disable-slash-commands", "--input-format", "stream-json", "--output-format", "stream-json",
    ...(!classify && (p.fullAccess || p.geminiTurbo) ? ["--dangerously-skip-permissions"] : ["--mode", "plan"])
  ] : agent === "codex" ? [
    "exec", ...(session ? ["resume"] : []), "--skip-git-repo-check", "--ignore-user-config", "--json",
    "-c", 'model_provider="openai"', "-m", model, "-c", "model_reasoning_effort=" + JSON.stringify(config.codex.effort),
    ...(!p.codexReadOnly && (p.fullAccess || p.codexAutoApprove) ? ["--dangerously-bypass-approvals-and-sandbox"]
      : ["-c", "sandbox_mode=" + JSON.stringify(p.codexReadOnly ? "read-only" : "workspace-write"), "-c", 'approval_policy="never"']),
    ...(session ? [session] : []), "-"
  ] : ["acp"];

  return new Promise((resolve, reject) => {
    const child = spawnCli(bin, args, { cwd, env: agent === "codex" ? officialEnv() : augmentPath(),
      detached: process.platform !== "win32", windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let output = "", stderr = "", failure = "", done = false, sessionId = session;
    const abort = () => terminate(child);
    signal.addEventListener("abort", abort, { once: true });
    child.stdin.on("error", () => {});
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr = (stderr + chunk).slice(-1400); });
    child.once("error", error => { failure = error.message; });
    child.once("close", code => {
      signal.removeEventListener("abort", abort);
      if (signal.aborted) return reject(signal.reason);
      if (!done || (agent !== "claude" && code !== 0) || !output.trim() || failure) {
        const reason = failure || clean(stderr).split("\n").filter(Boolean).at(-1) || "未收到完整回复";
        return reject(new Error(agent + " · " + clean(reason).slice(0, 640)));
      }
      resolve({ output: output.trim(), session: sessionId, model });
    });
    const tool = (id, label, result, failed = false, file) =>
      onTool({ id: String(id), label: clean(label).slice(0, 480), output: clean(result), failed, file: file && clean(file) });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    let rpcId = 0, pending, options = [], selectedModel;
    const write = payload => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...payload }) + "\n");
    function send(method, params) {
      pending = method;
      write({ id: ++rpcId, method, params });
    }
    const configure = () => {
      if (options.length) {
        const [configId, value] = options.shift();
        send("session/set_config_option", { sessionId, configId, value });
      } else send("session/prompt", { sessionId, prompt: [{ type: "text", text: prompt }] });
    };
    const calls = new Map();
    function handleACP(msg) {
      const params = msg.params ?? {};
      if (msg.method === "session/request_permission") {
        const choices = params.options ?? [];
        const choice = auto && (choices.find(o => o.kind === "allow_once") || choices.find(o => o.kind === "allow_always"));
        write({ id: msg.id, result: { outcome: choice?.optionId ? { outcome: "selected", optionId: choice.optionId } : { outcome: "cancelled" } } });
        return;
      }
      if (msg.method && msg.id != null) {
        write({ id: msg.id, error: { code: -32601, message: "Unsupported client method" } });
        return;
      }
      if (msg.method === "session/update" && pending === "session/prompt") {
        const u = params.update ?? {};
        if (u.sessionUpdate === "agent_message_chunk" && u.content?.type === "text") {
          output += u.content.text;
          onText(output);
        }
        if (u.sessionUpdate === "tool_call" || u.sessionUpdate === "tool_call_update") {
          const c = { ...calls.get(u.toolCallId), ...u };
          calls.set(u.toolCallId, c);
          const file = c.rawInput?.file_path || c.locations?.[0]?.path;
          const label = c.rawInput?.command || c.title || c.kind || "Claude Code";
          const result = c.rawOutput ?? c._meta?.claudeCode?.toolResponse ?? c.status;
          tool(u.toolCallId, label, typeof result === "string" ? result : JSON.stringify(result), c.status === "failed", file);
        }
      }
      if (msg.id !== rpcId || msg.method) return;
      if (msg.error) throw new Error(msg.error.message || "Clidex ACP 请求失败");
      const result = msg.result ?? {};
      if (pending === "initialize") {
        write({ method: "initialized", params: {} });
        send("session/new", { cwd, mcpServers: [] });
      } else if (pending === "session/new") {
        sessionId = result.sessionId;
        if (!sessionId) throw new Error("Clidex 未建立会话");
        const supported = result.configOptions || [];
        selectedModel = acpModelValue(model, supported.find(c => c.id === "model"));
        const modes = supported.find(c => c.id === "mode")?.options ?? [];
        const mode = auto ? (modes.some(m => m.value === "auto") ? "auto" : "bypassPermissions") : "plan";
        options = [["mode", mode], ["model", selectedModel], ["effort", config.claude.effort]]
          .filter(([key, value]) => value && supported.some(c => c.id === key));
        configure();
      } else if (pending === "session/set_config_option") {
        const active = result.configOptions?.find(c => c.id === "model")?.currentValue;
        if (!options.some(([key]) => key === "model") && active && active !== selectedModel && active !== model) {
          throw new Error("Clidex 未切换到 " + model + "，当前模型为 " + active);
        }
        configure();
      } else if (pending === "session/prompt") {
        if (result.stopReason !== "end_turn") throw new Error("Clidex 未正常完成 · " + result.stopReason);
        done = true;
        child.stdin.end();
        terminate(child);
      }
    }
    lines.on("line", line => {
      if (signal.aborted || done || failure) return;
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      try {
        if (agent === "claude") return handleACP(msg);
        if (agent === "gemini") {
          const step = msg.step_update;
          if (step?.tool_info) {
            const { name, parameters: args = {}, output: result } = step.tool_info;
            tool(step.step_index, args.CommandLine || name, result ?? step.state, step.state === "ERROR",
              args.Path || args.TargetFile || args.AbsolutePath);
          }
          if (step?.step_type === "agent_response" && step.text_delta) {
            output += step.text_delta; onText(output);
          }
          if (msg.event === "result") {
            if (msg.result?.status !== "SUCCESS") throw new Error(msg.result?.error || "Gemini 执行失败");
            done = true;
            output = msg.result.response || "";
            sessionId = msg.result.conversation_id;
          }
          return;
        }
        const item = msg.item;
        if (msg.type === "thread.started") sessionId = msg.thread_id;
        if (msg.type === "turn.failed") throw new Error(msg.error?.message || "Codex 执行失败");
        if (msg.type === "turn.completed") done = true;
        if (msg.type === "error") tool("network", "Codex 连接", msg.message);
        if (!item) return;
        if (item.type === "agent_message" && msg.type === "item.completed") {
          if (item.phase === "commentary") tool(item.id, "执行进展", item.text);
          else { output = item.text || ""; onText(output); }
        } else if (item.type === "command_execution") {
          tool(item.id, item.command, item.aggregated_output || item.status, !!item.exit_code);
        } else if (item.type === "file_change") {
          for (const change of item.changes ?? []) tool(item.id + change.path, change.kind || "文件改动", change.diff || item.status, item.status === "failed", change.path);
        } else if (item.type === "mcp_tool_call" || item.type === "tool_call" && item.tool !== "exec") {
          tool(item.id, item.tool, JSON.stringify(item.result ?? item.status ?? msg.type), item.status === "failed");
        }
      } catch (error) {
        failure = error.message;
        terminate(child);
      }
    });
    if (agent === "claude") send("initialize", { protocolVersion: 1, clientCapabilities: {},
      clientInfo: { name: "triad-studio", version: "2.0.0" } });
    else child.stdin.end(agent === "gemini" ? JSON.stringify({ event: "user", message: {
      role: "user", content: [{ type: "text", text: prompt }] } }) + "\n" : prompt);
  });
}
