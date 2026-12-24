import { t } from "../../i18n";
import { useState } from 'react';
import { ActionTile } from '../primitives/ActionTile';
import { Button } from '../primitives/Button';
import { Icon, type IconName } from '../primitives/Icons';
import { Input, Textarea } from '../primitives/Well';
import { SpecPreview } from './SpecPreview';
import { TargetFilesField } from './TaskSpecComposer';
import type { ConsultReason } from './TriAgentStage';
import { AgentLogo } from '../brand/AgentLogo';
import './domain.css';

export interface ConsultSpec { reason: ConsultReason | null; question: string; context: string; targetFiles: string[]; workingDirectory: string; mode: 'plan'; write: false }
export interface ConsultComposerProps { defaultValue?: Partial<Omit<ConsultSpec, 'mode' | 'write'>>; failedRounds?: number; onSubmit: (spec: ConsultSpec) => void | Promise<void>; onChange?: (spec: ConsultSpec) => void; disabled?: boolean; className?: string }
export const consultReasons: readonly { value: ConsultReason; icon: IconName }[] = [{ value: '审美定调', icon: 'spark' }, { value: '关键架构', icon: 'layers' }, { value: '卡壳·2轮', icon: 'refresh' }, { value: '用户点名', icon: 'command' }];
export function ConsultComposer({ defaultValue, failedRounds = 0, onSubmit, onChange, disabled = false, className = '' }: ConsultComposerProps) {
  const [spec, setSpec] = useState<ConsultSpec>(() => ({ question: '', context: '', targetFiles: [], workingDirectory: '', reason: null, ...defaultValue, mode: 'plan', write: false }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const reasonEligible = spec.reason !== '卡壳·2轮' || failedRounds >= 2;
  const valid = Boolean(spec.question.trim() && spec.reason && reasonEligible);
  const missing = !spec.reason ? t("请选择请示理由") : !reasonEligible ? t("卡壳请示需要关联任务已失败 2 轮") : !spec.question.trim() ? t("请填写请示问题") : t("只读请示不会修改文件。");
  function update<K extends Exclude<keyof ConsultSpec, 'mode' | 'write'>>(key: K, value: ConsultSpec[K]) { const next = { ...spec, [key]: value }; setSpec(next); onChange?.(next); setMessage(''); }
  async function submit() {
    if (!valid || busy || disabled) return;
    setBusy(true); setMessage(''); setFailed(false);
    const snapshot: ConsultSpec = { ...spec, targetFiles: [...spec.targetFiles], question: spec.question.trim(), mode: 'plan', write: false };
    try {
      await onSubmit(snapshot); setMessage(t("只读请示已提交。"));
    } catch (cause) { setFailed(true); setMessage(cause instanceof Error ? cause.message : t("请示失败，请重试。")); }
    finally { setBusy(false); }
  }
  return <form noValidate className={`s-ui s-composer ${className}`} aria-label={t("向 Claude 请示")} onSubmit={event => { event.preventDefault(); void submit(); }}>
      <fieldset className="s-composer-form s-stack" disabled={disabled || busy}><legend className="s-sr-only">{t("只读请示")}</legend>
        <div className="s-field"><span className="s-field-label">{t("请示理由 · 四选一")}</span><div role="radiogroup" aria-label={t("请示理由")} className="s-consult-reasons">{consultReasons.map(reason => {
          const unavailable = reason.value === '卡壳·2轮' && failedRounds < 2;
          const selectable = consultReasons.filter(item => item.value !== '卡壳·2轮' || failedRounds >= 2);
          const focusValue = selectable.some(item => item.value === spec.reason) ? spec.reason : selectable[0].value;
          return <ActionTile key={reason.value} icon={<Icon name={reason.icon} size="md" />} label={t(reason.value)} role="radio" aria-checked={spec.reason === reason.value} tabIndex={focusValue === reason.value ? 0 : -1} disabled={unavailable} description={unavailable ? t("已失败 {n}/2 轮", { n: failedRounds }) : undefined} className="s-consult-reason" onClick={() => update('reason', reason.value)} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault(); const index = selectable.findIndex(item => item.value === reason.value);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? selectable.length - 1 : (index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + selectable.length) % selectable.length;
            update('reason', selectable[next].value); event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')[next]?.focus();
          }} />;
        })}</div></div>
        <Textarea label={t("请示问题")} required value={spec.question} placeholder={t("需要 Claude 帮你判断什么？")} onChange={event => update('question', event.target.value)} />
        <Textarea label={t("上下文与已尝试方案")} value={spec.context} rows={4} onChange={event => update('context', event.target.value)} placeholder={t("补充判断所需的信息与边界")} />
        <TargetFilesField value={spec.targetFiles} onChange={files => update('targetFiles', files)} disabled={disabled || busy} />
        <Input label={t("工作目录")} mono value={spec.workingDirectory} onChange={event => update('workingDirectory', event.target.value)} placeholder="/path/to/project" />
        <div className="s-locked-mode"><Icon name="lock" size="sm" /><span className="s-mono">{t("plan · 只读")}</span><span className="s-caption s-muted">{t("模式已锁定")}</span></div>
      </fieldset>
      <SpecPreview title={t("请示单预览")} mode={<span className="s-preview-agent"><AgentLogo agent="claude" size="sm" />Claude</span>} fields={[{ key: 'reason', value: spec.reason ? t(spec.reason) : null, required: true }, { key: 'question', value: spec.question, required: true }, { key: 'context', value: spec.context }, { key: 'files', value: spec.targetFiles }, { key: 'cwd', value: spec.workingDirectory }, { key: 'mode', value: 'plan' }, { key: 'write', value: false }]}>
        <p className="s-caption s-muted">{missing}</p>
        <Button type="submit" variant="primary" fullWidth disabled={disabled || !valid} loading={busy}>{t("预检并请示 Claude")}</Button>
        {message && <p className="s-small" role={failed ? 'alert' : 'status'}>{message}</p>}
      </SpecPreview>
  </form>;
}
