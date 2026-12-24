import { useEffect, useState } from "react";
import type { ActiveRun, LedgerEntry } from "../types";
import { Icon } from "../ui";
import { formatDomainLabel, formatDuration, formatElapsed, formatStatusLabel } from "../utils/format";

export function TaskHeader({ task }: { task: LedgerEntry | ActiveRun }) {
  const project = ("projectName" in task && task.projectName) || task.cwd.split("/").filter(Boolean).at(-1) || formatDomainLabel(task.domain);
  const status = "status" in task ? task.status : "running";
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (status !== "running") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [status]);
  const elapsed = status === "running"
    ? formatElapsed("startedAt" in task ? task.startedAt : task.timestamp, now)
    : formatDuration("durationMs" in task ? task.durationMs : null);
  return <header className="sp-stream-header">
    <span className="sp-project-label" data-tip={task.cwd}>{project}</span>
    <h1 className="sp-stream-title" data-tip={task.summary}>{task.summary}</h1>
    <span className="sp-stream-status" data-status={status}><i aria-hidden="true" />{formatStatusLabel(status)}</span>
    <span className="sp-task-duration"><Icon name="clock" size="sm" />{elapsed}</span>
  </header>;
}
