import { t } from "../i18n";

export function RunStatusIcon({ running, attention }: { running: boolean; attention: boolean }) {
  const label = t(running ? "进行中" : "未读");
  return <span data-icon-size="sm" role="img" aria-label={label} data-tip={label}
    className={running ? "sp-status-icon sp-status-icon--running" : "sp-status-icon sp-status-icon--unread"}
    data-attention={attention || undefined}>
    {running ? <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity=".22" strokeWidth="2" />
      <path d="M8 2a6 6 0 0 1 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg> : <i />}
  </span>;
}
