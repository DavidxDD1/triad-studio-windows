import { t } from "../../i18n";
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Modal } from '../primitives/Modal';
import { Icon } from '../primitives/Icons';
import { EmptyState, LoadingLabel } from '../primitives/Feedback';
import { Kbd } from '../primitives/Kbd';
import './domain.css';

export interface CommandItem { id: string; label: string; description?: string; keywords?: string; icon?: ReactNode; shortcut?: string; disabled?: boolean; onSelect: () => void | Promise<void> }
export interface CommandPaletteProps { commands: readonly CommandItem[]; open?: boolean; onOpenChange?: (open: boolean) => void; shortcut?: boolean; className?: string }
export function CommandPalette({ commands, open, onOpenChange, shortcut = true, className = '' }: CommandPaletteProps) {
  const [localOpen, setLocalOpen] = useState(false);
  const visible = open ?? localOpen;
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  function changeOpen(next: boolean) { if (open === undefined) setLocalOpen(next); onOpenChange?.(next); setQuery(''); setActive(0); setError(''); }
  useEffect(() => {
    if (!shortcut) return;
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.repeat) {
        if (!visible && document.querySelector('dialog[open]')) return;
        event.preventDefault(); if (!busy) changeOpen(!visible);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [shortcut, visible, open, onOpenChange, busy]);
  const filtered = commands.filter(command => `${command.label} ${command.description ?? ''} ${command.keywords ?? ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const enabled = filtered.filter(command => !command.disabled);
  const selected = enabled[Math.min(active, Math.max(0, enabled.length - 1))];
  const selectedIndex = selected ? filtered.findIndex(command => command.id === selected.id) : -1;
  async function run(command: CommandItem) {
    if (busy || command.disabled) return;
    setBusy(true); setError('');
    try { await command.onSelect(); changeOpen(false); } catch (cause) { setError(cause instanceof Error ? cause.message : t("操作失败，请重试。")); } finally { setBusy(false); }
  }
  return <Modal open={visible} onClose={() => { if (!busy) changeOpen(false); }} title={t("命令面板")} initialFocusRef={inputRef} className={`s-command-palette ${className}`}>
    <div className="s-command-search"><Icon name="search" size="md" /><input ref={inputRef} role="combobox" aria-label={t("搜索命令")} aria-expanded={visible} aria-controls={`${id}-list`} aria-activedescendant={selectedIndex >= 0 ? `${id}-option-${selectedIndex}` : undefined} aria-autocomplete="list" value={query} disabled={busy} placeholder={t("搜索命令…")} onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={event => {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && enabled.length) {
        event.preventDefault(); const current = Math.min(active, enabled.length - 1);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
        setActive(next); listRef.current?.querySelector<HTMLElement>(`[data-command-id="${enabled[next].id.replace(/[^a-zA-Z0-9_-]/g, '_')}"]`)?.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter' && selected) { event.preventDefault(); void run(selected); }
    }} /><Kbd>esc</Kbd></div>
    <ul ref={listRef} id={`${id}-list`} className="s-command-list" role="listbox" aria-label={t("命令")} aria-busy={busy}>{filtered.map((command, index) => <li key={command.id} id={`${id}-option-${index}`} data-command-id={command.id.replace(/[^a-zA-Z0-9_-]/g, '_')} role="option" aria-selected={selected?.id === command.id} aria-disabled={command.disabled || busy} className="s-command-item" onMouseDown={event => event.preventDefault()} onClick={() => void run(command)}>
      <span className="s-command-icon" aria-hidden="true">{command.icon ?? <Icon name="arrowRight" size="md" />}</span><span className="s-command-label"><strong>{command.label}</strong>{command.description && <span className="s-caption s-muted">{command.description}</span>}</span>{command.shortcut && <Kbd>{command.shortcut}</Kbd>}
    </li>)}</ul>
    {!filtered.length && <EmptyState kind="search" title={t("没有匹配的命令")} hint={t("试试“派单”或“请示”。")}>
      <button type="button" className="sp-btn-ghost" onClick={() => { setQuery(''); setActive(0); inputRef.current?.focus(); }}>{t("显示全部命令")}</button>
    </EmptyState>}
    {error && <p role="alert" className="s-small">{error}</p>}
    <div className="s-command-help s-caption s-muted"><span>{t("↑ ↓ 选择 · Enter 执行")}</span><span>{busy ? <LoadingLabel>{t("执行中")}</LoadingLabel> : t("{n} 个命令", { n: filtered.length })}</span></div>
  </Modal>;
}
