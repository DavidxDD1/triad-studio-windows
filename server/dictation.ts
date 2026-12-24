import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const model = process.env.STUDIO_WHISPER_MODEL || join(homedir(), ".triad-studio/models/ggml-small.bin");
const findTool = (name: string) => (process.env.PATH || "").split(delimiter).filter(Boolean)
  .map(dir => join(dir, process.platform === "win32" ? name + ".exe" : name)).find(existsSync);
const decoder = findTool("ffmpeg");
const whisper = findTool("whisper-cli");
export const canDictate = Boolean(decoder && whisper && existsSync(model));

// Dictation never goes through the persistent attachment store.
export async function transcribe(audio: Buffer, locale: string, signal: AbortSignal) {
  if (!canDictate || !decoder || !whisper) throw new Error("Local speech unavailable");
  const dir = await mkdtemp(join(tmpdir(), "triad-voice-"));
  try {
    const input = join(dir, "recording");
    const wav = join(dir, "voice.wav");
    await writeFile(input, audio, { mode: 0o600 });
    await run(decoder, ["-nostdin", "-v", "error", "-protocol_whitelist", "file",
      "-format_whitelist", "matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,ogg,wav",
      "-i", input, "-t", "180", "-vn", "-ac", "1", "-ar", "16000", wav], { windowsHide: true, signal, timeout: 15000 });
    const { stdout } = await run(whisper, ["-m", model, "-np", "-nt", "-l", locale === "en" ? "en" : "zh",
      "-f", wav], { windowsHide: true, signal, timeout: 90000 });
    return stdout.trim();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
