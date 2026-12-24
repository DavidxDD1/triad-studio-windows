import fs from "node:fs";
import {fileURLToPath} from "node:url";
import {spawn, execFileSync} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {readConfig} from "../runtime/scripts/tri-body-telemetry.mjs";

const port = Number(process.env.PORT || readConfig().studioPort || 4325);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("无效端口");
const base = "http://127.0.0.1:" + port;
async function healthy() {
  let response;
  try { response = await fetch(base + "/api/health", { signal: AbortSignal.timeout(1500) }); }
  catch { return false; }
  const result = await response.json().catch(() => ({}));
  if (result.service !== "triad-studio" || result.version !== 2 || result.port !== port)
    throw Error("端口被其他程序或旧版占用，请先关闭旧服务或更改 PORT");
  return result.ok && result;
}

const existing = await healthy();
if (process.argv.includes("--stop")) {
  if (!existing) { console.log("工作台已停止"); process.exit(0); }
  if (existing.busy !== false) throw Error("还有正在运行、暂停或排队的任务，请先在工作台里停止任务。");
  if (process.platform !== "win32" || !Number.isSafeInteger(existing.pid)) throw Error("请在原启动窗口按 Ctrl+C。");
  // Only stop the listener started with this installation's absolute launcher path.
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $env:STUDIO_PID)",
    "$tcp = Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort $env:STUDIO_PORT",
    "$health = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $env:STUDIO_PORT + '/api/health') -TimeoutSec 3",
    "if ($tcp.OwningProcess -ne $p.ProcessId -or $p.Name -ne 'node.exe' -or $health.launcher -ne $env:STUDIO_LAUNCHER) { throw 'Different launcher. Stop it in its own console.' }",
    "$health = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $env:STUDIO_PORT + '/api/health') -TimeoutSec 3",
    "if ($health.busy -ne $false -or $health.pid -ne $p.ProcessId) { throw 'Service changed or busy.' }",
    "Stop-Process -Id $p.ProcessId -ErrorAction Stop"
  ].join("; ");
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide:true, timeout:15000, stdio:"inherit", env: {...process.env, STUDIO_PID:String(existing.pid),
      STUDIO_PORT:String(port), STUDIO_LAUNCHER:fileURLToPath(import.meta.url)}
  });
  console.log("工作台已停止");
  process.exit(0);
}
if (!existing) {
  if (!fs.existsSync("dist/index.html")) throw Error("请先运行 npm run build");
  process.env.TRIAD_LAUNCHER = fileURLToPath(import.meta.url);
  await import("../dist-server/index.js");
  for (let i=0; i<80 && !await healthy(); i++) await delay(125);
}
if (!await healthy()) throw Error("服务启动超时，请检查终端中的报错");
const page = await fetch(base + "/", {signal:AbortSignal.timeout(3000)});
if (!page.ok || !(await page.text()).includes('id="root"')) throw Error("工作台页面尚未就绪");
console.log(existing ? "已连接到正在运行的工作台" : "请保持此窗口运行。按 Ctrl+C 停止工作台。", base);
if (process.platform === "win32" && process.env.TRIAD_NO_OPEN !== "1") {
  const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", base + "/"], {windowsHide:true,stdio:"ignore"});
  browser.on("error", () => console.log("请手动访问", base));
  browser.unref();
}
