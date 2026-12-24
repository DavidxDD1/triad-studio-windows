import { t, locale } from "../i18n";
import { CountUp } from '../ui/motion/ReactBitsMotion';
import type { QuotaSnapshot } from "../types";
import { AGENT_BRAND, AgentLogo } from "../ui/brand/AgentLogo";
import type { Agent } from "../ui/domain/AgentGlyph";

interface InlineQuotaStripProps {
  quota?: QuotaSnapshot;
  refreshing: boolean;
  onRefresh: () => void;
}

interface QuotaWindow {
  label: string;
  minutes: number | null;
  value: number | null;
  resetsAt?: string | null;
}

function quotaWindow(minutes: number | null, percent?: number | null, resetsAt?: string | null): QuotaWindow {
  const label = minutes === 300 ? "5h" : minutes === 10080 ? "7d" : minutes ? t("{minutes} 分钟窗口", { minutes }) : t("总额度");
  const value = typeof percent === "number" && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : null;
  return { label, minutes, value, resetsAt };
}

function windowsFor(agent: Exclude<Agent, "claude">, quota?: QuotaSnapshot): QuotaWindow[] {
  if (agent === "codex") {
    const pool = quota?.codex;
    return [
      quotaWindow(pool?.windowMinutes ?? null, pool?.remainingPercent, pool?.resetsAt),
      quotaWindow(pool?.secondaryWindowMinutes ?? null, pool?.secondaryRemainingPercent)
    ];
  }
  const pool = quota?.[agent];
  return [
    quotaWindow(300, pool?.fiveHourRemaining, pool?.fiveHourResetsAt),
    quotaWindow(10080, pool?.weeklyRemaining, pool?.weeklyResetsAt)
  ];
}

function describeWindow(pool: QuotaWindow) {
  const reset = pool.resetsAt && new Date(pool.resetsAt);
  const time = reset && Number.isFinite(reset.getTime()) ? reset.toLocaleString(locale()) : t("未提供");
  return t("{period} 剩余 {value}", { period: pool.label, value: pool.value === null ? t("未知") : Math.round(pool.value) + "%" })
    + " · " + t("重置时间 {time}", { time });
}

const RING_SIZE = 24;
const RING_STROKE = 2;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function InlineQuotaStrip({ quota, refreshing, onRefresh }: InlineQuotaStripProps) {
  return (
    <div className="sp-quota-rings" role="group" aria-label={t("模型剩余额度")} aria-busy={refreshing}>
      {(["gemini", "claude", "codex"] as const).map(agent => {
        if (agent === "claude") {
          const value = quota?.claude?.balance;
          const amount = typeof value === "number" ? "$" + value.toFixed(2) : "—";
          const tip = ["Claude · Clidex ACP", typeof value === "number" ? "可用余额 USD " + value.toFixed(4) : "余额未知",
            quota?.claude?.error, refreshing ? t("正在刷新额度") : t("点击刷新额度")].filter(Boolean).join("\n");
          return <button key={agent} type="button" className="sp-quota-ring-btn" disabled={!quota}
            onClick={refreshing ? undefined : onRefresh} data-tip={tip} aria-label={"Claude · Clidex " + amount}>
            <span className="sp-quota-ring-wrap" aria-hidden="true"><span className="sp-quota-ring-logo"><AgentLogo agent="claude" size="sm" monochrome={false} /></span></span>
            <span className="sp-quota-ring-val">{amount}</span>
          </button>;
        }
        const pools = windowsFor(agent, quota);
        const available = pools.filter(p => p.value !== null);
        const primary = available.find(p => p.minutes === 300) ?? available.find(p => p.minutes === null)
          ?? available.sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0))[0] ?? pools[0];
        const value = primary.value;
        const pctText = value === null ? "—" : `${Math.round(value)}%`;
        const dashOffset = RING_CIRCUMFERENCE * (1 - (value ?? 0) / 100);
        const strokeColor = "var(--text-2)";
        const titleLines = [AGENT_BRAND[agent].name, describeWindow(primary),
          ...pools.filter(p => p !== primary && p.value !== null).map(describeWindow),
          quota?.[agent].error, refreshing ? t("正在刷新额度") : t("点击刷新额度")].filter(Boolean);

        return (
          <button
            key={agent}
            type="button"
            className="sp-quota-ring-btn"
            onClick={refreshing ? undefined : onRefresh}
            disabled={!quota}
            aria-disabled={refreshing || !quota}
            data-tip={titleLines.join("\n")}
            aria-label={AGENT_BRAND[agent].name + " " + t("{period} 剩余 {value}", { period: primary.label, value: pctText }) + " · " + (refreshing ? t("正在刷新额度") : t("点击刷新额度"))}
          >
            <span className="sp-quota-ring-wrap" aria-hidden="true">
              <svg
                width={RING_SIZE}
                height={RING_SIZE}
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                className="sp-quota-ring-svg"
              >
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--quota-track)"
                  strokeWidth={RING_STROKE}
                />
                {value !== null && (
                  <circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_RADIUS}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                    transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                    className="sp-quota-ring-arc"
                  />
                )}
              </svg>
              <span className="sp-quota-ring-logo">
                <AgentLogo agent={agent} size="sm" monochrome={false} />
              </span>
            </span>
            {value === null ? <span className="sp-quota-ring-val">—</span>
              : <CountUp className="sp-quota-ring-val" value={Math.round(value)} suffix="%" duration={300} />}
          </button>
        );
      })}
    </div>
  );
}
