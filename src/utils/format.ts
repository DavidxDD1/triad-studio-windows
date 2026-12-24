import { t, locale } from "../i18n";
export function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function formatDateTimeCompact(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatResetCountdown(iso: string | null | undefined): string {
  if (!iso) return "—";
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return iso;
  const diff = target - Date.now();
  if (diff <= 0) return "即将重置";
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h 后重置`;
  }
  return `${hours}h ${mins}m 后重置`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (typeof ms !== "number" || ms < 0) return "—";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function formatElapsed(startedAt: string, nowMs: number): string {
  const start = new Date(startedAt).getTime();
  if (Number.isNaN(start)) return "00:00";
  const sec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatDomainLabel(domain: string): string {
  const map: Record<string, string> = {
    coding: t("编码开发"),
    review: t("代码审查"),
    aesthetic: t("审美定调"),
    architecture: t("架构评审"),
    motion: t("动效剪辑"),
    stuck: t("卡壳排障"),
    explicit: t("显式请示"),
    general: t("综合协作")
  };
  return map[domain] ?? domain;
}

export function formatStatusLabel(status: string): string {
  const map: Record<string, string> = {
    queued: t("排队"),
    running: t("运行中"),
    completed: t("已完成"),
    failed: t("失败"),
    blocked: t("守门拦截"),
    cancelled: t("已取消")
  };
  return map[status] ?? status;
}

export function formatGuardLabel(state: string, warn: number, block: number): string {
  if (state === "open") return `放行 · ≥${warn}%`;
  if (state === "warn") return `降级预警 · ${block}~${warn}%`;
  if (state === "blocked") return `红线拦截 · <${block}%`;
  return "待采样";
}
