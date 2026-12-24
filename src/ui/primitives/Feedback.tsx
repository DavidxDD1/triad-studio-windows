import { t } from "../../i18n";
import type { ReactNode } from 'react';
import { Icon } from './Icons';

/** Keep the accessible name intact while short phrases arrive in sequence. */
export function RevealText({ parts }: { parts: readonly string[] }) {
  return <span className="s-reveal">
    {parts.map((part, i) =>
      <span key={i} style={{ animationDelay: i * 38 + 'ms' }}>{part}</span>
    )}
  </span>;
}

export function LoadingLabel({ children }: { children: ReactNode }) {
  return <span className="s-loading-label" role="status">
    <span className="s-signal" aria-hidden="true"><i /><i /><i /></span>{children}
  </span>;
}

function SkeletonLines({ compact = false }: { compact?: boolean }) {
  return <div className="s-skeleton-lines" aria-hidden="true">
    <i /><i />{!compact && <><i /><i /></>}
  </div>;
}

export function ConversationLoading({ waiting = false }: { waiting?: boolean }) {
  return <div className="s-conversation-loading">
    <LoadingLabel>{waiting ? t("等待任务记录同步") : t("正在加载对话")}</LoadingLabel>
    <SkeletonLines /><SkeletonLines compact />
  </div>;
}

export function WorkspaceLoading() {
  return <main className="sp-workspace s-workspace-loading">
    <div className="sp-left-pane" aria-hidden="true">
      <div className="s-skeleton-models"><i /><i /><i /></div>
      <div className="s-skeleton-search" />
      {Array.from({ length: 6 }, (_, i) => <SkeletonLines key={i} compact />)}
    </div>
    <div className="sp-right-pane">
      <div className="s-workspace-label">
        <svg aria-hidden="true" viewBox="0 0 331.5 270" data-icon-size="lg" fill="currentColor">
          <use href="/triad.svg#triad-mark" />
        </svg>
        <LoadingLabel>{t("正在打开工作台")}</LoadingLabel>
      </div>
    </div>
  </main>;
}

const artIcons = { search: 'search', task: 'plus', message: 'layers', error: 'warning' } as const;

interface EmptyProps {
  kind: 'search' | 'task' | 'message' | 'error';
  title: string;
  hint?: string;
  children?: ReactNode;
}

export function EmptyState({ kind, title, hint, children }: EmptyProps) {
  return <div className="s-empty-state" data-kind={kind}>
    <div className="s-empty-art" aria-hidden="true">
      <span /><span /><span>
        <Icon name={artIcons[kind]} size="lg" />
      </span>
    </div>
    <div role={kind === 'error' ? 'alert' : 'status'}>
      <p className="s-empty-title">{title}</p>
      {hint && <p className="s-empty-hint">{hint}</p>}
    </div>
    {children && <div className="s-empty-actions">{children}</div>}
  </div>;
}
