import { useId, useState } from 'react';
import { Modal } from '../primitives/Modal';
import { Button } from '../primitives/Button';
import { Input, Well } from '../primitives/Well';
import { QuotaGauge } from './QuotaGauge';
import type { Agent } from './AgentGlyph';
import './domain.css';

export interface GuardGateProps { open: boolean; onClose: () => void; onForce: () => void | Promise<void>; agent?: Agent; remaining: number; guard?: number; resetLabel: string; resetAt?: string; confirmation?: 'text' | 'checkbox'; className?: string }
export function GuardGate(props: GuardGateProps) {
  // Unmount confirmation state whenever the gate closes; prior consent is never reused.
  return props.open ? <GuardGateContent {...props} /> : null;
}
function GuardGateContent({ open, onClose, onForce, agent = 'claude', remaining, guard = 20, resetLabel, resetAt, confirmation = 'text', className = '' }: GuardGateProps) {
  const [input, setInput] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checkboxId = useId();
  const ready = confirmation === 'text' ? input === 'FORCE' : confirmed;
  async function force() {
    if (!ready || busy) return;
    setBusy(true); setError('');
    try { await onForce(); onClose(); } catch (cause) { setError(cause instanceof Error ? cause.message : '继续失败，请重试。'); } finally { setBusy(false); }
  }
  return <Modal open={open} onClose={() => { if (!busy) onClose(); }} title="额度守门已拦截" description="退出码 42 表示剩余额度低于守门阈值，本次请求尚未提交。" closeOnBackdrop={false} className={`s-guard-gate ${className}`} footer={<div className="s-guard-actions"><Button variant="ghost" disabled={busy} onClick={onClose}>取消</Button><Button variant="primary" fullWidth disabled={!ready} loading={busy} onClick={force}>带 --force 继续</Button></div>}>
    <Well tone="soft"><QuotaGauge agent={agent} remaining={remaining} guard={guard} resetLabel={resetLabel} resetAt={resetAt} /></Well>
    <p className="s-small s-muted">可以等待额度重置。继续将绕过本次额度保护，并消耗剩余额度。</p>
    {confirmation === 'text' ? <Input label="输入 FORCE 确认继续" value={input} onChange={event => setInput(event.target.value)} placeholder="FORCE" autoComplete="off" spellCheck={false} mono /> : <label className="s-guard-confirm" htmlFor={checkboxId}><input id={checkboxId} type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />我已了解剩余额度，确认绕过本次守门。</label>}
    {error && <p role="alert" className="s-small">{error}</p>}
  </Modal>;
}
