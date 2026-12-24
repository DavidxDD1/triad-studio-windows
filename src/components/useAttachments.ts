import { useCallback, useEffect, useRef, useState } from "react";
import type { AttachmentRef } from "../types";
import { t, systemText } from "../i18n";

export const FILE_LIMIT = 10;
const MAX_BYTES = 20 * 1024 * 1024;

type Draft = Omit<AttachmentRef, "path"> & {
  progress: number;
  error?: string;
  saved?: AttachmentRef;
};

// Keep binary data out of React state. Limit simultaneous base64 conversions to two.
function upload(file: File, durationSeconds: number | undefined, update: (patch: Partial<Draft>) => void, done: () => void) {
  const reader = new FileReader();
  const xhr = new XMLHttpRequest();
  const fail = (error = t("上传失败")) => { update({ error }); done(); };
  reader.onerror = () => fail(t("无法读取文件"));
  reader.onload = () => {
    xhr.open("POST", "/api/attachments");
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.responseType = "json";
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) update({ progress: Math.min(99, Math.round(100 * e.loaded / e.total)) });
    };
    xhr.onerror = xhr.ontimeout = () => fail();
    xhr.timeout = 120000;
    xhr.onload = () => {
      if (xhr.status !== 200 || !xhr.response?.ok || !xhr.response.attachment) {
        fail(systemText(xhr.response?.error || "") || t("上传失败"));
        return;
      }
      update({ saved: xhr.response.attachment, progress: 100 });
      done();
    };
    xhr.send(JSON.stringify({ name: file.name, mimeType: file.type, durationSeconds,
      dataBase64: String(reader.result).split(",")[1] }));
  };
  reader.readAsDataURL(file);
  return () => { reader.abort(); xhr.abort(); };
}

export function useAttachments() {
  const [items, setItems] = useState<Draft[]>([]);
  const [notice, setNotice] = useState("");
  const jobs = useRef(new Map<string, { url: string; file?: File; abort?: () => void }>());
  const clear = useCallback(() => {
    jobs.current.forEach(job => { job.abort?.(); URL.revokeObjectURL(job.url); });
    jobs.current.clear();
  }, []);
  useEffect(() => clear, [clear]);

  function add(files: File[], durationSeconds?: number, message = "", reserve = 0) {
    const drafts: Draft[] = [];
    for (const file of files) {
      if (jobs.current.size >= FILE_LIMIT - reserve) { message = t("最多添加 10 个附件"); break; }
      if (file.size > MAX_BYTES) { message = t("单个附件不能超过 20MB"); continue; }
      const id = crypto.randomUUID();
      const url = URL.createObjectURL(file);
      jobs.current.set(id, { file, url });
      drafts.push({ id, url, durationSeconds, progress: 0, name: file.name, size: file.size, mimeType: file.type,
        kind: file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "audio" : "file" });
    }
    setNotice(message);
    setItems(current => [...current, ...drafts]);
  }

  useEffect(() => {
    let slots = 2 - [...jobs.current.values()].filter(job => job.abort).length;
    for (const draft of items) {
      if (!slots) break;
      const job = jobs.current.get(draft.id);
      if (!job?.file || job.abort) continue;
      slots--;
      const file = job.file;
      delete job.file;
      job.abort = upload(file, draft.durationSeconds, patch => {
        setItems(current => current.map(item => item.id === draft.id ? { ...item, ...patch } : item));
      }, () => { delete job.abort; });
    }
  }, [items]);

  function remove(id: string) {
    const job = jobs.current.get(id);
    if (!job) return;
    job.abort?.();
    URL.revokeObjectURL(job.url);
    jobs.current.delete(id);
    setItems(current => current.filter(item => item.id !== id));
    setNotice("");
  }

  function reset() { clear(); setItems([]); setNotice(""); }
  return { items, add, remove, reset, notice, setNotice };
}
