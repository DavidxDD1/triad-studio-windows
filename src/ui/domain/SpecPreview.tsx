import { t, type Message } from "../../i18n";
import { useId, useState, type ReactNode } from 'react';
import { Card } from '../primitives/Card';
import { Meter } from '../primitives/Meter';
import { Code } from '../primitives/Kbd';
import './domain.css';

export type SpecValue = string | number | boolean | readonly string[] | null | undefined;
export interface SpecPreviewField { key: string; value: SpecValue; required?: boolean }
export interface SpecPreviewProps { fields: readonly SpecPreviewField[]; title?: string; mode?: ReactNode; children?: ReactNode; className?: string }
export function isSpecValuePresent(value: SpecValue): boolean { return value !== null && value !== undefined && (typeof value === 'string' ? value.trim().length > 0 : Array.isArray(value) ? value.some(item => item.trim().length > 0) : true); }
export function serializeSpec(fields: readonly SpecPreviewField[]): string { return fields.map(field => `${field.key}: ${isSpecValuePresent(field.value) ? JSON.stringify(field.value) : '—'}`).join('\n'); }
const fieldLabels: Record<string, Message> = {
  goal: '目标', files: '目标文件', allow: '允许修改', forbid: '禁止修改', constraints: '约束',
  verify: '验收命令', cwd: '工作目录', domain: '领域', write: '允许写入', priority: '优先级',
  reason: '请示理由', question: '请示问题', context: '补充上下文', mode: '模式'
};

function previewValue({ key, value, required }: SpecPreviewField) {
  if (!isSpecValuePresent(value)) return required ? t('必填') : t('可选');
  if (typeof value === 'boolean') return value ? t('是') : t('否');
  if (key === 'priority') return value === 'high' ? t('优先') : t('常规');
  if (key === 'mode' && value === 'plan') return t('规划模式');
  return Array.isArray(value) ? value.join(', ') : String(value);
}

export function SpecPreview({ fields, title = t("任务单预览"), mode, children, className = '' }: SpecPreviewProps) {
  const copyId = useId();
  const [copyOpen, setCopyOpen] = useState(false);
  const filled = fields.filter(field => isSpecValuePresent(field.value)).length;
  return <Card className={`s-spec-preview s-stack ${className}`}>
    <div className="s-preview-header"><h3 className="s-h3">{title}</h3>{mode}</div>
    <div className="s-spec-lines" aria-label={t("实时任务单预览")}>
      {fields.map(field => <div key={field.key} className={isSpecValuePresent(field.value) ? 's-spec-line' : 's-spec-line s-spec-line--missing'}>
        <span>{Object.hasOwn(fieldLabels, field.key) ? t(fieldLabels[field.key]) : field.key}</span>
        <span>{previewValue(field)}</span>
      </div>)}
    </div>
    <div className="s-preview-copy">
      <button type="button" className="cs-text-button" aria-expanded={copyOpen} aria-controls={copyId}
        onClick={event => { event.currentTarget.focus({ preventScroll: true }); setCopyOpen(!copyOpen); }}>{t("复制任务单")}</button>
      <div className="sp-collapse" id={copyId} data-open={copyOpen} inert={!copyOpen}><div><Code>{serializeSpec(fields)}</Code></div></div>
    </div>
    <div className="s-preview-completeness"><div className="s-preview-header s-caption"><span>{t("完整度")}</span><span className="s-mono">{filled}/{fields.length}</span></div><Meter label={t("任务单完整度")} value={filled} max={fields.length || 1} /></div>
    {children}
  </Card>;
}
