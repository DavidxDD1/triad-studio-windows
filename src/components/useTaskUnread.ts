import { useEffect, useLayoutEffect, useState } from "react";
import type { LedgerEntry } from "../types";

const key = "studio-task-read-v1";
type Stamps = Record<string, string>;

function load(): Stamps | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* Keep session-only markers when storage is unavailable. */ }
  return null;
}

// A resumed job can reuse both its ID and its start time. The result's
// duration distinguishes turns even when one finishes while the page is closed.
function stamp(entry: LedgerEntry) {
  return [entry.timestamp, entry.status, entry.durationMs ?? ""].join("/");
}
function terminal(entry: LedgerEntry) {
  return entry.status === "completed" || entry.status === "failed" || entry.status === "blocked";
}

export function useTaskUnread(entries?: LedgerEntry[]) {
  const [seen, setSeen] = useState(load);

  function save(next: Stamps) {
    setSeen(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Session only. */ }
  }
  useLayoutEffect(() => {
    if (!entries) return;
    // Baseline only the first real snapshot. Later arrivals stay unread until opened.
    const stored = load() ?? seen;
    const next = { ...stored };
    let changed = !stored;
    for (const entry of entries) {
      if ((!stored || !terminal(entry) || (entry.legacyReadStamp && next[entry.id] === entry.legacyReadStamp)) && next[entry.id] !== stamp(entry)) {
        next[entry.id] = stamp(entry);
        changed = true;
      }
    }
    if (changed) save(next);
  }, [entries, seen]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key) setSeen(current => load() ?? current);
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function unread(entry: LedgerEntry) {
    return !!seen && terminal(entry) && seen[entry.id] !== stamp(entry);
  }
  function markRead(entry: LedgerEntry) {
    if (terminal(entry)) save({ ...(load() ?? seen), [entry.id]: stamp(entry) });
  }
  return { unread, markRead };
}
