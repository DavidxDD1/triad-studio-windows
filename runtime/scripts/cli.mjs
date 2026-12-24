import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const home = () => process.env.HOME || process.env.USERPROFILE || os.homedir();
const existing = (items) => items.find(item => item && fs.existsSync(item)) || null;
export function resolveAgyBin() {
  const h = home();
  return existing([process.env.AGY_BIN, process.platform === "win32" && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "agy", "bin", "agy.exe"), path.join(h, ".local", "bin", process.platform === "win32" ? "agy.exe" : "agy")]) || "agy";
}
export function resolveClidexBin() {
  return existing([process.env.CLIDEX_BIN, process.platform === "win32" && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "clidex", "clidex.exe"), process.platform === "win32" && process.env.APPDATA && path.join(process.env.APPDATA, "npm", "clidex.cmd")]) || "clidex";
}
export function resolveCodexBin() {
  const root = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "OpenAI", "Codex", "bin");
  const installed = root && fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => path.join(root, entry.name, process.platform === "win32" ? "codex.exe" : "codex")).filter(file => fs.existsSync(file)).sort((a,b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs) : [];
  const npmEntry = process.platform === "win32" && process.env.APPDATA &&
    path.join(process.env.APPDATA, "npm", "node_modules", "@openai", "codex", "bin", "codex.js");
  return existing([process.env.CODEX_BIN, ...installed, path.join(home(), ".local", "bin", process.platform === "win32" ? "codex.exe" : "codex"), npmEntry]) || "codex";
}
export function augmentPath(env = process.env) {
  const additions = [path.join(home(), ".local", "bin"), process.platform === "win32" && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "agy", "bin"), process.platform === "win32" && process.env.APPDATA && path.join(process.env.APPDATA, "npm")].filter(Boolean);
  return { ...env, PATH: [...new Set([...additions, ...(env.PATH || "").split(path.delimiter)].filter(Boolean))].join(path.delimiter) };
}
export function spawnCli(bin, args, options = {}) {
  if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(bin)) options.shell = true;
  if (/\.(?:mjs|cjs|js)$/i.test(bin)) return spawn(process.execPath, [bin, ...args], options);
  return spawn(bin, args, options);
}
