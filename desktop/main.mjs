import {app, BrowserWindow, dialog, shell, utilityProcess} from "electron";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isPackaged = app.isPackaged;
const bundleRoot = isPackaged
  ? path.join(process.resourcesPath, "app.asar.unpacked")
  : path.resolve(__dirname, "..");
const serverEntry = path.join(bundleRoot, "dist-server", "index.js");
const runtimeRoot = path.join(bundleRoot, "runtime");
const logDirectory = () => app.getPath("logs");

let mainWindow = null;
let serviceProcess = null;
let servicePort = null;
let shuttingDown = false;

function appendServiceLog(chunk) {
  try {
    fs.mkdirSync(logDirectory(), {recursive: true});
    fs.appendFileSync(path.join(logDirectory(), "triad-service.log"), String(chunk));
  } catch {
    // Logging must not prevent the desktop app from starting.
  }
}

function addIfDirectory(entries, candidate) {
  if (!candidate) return;
  try {
    if (fs.statSync(candidate).isDirectory()) entries.push(candidate);
  } catch {
    // Optional CLI locations are allowed to be missing.
  }
}

function cliPath() {
  const entries = [];
  const localAppData = process.env.LOCALAPPDATA || "";
  const appData = process.env.APPDATA || "";
  const userProfile = process.env.USERPROFILE || "";
  addIfDirectory(entries, path.join(localAppData, "agy", "bin"));
  addIfDirectory(entries, path.join(localAppData, "Programs", "clidex"));
  addIfDirectory(entries, path.join(appData, "npm"));
  addIfDirectory(entries, path.join(userProfile, ".local", "bin"));

  const codexBin = path.join(localAppData, "OpenAI", "Codex", "bin");
  addIfDirectory(entries, codexBin);
  try {
    for (const item of fs.readdirSync(codexBin, {withFileTypes: true})) {
      if (item.isDirectory()) addIfDirectory(entries, path.join(codexBin, item.name));
    }
  } catch {
    // Codex may be installed elsewhere or not installed yet.
  }

  const current = process.env.PATH || "";
  return [...new Set([...entries, ...current.split(path.delimiter).filter(Boolean)])].join(path.delimiter);
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = http.createServer();
    probe.once("error", reject);
    probe.listen({host: "127.0.0.1", port: 0}, () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function waitForHealth(port, timeoutMs = 30000) {
  const url = `http://127.0.0.1:${port}/api/health`;
  const deadline = Date.now() + timeoutMs;
  let lastError = "服务尚未就绪";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(1500)});
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.ok === true && body.service === "triad-studio" && body.port === port) {
        return body;
      }
      lastError = body?.error || `服务返回 HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${lastError}\n日志位置：${path.join(logDirectory(), "triad-service.log")}`);
}

function startService(port) {
  if (!fs.existsSync(serverEntry)) {
    throw new Error(`找不到服务入口：${serverEntry}\n请先运行 npm run build。`);
  }
  const env = {
    ...process.env,
    PORT: String(port),
    TRIAD_LAUNCHER: "electron",
    TRIAD_RUNTIME_DIR: runtimeRoot,
    PATH: cliPath()
  };
  const child = utilityProcess.fork(serverEntry, [], {
    cwd: bundleRoot,
    env,
    stdio: "pipe",
    serviceName: "Triad Studio service"
  });
  child.stdout?.on("data", appendServiceLog);
  child.stderr?.on("data", appendServiceLog);
  child.on("exit", (code) => {
    appendServiceLog(`服务进程退出，code=${code}\n`);
    if (!shuttingDown && mainWindow && !mainWindow.isDestroyed()) {
      void showFailure("Triad Studio 服务已退出", `服务进程退出码：${code}`);
    }
  });
  child.on("error", (type, location, report) => {
    appendServiceLog(`服务进程错误：${type} ${location}\n${report}\n`);
  });
  serviceProcess = child;
  return child;
}

async function stopService() {
  const child = serviceProcess;
  serviceProcess = null;
  if (!child || child.pid === undefined) return;
  const pid = child.pid;
  if (process.platform === "win32") {
    try {
      await execFileAsync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], {windowsHide: true, timeout: 10000});
    } catch {
      child.kill();
    }
  } else {
    child.kill();
  }
}

async function showFailure(title, detail) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    await dialog.showMessageBox(mainWindow, {type: "error", title, message: title, detail});
  } else {
    await dialog.showMessageBox({type: "error", title, message: title, detail});
  }
}

async function createWindow() {
  servicePort = await findFreePort();
  startService(servicePort);
  await waitForHealth(servicePort);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: "#f6f7f9",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (!shuttingDown) app.quit();
  });
  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    if (!url.startsWith(`http://127.0.0.1:${servicePort}/`)) void shell.openExternal(url);
    return {action: "deny"};
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`http://127.0.0.1:${servicePort}/`)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
  await mainWindow.loadURL(`http://127.0.0.1:${servicePort}/`);
  if (process.env.TRIAD_OPEN_DEVTOOLS === "1") mainWindow.webContents.openDevTools({mode: "detach"});
  mainWindow.show();
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  await stopService();
}

const hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("dev.triad.studio");
    try {
      await createWindow();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      appendServiceLog(`桌面启动失败：${detail}\n`);
      await showFailure("Triad Studio 启动失败", detail);
      await shutdown();
      app.quit();
    }
  });

  app.on("before-quit", (event) => {
    if (shuttingDown) return;
    event.preventDefault();
    void shutdown().finally(() => app.quit());
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
}
