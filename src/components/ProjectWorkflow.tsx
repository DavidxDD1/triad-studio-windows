import { useEffect, useRef, useState } from "react";
import type { ProjectWorkflow, WorkflowAgent } from "../types";
import { AGENT_BRAND, AgentLogo, Icon, Modal } from "../ui";
import "./workflow.css";

const empty: ProjectWorkflow = { version: 1, steps: [], maxRounds: 3, maxDurationMinutes: 30 };
const agents: WorkflowAgent[] = ["gemini", "claude", "codex"];
const sources = { gemini: "官方 agy", claude: "Clidex · ACP", codex: "官方 CLI" };
type Answer = ProjectWorkflow | undefined | false;
type Request = { direct?: WorkflowAgent; cwd: string; initial: ProjectWorkflow; edit: boolean; resolve: (result: Answer) => void };

export function useProjectWorkflow() {
  const [request, setRequest] = useState<Request>();
  const [error, setError] = useState("");
  const alive = useRef(true);
  const pending = useRef<Request | undefined>(undefined);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; pending.current?.resolve(false); };
  }, []);
  async function configure(cwd: string, edit = false, text = ""): Promise<Answer> {
    setError("");
    const direct = text.trimStart().match(/^[@＠](gemini|claude|codex)(?![a-z0-9_-])/i)?.[1].toLowerCase() as WorkflowAgent | undefined;
    try {
      let initial = empty;
      if (cwd) {
        const res = await fetch("/api/projects/workflow?cwd=" + encodeURIComponent(cwd));
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "无法读取项目流程");
        initial = data.workflow ?? empty;
        if (data.configured && !edit && (!direct || initial.steps.some(st => st.enabled && st.agent === direct))) return;
      }
      if (!alive.current || pending.current) return false;
      return new Promise<Answer>(resolve => {
        pending.current = { cwd, initial, edit, direct, resolve };
        setRequest(pending.current);
      });
    } catch (err) {
      setError(err instanceof TypeError ? "工作台连接中断，请重新启动服务。" : (err as Error).message);
      return false;
    }
  }
  function finish(result: Answer) {
    request?.resolve(result);
    pending.current = undefined;
    setRequest(undefined);
  }
  return { configure, dialog: request && <WorkflowDialog request={request} finish={finish} />,
    workflowError: error && <p role="alert" className="sp-inline-error">{error}</p> };
}

function WorkflowDialog({ request, finish }: { request: Request; finish: (result: Answer) => void }) {
  const [draft, setDraft] = useState(request.initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const { steps, maxRounds, maxDurationMinutes } = draft;
  const enabled = steps.filter(step => step.enabled);
  const missing = request.direct && !enabled.some(st => st.agent === request.direct) ? request.direct : undefined;
  const valid = !missing && enabled.length > 0 && Number.isInteger(maxRounds) && maxRounds >= 1 && maxRounds <= 8
    && Number.isInteger(maxDurationMinutes) && maxDurationMinutes >= 5 && maxDurationMinutes <= 180;
  const update = (next: typeof steps) => setDraft({ ...draft, steps: next });
  function move(i: number, by: number) {
    const next = steps.slice();
    next.splice(i + by, 0, ...next.splice(i, 1));
    update(next);
  }
  async function save() {
    if (!valid || saving) return;
    if (!request.cwd || (!request.edit && !request.initial.steps.length)) return finish(draft);
    setSaving(true);
    try {
      const res = await fetch("/api/projects/workflow", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd: request.cwd, workflow: draft }) });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "保存失败");
      finish(undefined);
    } catch (err) { setError((err as Error).message); }
    finally { setSaving(false); }
  }
  const cancel = () => { if (!saving) finish(false); };
  return <Modal open title={request.edit ? "项目流程" : "设置项目协作流程"} onClose={cancel} className="wf-dialog"
    description="依次添加模型。同一个模型可以出现多次，关闭开关就会跳过该步。"
    footer={<><button type="button" className="sp-btn-ghost" onClick={cancel} disabled={saving}>取消</button>
      <button type="button" className="sp-btn-ink" onClick={save} disabled={!valid || saving}>
        {request.edit ? "保存流程" : "保存并发送"}</button></>}>
    <div className="wf-options">{agents.map(agent => <button type="button" key={agent} disabled={steps.length >= 16}
      aria-label={"添加 " + AGENT_BRAND[agent].name} onClick={() => update([...steps, { id: crypto.randomUUID(), agent, enabled: true }])}>
      <AgentLogo agent={agent} size="lg" monochrome={false} />
      <span>{AGENT_BRAND[agent].name}<small>{sources[agent]}</small></span><Icon name="plus" size="sm" />
    </button>)}</div>
    {!steps.length ? <div className="wf-empty"><Icon name="layers" size="lg" />选择上方模型，添加第一步</div>
      : <ol className="wf-steps">{steps.map(({ agent, enabled, id }, i) => <li key={id} data-enabled={enabled}>
          <span>{String(i + 1).padStart(2, "0")}</span><AgentLogo agent={agent} size="md" monochrome={false} />
          <strong>{AGENT_BRAND[agent].name}</strong>
          <button type="button" className="sp-icon-btn" aria-label={"上移第 " + (i+1) + " 步"} disabled={!i} onClick={() => move(i, -1)}><Icon name="arrowUp" size="sm" /></button>
          <button type="button" className="sp-icon-btn wf-down" aria-label={"下移第 " + (i+1) + " 步"} disabled={i === steps.length-1} onClick={() => move(i, 1)}><Icon name="arrowUp" size="sm" /></button>
          <input type="checkbox" role="switch" className="s-toggle" aria-label={"启用第 " + (i+1) + " 步"} checked={enabled}
            onChange={() => update(steps.map(st => st.id === id ? { ...st, enabled: !enabled } : st))} />
          <button type="button" className="sp-icon-btn" aria-label={"删除第 " + (i+1) + " 步"} onClick={() => update(steps.filter(st => st.id !== id))}><Icon name="close" size="sm" /></button>
        </li>)}</ol>}
    <div className="wf-limits">
      <label>最多轮数<input type="number" min={1} max={8} value={maxRounds || ""} onChange={e => setDraft({ ...draft, maxRounds: Number(e.target.value) })} />轮</label>
      <label>总时限<input type="number" min={5} max={180} value={maxDurationMinutes || ""} onChange={e => setDraft({ ...draft, maxDurationMinutes: Number(e.target.value) })} />分钟</label>
    </div>
    <div className="wf-note">
      {missing ? "请先启用本次点名的 " + AGENT_BRAND[missing].name + "。" : enabled.length ? enabled.some(st => st.agent === "gemini") ? "Gemini 可调整已启用的步骤，由最后一步验收。" : "按上面顺序执行，最后一步验收。不会调用 Gemini。"
        : "至少启用一个模型。"}{" "}轮数可设 1–8 轮，时限可设 5–180 分钟。<br />
      仅对新任务生效。保存到 <code>.triad/workflow.json</code>，建议随项目提交到 Git。
    </div>
    {error && <p role="alert" className="sp-inline-error">{error}</p>}
  </Modal>;
}
