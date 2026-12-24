import { useEffect, useId, useState, type ReactNode } from 'react';
import { Select } from '../primitives/Select';
import { Button, type ButtonVariant } from '../primitives/Button';
import { IconButton, FAB } from '../primitives/IconButton';
import { ActionTile } from '../primitives/ActionTile';
import { Card } from '../primitives/Card';
import { Well, Input, Textarea } from '../primitives/Well';
import { PillSelect } from '../primitives/PillSelect';
import { Tabs } from '../primitives/Tabs';
import { ListRow } from '../primitives/ListRow';
import { Avatar, CornerBadge } from '../primitives/Avatar';
import { StatusPill } from '../primitives/StatusPill';
import { Modal } from '../primitives/Modal';
import { Drawer } from '../primitives/Drawer';
import { Meter } from '../primitives/Meter';
import { Toggle } from '../primitives/Toggle';
import { Kbd, Code, Mono } from '../primitives/Kbd';
import { Icon, iconNames } from '../primitives/Icons';
import { AgentGlyph, agentNames, type Agent } from '../domain/AgentGlyph';
import { AgentNode, type AgentNodeState } from '../domain/AgentNode';
import { HandoffEdge, type HandoffEdgeState } from '../domain/HandoffEdge';
import { PhaseRail, phases, type PhaseId } from '../domain/PhaseRail';
import { TriAgentStage, type HandoffEvent, type RouteLevel } from '../domain/TriAgentStage';
import { QuotaGauge } from '../domain/QuotaGauge';
import { QuotaTriad } from '../domain/QuotaTriad';
import { RouteBadge } from '../domain/RouteBadge';
import { GuardGate } from '../domain/GuardGate';
import { SpecPreview } from '../domain/SpecPreview';
import { TaskSpecComposer, type TaskSpec } from '../domain/TaskSpecComposer';
import { ConsultComposer } from '../domain/ConsultComposer';
import { ActivityFeed } from '../domain/ActivityFeed';
import { CommandPalette } from '../domain/CommandPalette';
import '../domain/domain.css';

