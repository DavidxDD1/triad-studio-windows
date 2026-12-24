import { t, locale } from "../../i18n";
import { useId, useState, type KeyboardEvent } from 'react';
import { Button } from '../primitives/Button';
import { Input, Textarea } from '../primitives/Well';
import { Icon } from '../primitives/Icons';
import { PillSelect } from '../primitives/PillSelect';
import { Toggle } from '../primitives/Toggle';
import { AgentLogo } from '../brand/AgentLogo';
import { SpecPreview, type SpecPreviewField } from './SpecPreview';
import './domain.css';

export interface TaskSpec { goal: string; targetFiles: string[]; allowed: string; forbidden: string; constraints: string; verifyCommand: string; workingDirectory: string; domain: string; write: boolean; priority: 'normal' | 'high' }
export const emptyTaskSpec: TaskSpec = { goal: '', targetFiles: [], allowed: '', forbidden: '', constraints: '', verifyCommand: '', workingDirectory: '', domain: '', write: true, priority: 'normal' };
export function getMissingTaskFields(spec: TaskSpec): string[] {
  return [!spec.goal.trim() && t("目标"), !spec.targetFiles.some(file => file.trim()) && t("目标文件"), !spec.verifyCommand.trim() && t("验收命令")].filter((field): field is string => Boolean(field));
}
export interface TargetFilesFieldProps { value: readonly string[]; onChange: (files: string[]) => void; disabled?: boolean }
export function TargetFilesField({ value, onChange, disabled = false }: TargetFilesFieldProps) {
  const [draft, setDraft] = useState('');
  const id = useId();
  const add = () => {
    const additions = draft.split(/[\n,，]/).map(file => file.trim()).filter(Boolean);
    if (additions.length) { onChange([...new Set([...value, ...additions])]); setDraft(''); }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); add(); } };
  return <div className="s-ui s-field"><label className="s-field-label" htmlFor={id}>{t("目标文件")}</label><div className="s-file-entry"><input id={id} className="s-input s-input--mono" placeholder="src/path/file.tsx" value={draft} disabled={disabled} onChange={event => setDraft(event.target.value)} onKeyDown={onKeyDown} aria-describedby={`${id}-hint`} /><Button size="small" variant="ghost" disabled={disabled || !draft.trim()} onClick={add} leadingIcon={<Icon name="plus" size="sm" />}>{t("添加")}</Button></div>
    {value.length > 0 && <ul className="s-file-chips" aria-label={t("目标文件列表")}>{value.map(file => <li key={file} className="s-file-chip s-mono"><span>{file}</span><button type="button" aria-label={t("移除 {file}", { file })} disabled={disabled} onClick={() => onChange(value.filter(item => item !== file))}><Icon name="close" size="sm" /></button></li>)}</ul>}
    <span id={`${id}-hint`} className="s-field-hint">{t("输入路径后按 Enter 添加；多个路径用逗号分隔。")}</span>
  </div>;
}
export interface TaskSpecComposerProps { value?: TaskSpec; defaultValue?: Partial<TaskSpec>; onChange?: (spec: TaskSpec) => void; onSubmit: (spec: TaskSpec) => void | Promise<void>; quota?: number | null; readOnly?: boolean; disabled?: boolean; className?: string }
export function TaskSpecComposer({ value, defaultValue, onChange, onSubmit, quota = null, readOnly = false, disabled = false, className = '' }: TaskSpecComposerProps) {
  const [local, setLocal] = useState<TaskSpec>(() => ({ ...emptyTaskSpec, ...defaultValue, targetFiles: [...(defaultValue?.targetFiles ?? [])] }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const spec = readOnly ? { ...(value ?? local), write: false } : value ?? local;
  const missing = getMissingTaskFields(spec);
  const hintId = useId();
  function update<K extends keyof TaskSpec>(key: K, next: TaskSpec[K]) { const updated = { ...spec, [key]: next }; if (value === undefined) setLocal(updated); onChange?.(updated); setMessage(''); }
  const fields: SpecPreviewField[] = [
    { key: 'goal', value: spec.goal, required: true }, { key: 'files', value: spec.targetFiles, required: true },
    { key: 'allow', value: spec.allowed }, { key: 'forbid', value: spec.forbidden }, { key: 'constraints', value: spec.constraints },
    { key: 'verify', value: spec.verifyCommand, required: true }, { key: 'cwd', value: spec.workingDirectory },
    { key: 'domain', value: spec.domain }, { key: 'write', value: spec.write }, { key: 'priority', value: spec.priority },
  ];
  return <form noValidate className={`s-ui s-composer ${className}`} aria-label={t("派单给 Codex")} onSubmit={async event => {
    event.preventDefault(); if (missing.length || busy || disabled) return;
    setBusy(true); setMessage(''); setFailed(false);
    try { await onSubmit({ ...spec, goal: spec.goal.trim(), targetFiles: [...new Set(spec.targetFiles.map(file => file.trim()).filter(Boolean))], verifyCommand: spec.verifyCommand.trim() }); setMessage(t("任务单已提交。")); }
    catch (cause) { setFailed(true); setMessage(cause instanceof Error ? cause.message : t("提交失败，请重试。")); }
    finally { setBusy(false); }
  }}>
    <fieldset className="s-composer-form s-stack" disabled={disabled || busy}><legend className="s-sr-only">{t("结构化任务单")}</legend>
      <Input label={t("目标")} value={spec.goal} required placeholder={t("明确要交付的结果")} onChange={event => update('goal', event.target.value)} />
      <TargetFilesField value={spec.targetFiles} onChange={files => update('targetFiles', files)} disabled={disabled || busy} />
      <div className="s-form-pair"><Textarea label={t("允许修改")} rows={2} value={spec.allowed} placeholder={t("允许修改的范围")} onChange={event => update('allowed', event.target.value)} /><Textarea label={t("禁止修改")} rows={2} value={spec.forbidden} placeholder={t("必须保留的边界")} onChange={event => update('forbidden', event.target.value)} /></div>
      <Textarea label={t("约束")} value={spec.constraints} placeholder={t("技术、设计或兼容性要求")} onChange={event => update('constraints', event.target.value)} />
      <Input label={t("验收命令")} mono required value={spec.verifyCommand} placeholder="npx tsc --noEmit" onChange={event => update('verifyCommand', event.target.value)} />
      <Input label={t("工作目录")} mono value={spec.workingDirectory} placeholder="/path/to/project" onChange={event => update('workingDirectory', event.target.value)} />
      <Input label={t("领域")} value={spec.domain} placeholder={t("例如：frontend")} onChange={event => update('domain', event.target.value)} />
      <div className="s-composer-options"><div className="s-field"><span className="s-field-label">{t("优先级")}</span><PillSelect label={t("优先级")} value={spec.priority} onChange={next => update('priority', next)} options={[{ value: 'normal', label: t("常规") }, { value: 'high', label: t("优先") }]} /></div><Toggle disabled={readOnly} label={t("允许写入")} checked={spec.write} onChange={next => update('write', next)} /></div>
    </fieldset>
    <SpecPreview fields={fields} mode={<span className="s-preview-agent"><AgentLogo agent="codex" size="sm" />Codex</span>}>
      <div className="s-inline s-caption"><AgentLogo agent="codex" size="sm" /><span>{t("额度")} {quota === null ? t("尚未读取") : `${quota}%`}</span></div>
      <p id={hintId} className="s-caption s-muted">{missing.length ? t("缺少{fields}", { fields: missing.join(locale() === "en" ? ", " : "、") }) : disabled ? t("当前不可派单") : t("必填项已齐备，可以派单。")}</p>
      <Button type="submit" variant="primary" fullWidth disabled={disabled || missing.length > 0} loading={busy} aria-describedby={hintId} trailingIcon={<Icon name="arrowRight" size="sm" />}>{t("派单给 Codex")}</Button>
      {message && <p className="s-small" role={failed ? 'alert' : 'status'}>{message}</p>}
    </SpecPreview>
  </form>;
}
