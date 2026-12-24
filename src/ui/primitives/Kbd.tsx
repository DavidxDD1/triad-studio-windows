import { t } from "../../i18n";
import { useState, type HTMLAttributes } from 'react';
import { Button } from './Button';
import { Icon } from './Icons';
import './primitives.css';

export type KbdProps = HTMLAttributes<HTMLElement>;
export function Kbd({ className = '', ...props }: KbdProps) { return <kbd {...props} className={`s-ui s-kbd ${className}`} />; }
export type MonoProps = HTMLAttributes<HTMLSpanElement>;
export function Mono({ className = '', ...props }: MonoProps) { return <span {...props} className={`s-ui s-mono ${className}`} />; }
export interface CodeProps { children: string; copyable?: boolean; label?: string; className?: string }
export function Code({ children, copyable = true, label = t("代码"), className = '' }: CodeProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  return <div className={`s-ui s-code ${className}`}><pre aria-label={label}><code className="s-mono">{children}</code></pre>{copyable && <Button className="s-code-copy" size="small" variant="ghost" leadingIcon={<Icon name={status === 'copied' ? 'check' : 'copy'} size="sm" />} onClick={async () => {
    try { await navigator.clipboard.writeText(children); setStatus('copied'); } catch { setStatus('failed'); }
  }}>{status === 'copied' ? t("已复制") : status === 'failed' ? t("重试复制") : t("复制")}</Button>}<span className="s-sr-only" role="status">{status === 'copied' ? t("已复制到剪贴板") : status === 'failed' ? t("复制失败，请选择文本手动复制") : ''}</span></div>;
}