export const libraryGroups = [
  { label: 'Foundation', items: ['Tokens'] },
  { label: 'Primitives', items: ['Button', 'IconButton', 'FAB', 'ActionTile', 'Card', 'Well', 'Input', 'Textarea', 'PillSelect', 'Tabs', 'ListRow', 'Avatar', 'CornerBadge', 'StatusPill', 'Modal', 'Drawer', 'Meter', 'Toggle', 'Kbd', 'Code', 'Mono', 'Icons'] },
  { label: 'Studio', items: ['AgentGlyph', 'AgentNode', 'HandoffEdge', 'PhaseRail', 'TriAgentStage', 'QuotaGauge', 'QuotaTriad', 'RouteBadge', 'GuardGate', 'SpecPreview', 'TaskSpecComposer', 'ConsultComposer', 'ActivityFeed', 'CommandPalette'] },
] as const;
export type LibraryComponentId = typeof libraryGroups[number]['items'][number];
export type LibraryStoryState = 'idle' | 'active' | 'blocked' | 'empty';
export interface LibraryPageProps { initialComponent?: LibraryComponentId; initialStory?: LibraryStoryState; embedded?: boolean; className?: string }
interface StoryControls { label: string; agent: Agent; nodeState: AgentNodeState; edgeState: HandoffEdgeState; phase: PhaseId; remaining: number; guard: number; variant: ButtonVariant; route: RouteLevel; failedRounds: number }
const descriptions: Record<LibraryComponentId, string> = {
  Tokens: 'Base Web · Sep 2026 的日光白、留白、细线与精确字阶。',
  Button: '40 / 32px 胶囊按钮。钴蓝只用于当前主操作；加载时保持宽度。',
  IconButton: '32px 圆形图标按钮，始终保留可读名称。', FAB: '右上角的 32px 快捷入口，按 ⌘K / Ctrl K 打开命令面板。',
  ActionTile: '冰蓝、无边框、14px 圆角。居中图标和清晰标签，只触发操作。',
  Card: '白底、16px 圆角、1px 细线。Hero 四角有透明度 0.45 的淡点阵。',
  Well: '柔和输入井，16px 圆角，以底色组织信息。', Input: '有标签的输入井。聚焦用墨色内描边，支持提示和错误。', Textarea: '多行输入与 Input 共享标签、提示和焦点语义。',
  PillSelect: '单选胶囊。方向键切换，Home / End 到首尾。', Tabs: '2px 墨色下划线。方向键切换并同步面板。',
  ListRow: '60px 行、20px 徽标、两行文字和右对齐的等宽数字。', Avatar: '圆形身份徽标，可附带运行、完成、等待或拦截角标。', CornerBadge: '形状区分四种状态；2px 白环让角标与徽标分离。',
  StatusPill: '顶部居中的轻量反馈。4 秒收起，同时只展示一个浮动状态。', Modal: '24px 圆角与柔和遮罩，Esc 关闭，原生焦点约束与焦点恢复。', Drawer: '侧边详情面板，沿用 Modal 的焦点和关闭行为。',
  Meter: '4px 细轨道、2px 守门刻度。数值变化过渡 200ms。', Toggle: '墨色开关，原生键盘交互和清晰的开关语义。', Kbd: '轻边框的等宽快捷键提示。', Code: '等宽代码块，可复制并反馈结果。', Mono: 'JetBrains Mono / SF Mono，所有数字使用等宽字形。', Icons: '自绘 1.75px SVG 线性图标，无外部图标依赖。',
  AgentGlyph: 'Gemini 调度中枢 · Claude 只读顾问 · Codex 执行交付。', AgentNode: '32px 槽位，粗环主导、虚线等待、断环拦截、40% 透明度离线。',
  HandoffEdge: '点线空闲、实线传球、虚线回指、回传圆点、断口 ‖ 42。', PhaseRail: '接收 → 分级 → 请示 → 派单 → 执行 → 验收 → 交付。',
  TriAgentStage: 'Claude ← Gemini → Codex。线性真实拓扑，单一主导与单一传球动效。',
  QuotaGauge: '12px 等宽剩余百分比、守门刻度和 ▲ 警示，去色仍可读。', QuotaTriad: '三个额度池同卡并列，细线分隔。',
  RouteBadge: 'L0 白底细线 · L1 墨色实底 · L2 墨色描边与只读圆。', GuardGate: '退出码 42 拦截。输入 FORCE 或明确勾选后才能绕过本次守门。',
  SpecPreview: '实时等宽任务单。缺失字段整行删除线，显示完整度并支持复制。',
  TaskSpecComposer: '7 / 5 双栏与 sticky 预览。目标、目标文件、验收命令齐备后才能派单。',
  ConsultComposer: '选择咨询主题，以规划模式提交问题。',
  ActivityFeed: '每条动态完整表达 A → B · 动作 · 理由。', CommandPalette: '搜索、上下键选择、Enter 执行；⌘K / Ctrl K 切换。',
};
const sampleTask: TaskSpec = { goal: '实现 Studio 组件库', targetFiles: ['src/ui/primitives/Button.tsx', 'src/ui/domain/AgentNode.tsx'], allowed: 'src/ui/**', forbidden: 'server/**、src/App.tsx', constraints: '纯 React、TypeScript、CSS；不新增依赖。', verifyCommand: 'npx tsc --noEmit', workingDirectory: '~/Documents/triad-studio', domain: 'frontend', write: true, priority: 'normal' };
const sampleEvents: HandoffEvent[] = [
  { ts: '2026-12-12T11:40:02+08:00', jobId: '142', from: 'gemini', to: 'claude', kind: 'consult', reason: '审美定调', phase: 'consult', route: 'L2', round: 1 },
  { ts: '2026-12-12T11:58:10+08:00', jobId: '142', from: 'claude', to: 'gemini', kind: 'return', phase: 'dispatch', route: 'L2' },
  { ts: '2026-12-12T12:01:44+08:00', jobId: '142', from: 'gemini', to: 'codex', kind: 'dispatch', phase: 'execute', route: 'L1' },
];
function controlsForStory(story: LibraryStoryState): Pick<StoryControls, 'nodeState' | 'edgeState' | 'remaining' | 'phase'> {
  return { nodeState: ({ idle: 'idle', active: 'working', blocked: 'blocked', empty: 'offline' } as const)[story], edgeState: ({ idle: 'dormant', active: 'passing', blocked: 'blocked', empty: 'dormant' } as const)[story], remaining: ({ idle: 72, active: 64, blocked: 18, empty: 0 })[story], phase: ({ idle: 'intake', active: 'execute', blocked: 'dispatch', empty: 'intake' } as const)[story] };
}
interface SelectControlProps<T extends string> { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }
function SelectControl<T extends string>({ label, value, options, onChange }: SelectControlProps<T>) {
  const id = useId();
  return <div className="s-field"><label htmlFor={id} className="s-field-label">{label}</label><Select id={id} label={label} value={value} options={options.map(v => ({ value: v, label: v }))} onChange={next => onChange(next as T)} /></div>;
}

