import { execFile } from "node:child_process";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { InterventionRecord } from "./streamParser.js";

const home = process.env.HOME || process.env.USERPROFILE || homedir();
const projectsRoot = path.join(home, "Documents", "Triad Studio");
const chatDir = path.join(process.env.TRIAD_DATA_DIR || path.join(home, ".triad-studio"), "chats");
export const chatId = /^chat-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const run = promisify(execFile);

// Browser directory uploads do not expose the absolute path. Ask the native
// desktop picker for the folder alone, without enumerating or uploading it.
export async function chooseProjectFolder() {
  let stdout = "";
  if (process.platform === "darwin") {
    const result = await run("/usr/bin/osascript", ["-e", [
      "try", "activate", "return POSIX path of (choose folder)", "on error number -128", 'return ""', "end try"
    ].join("\n")], { timeout: 180000 });
    stdout = result.stdout;
  } else if (process.platform === "win32") {
    // WinForms is available on supported Windows installations and avoids
    // exposing the browser's sandboxed file input as a fake project path.
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
      "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
      "$dialog.Description = '选择 Triad Studio 项目文件夹'",
      "$dialog.ShowNewFolderButton = $false",
      "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Write($dialog.SelectedPath) }"
    ].join("; ");
    const executable = process.env.ComSpec ? "powershell.exe" : "powershell";
    const result = await run(executable, ["-NoProfile", "-STA", "-Command", script], { timeout: 180000, windowsHide: true });
    stdout = result.stdout;
  } else {
    throw new Error("无法打开文件夹选择器");
  }
  const chosen = stdout.trimEnd();
  return chosen ? path.resolve(chosen) : null;
}

export function projectFolder(input: string, name: string) {
  const cwd = input.trim();
  if (cwd) {
    if (!path.isAbsolute(cwd) && !/^~[\\/]/u.test(cwd) && cwd !== "~") throw new Error("请填写完整的文件夹路径");
    const folder = path.resolve(cwd.startsWith("~") ? path.join(home, cwd.slice(2)) : cwd);
    if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error("目录不存在：" + folder);
    return folder;
  }

  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join("-");
  const base = name.trim() || "Project " + day;
  if (base.startsWith(".") || /[\\/:\x00-\x1f]/u.test(base) || Buffer.byteLength(base) > 200) {
    throw new Error("项目名称无效");
  }
  fs.mkdirSync(projectsRoot, { recursive: true });
  for (let n = 1; n <= 10000; n++) {
    const folder = path.join(projectsRoot, n === 1 ? base : base + " " + n);
    try {
      fs.mkdirSync(folder);
      return folder;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error("添加项目失败");
}

interface Chat {
  pid?: number;
  id: string;
  cwd: string;
  summary: string;
  timestamp: string;
  updated: string;
  status: NonNullable<InterventionRecord["status"]>;
  model: string;
}

export function readChat(id: string): Chat | null {
  if (!chatId.test(id)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(path.join(chatDir, id + ".json"), "utf8"));
    return data.id === id && typeof data.cwd === "string" ? data : null;
  } catch { return null; }
}

export function listChats() {
  if (!fs.existsSync(chatDir)) return [];
  return fs.readdirSync(chatDir).flatMap(name => {
    const chat = name.endsWith(".json") && readChat(name.slice(0, -5));
    return chat ? [chat] : [];
  });
}

// Keep message bodies and attachments in the normal intervention log.
export function updateChat(id: string, turn: InterventionRecord, initial?: { cwd: string; model: string }) {
  if (!chatId.test(id)) return;
  const stored = initial ? null : readChat(id);
  const chat = initial ?? stored;
  if (!chat) throw new Error("任务不存在");
  const summary = stored?.summary ?? Array.from(turn.text.replace(/\s+/g, " ").trim()).slice(0, 64).join("");
  const next: Chat = { id, pid: turn.status === "running" ? process.pid : undefined, cwd: chat.cwd, model: chat.model, summary,
    timestamp: turn.ts, updated: turn.resultTs || turn.ts, status: turn.status || "completed" };
  fs.mkdirSync(chatDir, { recursive: true });
  const file = path.join(chatDir, id + ".json");
  fs.writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
}