export function LibraryPage({ initialComponent = 'TriAgentStage', initialStory = 'active', embedded = false, className = '' }: LibraryPageProps) {
  const [component, setComponent] = useState<LibraryComponentId>(initialComponent);
  const [story, setStory] = useState<LibraryStoryState>(initialStory);
  const [controls, setControls] = useState<StoryControls>({ label: '创建任务', agent: 'codex', guard: 20, variant: 'primary', route: 'L1', failedRounds: 2, ...controlsForStory(initialStory) });
  const [search, setSearch] = useState('');
  const [grid, setGrid] = useState(false);
  const [grayscale, setGrayscale] = useState(false);
  const [reduced, setReduced] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true');
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [events, setEvents] = useState<string[]>([]);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  // Restore the host's attributes on unmount; opening Lab never persists a preference.
  useEffect(() => {
    const root = document.documentElement; const previous = root.getAttribute('data-reduced-motion');
    root.setAttribute('data-reduced-motion', String(reduced));
    return () => { if (previous === null) root.removeAttribute('data-reduced-motion'); else root.setAttribute('data-reduced-motion', previous); };
  }, [reduced]);
  useEffect(() => {
    const root = document.documentElement; const previous = root.getAttribute('data-theme');
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    return () => { if (previous === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', previous); };
  }, [dark]);
  function report(text: string) { setEvents(previous => [text, ...previous].slice(0, 5)); setToast(previous => ({ id: (previous?.id ?? 0) + 1, text })); }
  function select(next: LibraryComponentId) { setComponent(next); setEvents([]); }
  function update<K extends keyof StoryControls>(key: K, value: StoryControls[K]) { setControls(previous => ({ ...previous, [key]: value })); }
  function changeStory(next: LibraryStoryState) { setStory(next); setControls(previous => ({ ...previous, ...controlsForStory(next) })); }
  const isQuota = ['QuotaGauge', 'QuotaTriad', 'Meter', 'GuardGate', 'ConsultComposer', 'AgentNode', 'TriAgentStage'].includes(component);
  const isAgent = ['AgentGlyph', 'AgentNode', 'QuotaGauge', 'Avatar'].includes(component);
  const filteredGroups = libraryGroups.map(group => ({ ...group, items: group.items.filter(item => item.toLowerCase().includes(search.toLowerCase())) }));
  const commands = [
    { id: 'dispatch', label: '派单 Codex', description: '打开结构化任务单', keywords: 'task codex', onSelect: () => select('TaskSpecComposer') },
    { id: 'consult', label: '请示 Claude', description: '发起只读咨询', keywords: 'plan claude', onSelect: () => select('ConsultComposer') },
    ...libraryGroups.flatMap(group => group.items.map(item => ({ id: item, label: `跳转组件 · ${item}`, keywords: item, onSelect: () => select(item) }))),
  ];
  return <div className={`s-ui s-library ${className}`} data-grayscale={grayscale}>
    <header className="s-lab-header"><div className="s-lab-brand"><Icon name="grid" size="lg" /><div><h1 className="s-h3">Studio / Library</h1><p className="s-caption">Base Web · September 2026</p></div></div><div className="s-lab-controls">
      <Toggle label="8px 网格" checked={grid} onChange={setGrid} /><Toggle label="黑白测试" checked={grayscale} onChange={setGrayscale} /><Toggle label="减弱动效" checked={reduced} onChange={setReduced} />
      <IconButton label={dark ? '切换浅色主题' : '切换深色主题'} onClick={() => setDark(value => !value)}><Icon name={dark ? 'sun' : 'moon'} size="md" /></IconButton>{!embedded && <FAB fixed={false} onClick={() => setPaletteOpen(true)} />}
    </div></header>
    <div className="s-lab-layout">
      <nav className="s-lab-tree" aria-label="组件树"><div className="s-lab-tree-search"><Input label="查找组件" type="search" placeholder="Search components" value={search} onChange={event => setSearch(event.target.value)} /></div>
        {filteredGroups.map(group => group.items.length > 0 && <section className="s-lab-tree-group" key={group.label}><h2 className="s-caption">{group.label}</h2><ul className="s-lab-tree-list">{group.items.map(item => <li key={item}><button type="button" className="s-lab-tree-item" aria-current={component === item ? 'true' : undefined} onClick={() => select(item)}><span className="s-lab-tree-marker" aria-hidden="true" />{item}</button></li>)}</ul></section>)}
        {filteredGroups.every(group => !group.items.length) && <p className="s-empty">没有匹配的组件。</p>}
      </nav>
      <section className="s-lab-main" aria-label="组件画布"><header className="s-lab-canvas-header"><div><p className="s-caption s-tertiary">Component workbench</p><h2 className="s-h2">{component}</h2><p className="s-caption s-muted">{libraryGroups.find(group => (group.items as readonly string[]).includes(component))?.label} / {String(libraryGroups.flatMap(group => [...group.items]).indexOf(component) + 1).padStart(2, '0')}</p></div><span className="s-lab-story-tag s-mono">{story}</span></header>
        <div className="s-lab-canvas" data-grid={grid}><div className="s-lab-canvas-content"><CanvasStory key={`${component}-${story}`} component={component} story={story} controls={controls} report={report} /></div></div>
        <section className="s-lab-note" aria-label="组件约定"><h3 className="s-caption">Behavior & anatomy</h3><p>{descriptions[component]}</p><div className="s-inline s-caption s-muted"><span>形状表达语义</span><span>键盘可操作</span><span>明暗主题</span><span>减少动态效果</span></div></section>
      </section>
      <aside className="s-lab-inspector" aria-label="交互属性面板"><h2 className="s-h3">状态与属性</h2>
        <div className="s-field"><span className="s-field-label">Story</span><PillSelect label="Story 状态" value={story} onChange={changeStory} options={(['idle', 'active', 'blocked', 'empty'] as const).map(value => ({ value, label: value }))} /></div>
        <Input label="标签 / 文案" value={controls.label} onChange={event => update('label', event.target.value)} />
        {isAgent && <SelectControl label="Agent" value={controls.agent} options={['gemini', 'claude', 'codex']} onChange={value => update('agent', value)} />}
        {['AgentNode', 'TriAgentStage'].includes(component) && <SelectControl label="节点状态" value={controls.nodeState} options={['idle', 'working', 'thinking', 'lead', 'waiting', 'blocked', 'offline']} onChange={value => update('nodeState', value)} />}
        {['HandoffEdge', 'TriAgentStage'].includes(component) && <SelectControl label="连线状态" value={controls.edgeState} options={['dormant', 'passing', 'awaiting', 'returned', 'blocked']} onChange={value => update('edgeState', value)} />}
        {['PhaseRail', 'TriAgentStage'].includes(component) && <SelectControl label="当前阶段" value={controls.phase} options={phases.map(phase => phase.id)} onChange={value => update('phase', value)} />}
        {component === 'Button' && <SelectControl label="按钮样式" value={controls.variant} options={['primary', 'ink', 'ghost', 'quiet']} onChange={value => update('variant', value)} />}
        {component === 'RouteBadge' && <SelectControl label="任务分级" value={controls.route} options={['L0', 'L1', 'L2']} onChange={value => update('route', value)} />}
        {isQuota && <><label className="s-field"><span className="s-field-label">剩余额度 <Mono>{controls.remaining}%</Mono></span><input type="range" min="0" max="100" value={controls.remaining} onChange={event => update('remaining', Number(event.target.value))} /></label><Input label="守门阈值 %" type="number" min={0} max={100} value={controls.guard} onChange={event => update('guard', Math.max(0, Math.min(100, Number(event.target.value))))} /></>}
        {component === 'ConsultComposer' && <Input label="关联任务失败轮数" type="number" min={0} max={9} value={controls.failedRounds} onChange={event => update('failedRounds', Math.max(0, Number(event.target.value)))} />}
        <section className="s-lab-props"><h3 className="s-caption">Live props</h3><pre className="s-mono">{JSON.stringify({ component, story, ...(isAgent ? { agent: controls.agent } : {}), ...(isQuota ? { remaining: controls.remaining, guard: controls.guard } : {}), grayscale, reducedMotion: reduced, theme: dark ? 'dark' : 'light' }, null, 2)}</pre></section>
        <section className="s-lab-events"><h3 className="s-caption">交互记录</h3>{events.length ? events.map((event, index) => <p key={`${event}-${index}`}>{event}</p>) : <p>操作画布中的组件以查看反馈。</p>}</section>
      </aside>
    </div>
    {!embedded && <CommandPalette commands={commands} open={paletteOpen} onOpenChange={setPaletteOpen} />}
    {toast && <StatusPill key={toast.id}>{toast.text}</StatusPill>}
  </div>;
}

interface CanvasStoryProps { component: LibraryComponentId; story: LibraryStoryState; controls: StoryControls; report: (message: string) => void }
function CanvasStory({ component, story, controls: c, report }: CanvasStoryProps) {
  const empty = story === 'empty'; const blocked = story === 'blocked'; const active = story === 'active';
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState('all');
  const [checked, setChecked] = useState(active);
  const [text, setText] = useState(empty ? '' : 'Studio 组件库');
  const [loading, setLoading] = useState(false);
  const badgeState = blocked ? 'blocked' : active ? 'running' : empty ? 'waiting' : 'complete';
  const label = c.label.trim() || '创建任务';
  const action = () => report(`${component} · 已触发`);
  const quota = { remaining: c.remaining, guard: c.guard, resetLabel: '3h12m' };
  const demoSubmit = () => { report('演示提交已接收'); };
  const center = (children: ReactNode) => <div className="s-lab-demo-center">{children}</div>;
  switch (component) {
    case 'Tokens': return <div className="s-stack"><div className="s-lab-token-grid">{[['canvas', '#ffffff'], ['well-2', '#fafafa'], ['well', '#f4f5f7'], ['line', '#eceef2'], ['ice', '#ddeef9'], ['ink', '#1d1d22'], ['ink-2', '#636568'], ['ink-3', '#9c9e9e']].map(([name, hex]) => <div className="s-lab-token" key={name}><div className="s-lab-token-color" style={{ background: `var(--${name})` }} /><div className="s-lab-token-label"><Mono>--{name}</Mono><span className="s-caption s-muted">{hex}</span></div></div>)}</div><Card variant="hero"><div className="s-stack"><span className="s-mono">72.00%</span><h3 className="s-h2">安静、清晰、精确</h3><p className="s-small s-muted">4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48</p><Mono>JetBrains Mono / SF Mono · 03:12</Mono></div></Card><Button variant="primary" disabled={blocked} onClick={action}>Cobalt · #0000fd</Button></div>;
    case 'Button': return center(<><Button variant={c.variant} disabled={blocked || empty} loading={loading} onClick={() => { if (active) setLoading(true); else action(); }}>{empty ? '暂无操作' : label}</Button>{loading && <Button variant="ghost" size="small" onClick={() => { setLoading(false); report('加载完成'); }}>完成演示加载</Button>}<Button variant="ghost" size="small" disabled={blocked || empty} onClick={action}>次要操作 · 32px</Button></>);
    case 'IconButton': return center(<IconButton label={label} disabled={blocked || empty} onClick={action}><Icon name={empty ? 'plus' : 'sliders'} /></IconButton>);
    case 'FAB': return center(<FAB fixed={false} disabled={blocked || empty} onClick={action} />);
    case 'ActionTile': return <ActionTile icon={<Icon name="terminal" size="md" />} label={empty ? '暂无任务' : label} disabled={blocked || empty} onClick={action} />;
    case 'Card': return <Card variant={active ? 'hero' : 'default'}><div className="s-stack"><div className="s-inline"><span className="s-caption s-muted">Studio / Task overview</span><RouteBadge route={blocked ? 'L2' : 'L1'} /></div><h3 className="s-h2">{empty ? '暂无任务' : blocked ? '等待额度重置' : label}</h3><span className="s-mono">{empty ? '—' : blocked ? '18%' : '142'}</span><p className="s-small s-muted">{empty ? '创建任务后，进度会显示在这里。' : '一个清晰的目标，一次可靠的交付。'}</p></div></Card>;
    case 'Well': return <Well tone={active ? 'soft' : 'default'}><Input label={label} value={text} onChange={event => setText(event.target.value)} disabled={blocked} placeholder="输入目标" /></Well>;
    case 'Input': return <Input label={label} value={text} onChange={event => setText(event.target.value)} disabled={blocked} placeholder="输入目标" hint={active ? '编辑内容以查看输入反馈。' : undefined} />;
    case 'Textarea': return <Textarea label={label} value={text} onChange={event => setText(event.target.value)} disabled={blocked} placeholder="补充上下文与约束" rows={5} />;
    case 'PillSelect': return center(<PillSelect label="任务筛选" options={empty ? [] : [{ value: 'all', label: '全部' }, { value: 'running', label: '运行中' }, { value: 'review', label: '待验收' }]} value={choice} onChange={value => { setChoice(value); report(`筛选 · ${value}`); }} disabled={blocked} />);
    case 'Tabs': return <Tabs label="操作类型" value={choice} onChange={value => { setChoice(value); report(`切换标签 · ${value}`); }} items={empty ? [] : [{ value: 'all', label: '派单 Codex', content: <p className="s-empty">目标明确后，创建结构化任务单。</p> }, { value: 'consult', label: '请示 Claude', disabled: blocked, content: <p className="s-empty">选择理由，发起只读请示。</p> }]} />;
    case 'ListRow': return empty ? <p className="s-empty">暂无任务。创建一项任务开始。</p> : <ListRow leading={<Avatar name="Codex" status={badgeState}><AgentGlyph agent="codex" decorative size="lg" /></Avatar>} title={label} description={blocked ? '额度 18% < 20% · 退出码 42' : '任务 #142 · 执行交付'} trailing={<strong>{blocked ? '‖ 42' : '6 files'}</strong>} timestamp="03:12" onClick={action} />;
    case 'Avatar': return center(<Avatar name={empty ? '—' : agentNames[c.agent]} status={badgeState}>{!empty && <AgentGlyph agent={c.agent} size="lg" decorative />}</Avatar>);
    case 'CornerBadge': return center(<span className="s-avatar"><Icon name="file" /><CornerBadge status={badgeState} /></span>);
    case 'StatusPill': return center(<><StatusPill floating={false} duration={0} icon={<Icon name={blocked ? 'pause' : active ? 'spark' : 'check'} size="sm" />}>{empty ? '等待新动态' : blocked ? '额度预检未通过 · 42' : active ? '正在派单给 Codex' : '任务单已保存'}</StatusPill><Button variant="ghost" onClick={() => report(label)}>显示 4 秒状态反馈</Button></>);
    case 'Modal': case 'Drawer': {
      const Overlay = component === 'Modal' ? Modal : Drawer;
      return center(<><Button variant="ink" onClick={() => setOpen(true)}>打开{component === 'Modal' ? '弹窗' : '抽屉'}</Button><Overlay open={open} onClose={() => setOpen(false)} title={label} description={blocked ? '当前操作被守门拦截。' : '确认任务信息与操作范围。'} footer={<Button fullWidth variant="primary" disabled={blocked || empty} onClick={() => { setOpen(false); action(); }}>确认</Button>}><Well tone="soft">{empty ? '暂无详情。' : <div className="s-stack"><span>任务 #142 · Studio 组件库</span><Mono>scope: src/ui/**</Mono><RouteBadge route={c.route} /></div>}</Well></Overlay></>);
    }
    case 'Meter': return <Meter label="剩余额度" value={c.remaining} guard={c.guard} guardLabel={`${c.guard}% 守门`} />;
    case 'Toggle': return center(<Toggle label={empty ? '暂无设置' : label} checked={checked} disabled={blocked || empty} onChange={value => { setChecked(value); report(`开关 · ${value ? '开启' : '关闭'}`); }} />);
    case 'Kbd': return center(<div className="s-inline"><Kbd>⌘</Kbd><Kbd>K</Kbd><span className="s-caption s-muted">打开命令面板</span></div>);
    case 'Code': return <Code copyable={!blocked}>{empty ? '' : blocked ? 'exit code: 42\nquota: 18 < guard: 20' : 'npx tsc --noEmit\n# 0 errors'}</Code>;
    case 'Mono': return center(<Mono>{empty ? '—' : blocked ? 'exit 42 · remaining 18%' : '03:12 · 6 files · +214 −88'}</Mono>);
    case 'Icons': return <div className="s-lab-icon-grid">{(empty ? [] : iconNames).map(name => <div className="s-lab-icon-item" key={name}><Icon name={name} size="md" /><Mono>{name}</Mono></div>)}{empty && <p className="s-empty">暂无图标。</p>}</div>;
    case 'AgentGlyph': return center(<div className="s-inline">{(['claude', 'gemini', 'codex'] as const).map(agent => <div className="s-lab-demo-center" key={agent} style={{ opacity: empty ? .4 : 1 }}><AgentGlyph agent={agent} size="lg" /><span className="s-caption">{agentNames[agent]}</span></div>)}</div>);
    case 'AgentNode': return <AgentNode agent={c.agent} state={c.nodeState} action={active ? '正在修改 6 个文件' : undefined} elapsed={active ? '03:12' : undefined} quota={{ pct: c.remaining, guard: c.guard }} onSelect={agent => report(`选中 ${agentNames[agent]}`)} />;
    case 'HandoffEdge': return <HandoffEdge key={c.edgeState} state={c.edgeState} direction="right" label={empty ? undefined : blocked ? '额度预检' : label} />;
    case 'PhaseRail': return <PhaseRail current={empty ? null : c.phase} skipped={['consult']} elapsed={active ? '03:12' : undefined} narration={empty ? '暂无任务。' : blocked ? '额度预检未通过，等待确认。' : `${phases.find(phase => phase.id === c.phase)?.label}阶段进行中。`} />;
    case 'TriAgentStage': return <TriAgentStage events={empty || story === 'idle' ? [] : sampleEvents} nodes={{ claude: { state: empty ? 'offline' : 'idle' }, gemini: { state: c.nodeState === 'lead' ? 'waiting' : empty ? 'offline' : story === 'idle' ? 'idle' : 'lead' }, codex: { state: c.nodeState, quota: { pct: c.remaining, guard: c.guard }, action: active ? '正在修改 6 个文件' : undefined, elapsed: active ? '03:12' : undefined } }} edges={{ claude: { state: 'dormant', label: '只读请示' }, codex: { state: c.edgeState, label: empty ? '等待派单' : '派单 #142' } }} phase={empty ? null : c.phase} skippedPhases={['consult']} elapsed={active ? '03:12' : undefined} narration={blocked ? 'Codex 额度预检未通过，Gemini 等待明确确认后继续。' : empty ? '暂无任务。由 Gemini 接收目标并开始调度。' : undefined} onAgentSelect={agent => report(`选中 ${agentNames[agent]}`)} />;
    case 'QuotaGauge': return <QuotaGauge agent={c.agent} {...quota} remaining={empty ? null : c.remaining} />;
    case 'QuotaTriad': return <QuotaTriad quotas={{ gemini: { ...quota, remaining: empty ? null : 72 }, claude: { ...quota, remaining: empty ? null : c.remaining }, codex: { ...quota, remaining: empty ? null : 64 } }} />;
    case 'RouteBadge': return center(<div className="s-inline"><RouteBadge route={c.route} /><span className="s-caption s-muted">{empty ? '尚无任务' : blocked ? '等待额度确认' : label}</span></div>);
    case 'GuardGate': return center(<><QuotaGauge agent="claude" {...quota} /><Button variant="ink" onClick={() => setOpen(true)}>查看守门确认</Button><GuardGate open={open} onClose={() => setOpen(false)} {...quota} confirmation={active ? 'checkbox' : 'text'} onForce={() => report('已明确确认 --force · 演示')} /></>);
    case 'SpecPreview': return <SpecPreview fields={[{ key: 'goal', value: empty ? '' : label, required: true }, { key: 'files', value: empty ? [] : ['src/ui/**'], required: true }, { key: 'verify', value: empty || blocked ? '' : 'npx tsc --noEmit', required: true }, { key: 'write', value: true }]} />;
    case 'TaskSpecComposer': return <TaskSpecComposer defaultValue={empty || story === 'idle' ? undefined : sampleTask} quota={empty ? null : c.remaining} disabled={blocked} onSubmit={demoSubmit} />;
    case 'ConsultComposer': return <ConsultComposer defaultValue={empty || story === 'idle' ? undefined : { reason: '审美定调', question: '请审阅 Stage 的空间、层级与交接语义。', targetFiles: ['src/ui/domain/TriAgentStage.tsx'], context: '三节点保持水平拓扑，所有身份与状态须通过黑白测试。' }} failedRounds={c.failedRounds} onSubmit={() => report("只读咨询演示已提交")} />;
    case 'ActivityFeed': return <ActivityFeed events={empty ? [] : blocked ? [{ ...sampleEvents[0], kind: 'block' }] : [...sampleEvents].reverse()} onSelect={event => report(`查看任务 #${event.jobId}`)} />;
    case 'CommandPalette': return center(<><Button variant="ink" onClick={() => setOpen(true)}>打开命令面板</Button><p className="s-caption s-muted">输入关键词，使用 ↑ ↓ 和 Enter 操作。</p><CommandPalette open={open} onOpenChange={setOpen} shortcut={false} commands={empty ? [] : [{ id: 'dispatch', label: '派单 Codex', description: '创建结构化任务单', disabled: blocked, onSelect: demoSubmit }, { id: 'consult', label: '请示 Claude', description: 'plan · 只读', onSelect: action }, { id: 'library', label: '跳转组件库', keywords: 'library', onSelect: action }]} /></>);
  }
}
