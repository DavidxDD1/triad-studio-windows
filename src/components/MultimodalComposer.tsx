import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import type { AttachmentRef } from "../types";
import { Icon, AgentLogo } from "../ui";
import { Attachment, fileTime } from "../ui/domain/Attachment";
import { ActionMenu } from "../ui/primitives/ActionMenu";
import { useAttachments } from "./useAttachments";
import { useVoiceInput } from "./useVoiceInput";

interface Props {
  pane: RefObject<HTMLElement | null>;
  autoFocus?: boolean;
  disabled: boolean;
  busy: boolean;
  stopping: boolean;
  onStop: () => void;
  canStop: boolean;
  onSend: (text: string, attachments: AttachmentRef[]) => Promise<boolean>;
}

export function MultimodalComposer({ pane, autoFocus, disabled, busy, stopping, onStop, canStop, onSend }: Props) {
  const [draft, setDraft] = useState("");
  const files = useAttachments();
  const target = draft.trimStart().match(/^[@＠](gemini|claude|codex)(?![a-z0-9_-])/i)?.[1].toLowerCase() as "codex" | "claude" | "gemini" | undefined;
  const [includeAudio, setIncludeAudio] = useState(false);
  const voice = useVoiceInput(files, includeAudio, text => { setDraft(prev => prev + text); textarea.current?.focus({ preventScroll: true }); }, disabled || busy);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const recording = voice.phase !== "idle";
  const { final, interim } = voice.transcript;
  const value = draft + final + interim;
  const sendable = (!target || !!draft.trim().slice(target.length+1) || files.items.length > 0) && !disabled && !busy && !recording && (!!draft.trim() || files.items.length > 0)
    && files.items.every(item => item.saved);
  const micLabel = recording ? t("结束录音") : t("语音输入");
  const sendLabel = t("发送");

  useLayoutEffect(() => {
    const input = textarea.current!;
    if (!CSS.supports("field-sizing", "content")) {
      input.style.height = "auto";
      input.style.height = input.scrollHeight + "px";
    }
    if (recording) input.scrollTop = input.scrollHeight;
    if (overlay.current) overlay.current.scrollTop = input.scrollTop;
  }, [value, recording]);

  function choose(accept: string) {
    const input = picker.current!;
    input.accept = accept;
    input.click();
  }
  function add(filesToAdd: File[]) {
    if (!disabled && !busy) files.add(filesToAdd, undefined, "", recording && includeAudio ? 1 : 0);
  }

  const dropFiles = useEffectEvent((incoming: File[]) => add(incoming));
  const pickFiles = useEffectEvent(() => choose(""));
  useEffect(() => {
    const root = pane.current!;
    const events = new AbortController();
    const options = { signal: events.signal };
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const clear = () => setDragging(false);
    root.addEventListener("dragenter", e => {
      if (hasFiles(e)) { e.preventDefault(); setDragging(!disabled && !busy); }
    }, options);
    root.addEventListener("dragover", e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = disabled || busy ? "none" : "copy";
      setDragging(!disabled && !busy);
    }, options);
    root.addEventListener("dragleave", e => { if (!root.contains(e.relatedTarget as Node | null)) clear(); }, options);
    root.addEventListener("drop", e => {
      clear();
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      dropFiles(Array.from(e.dataTransfer.files));
    }, options);
    window.addEventListener("dragend", clear, options);
    window.addEventListener("blur", clear, options);
    if (!disabled && !busy) {
      document.addEventListener("paste", e => {
        if (document.querySelector("dialog[open]") || (e.target !== document.body && !root.contains(e.target as Node))) return;
        const images = Array.from(e.clipboardData?.files ?? []).filter(file => file.type.startsWith("image/"));
        if (images.length) { e.preventDefault(); dropFiles(images); }
      }, options);
      window.addEventListener("keydown", e => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "u" && !e.repeat && !document.querySelector("dialog[open]")) {
          e.preventDefault();
          pickFiles();
        }
      }, options);
    }
    return () => events.abort();
  }, [pane, disabled, busy]);

  async function send() {
    if (!sendable) return;
    const sent = await onSend(draft.trim(), files.items.flatMap(item => item.saved ?? []));
    if (sent) {
      setDraft("");
      files.reset();
    }
    textarea.current?.focus({ preventScroll: true });
  }

  return <>
    {dragging && pane.current && createPortal(<div role="status" className="sp-drop-zone">{t("松开以添加")}</div>, pane.current)}
    <form className="sp-intervention-bar" aria-label="统一对话" aria-busy={busy}
      onSubmit={event => { event.preventDefault(); void send(); }}>
      <input ref={picker} type="file" multiple hidden onChange={e => {
        add(Array.from(e.target.files ?? []));
        e.target.value = "";
      }} />
      {files.items.length > 0 && <div className="sp-previews">
        {files.items.map(file => <Attachment key={file.id} file={file} remove={busy ? undefined : () => files.remove(file.id)}
          progress={file.saved ? undefined : file.progress} error={file.error} />)}
      </div>}
      {files.notice && <p role="status" className="sp-inline-error">{files.notice}</p>}
      <div className="sp-draft">
        <textarea autoFocus={autoFocus} ref={textarea} value={value} readOnly={recording || busy} disabled={disabled} rows={1}
          data-interim={!!interim} aria-label="输入消息"
          placeholder={canStop ? "补充需求、暂停、跳过 Claude 或让 Codex 修复…" : "输入消息，或用 @模型 单独提问…"}
          onChange={event => setDraft(event.target.value)}
          onScroll={event => { if (overlay.current) overlay.current.scrollTop = event.currentTarget.scrollTop; }}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              void send();
            }
          }} />
        {interim && <div ref={overlay} aria-hidden="true" className="sp-transcript">{draft}{final}<span>{interim}</span></div>}
      </div>
      <div className="sp-composer-tools">
        {recording ? <>
          <span className="sp-rec-time"><i />{fileTime(voice.seconds)}</span>
          {voice.phase === "recording" ? <div ref={voice.wave} className="sp-waveform" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => <i key={i} />)}
          </div> : <span className="sp-voice-wait" role="status">
            {voice.phase === "requesting" ? t("正在请求麦克风权限") : t("正在完成转写")}
          </span>}
        </> : <><ActionMenu icon="plus" label={t("添加附件")} tip={t("添加附件") + " Ctrl+U"} disabled={disabled || busy}
          items={[{ icon: "file", label: t("文件"), run: () => choose("") },
            { icon: "image", label: t("图片"), run: () => choose("image/*") },
            { icon: "audio", label: t("音频"), run: () => choose("audio/*") },
            { icon: "mic", label: t("附带原音频"), checked: includeAudio, run: () => setIncludeAudio(!includeAudio) }]} />
          <span className="sp-composer-model">
            {target ? <AgentLogo agent={target} size="sm" /> : <Icon name="layers" size="sm" />}
            <select className="wf-target" aria-label="选择对话模型" value={target ?? ""} disabled={busy || disabled}
              onChange={e => {
                const name = e.target.value;
                setDraft((name ? "@" + name + " " : "") + draft.trimStart().replace(/^[@＠](gemini|claude|codex)(?![a-z0-9_-])\s*/i, ""));
                textarea.current?.focus();
              }}>
              <option value="">项目流程</option><option value="gemini">@Gemini</option>
              <option value="claude">@Claude</option><option value="codex">@Codex</option>
            </select>
          </span>
        </>}
        {recording && <button type="button" className="sp-icon-btn sp-voice-cancel" onClick={voice.cancel}
          aria-label={t("取消录音")} data-tip={t("取消录音") + " · Esc"}><Icon name="close" /></button>}
        <button type="button" className="sp-icon-btn sp-mic" onClick={voice.toggle}
          aria-label={micLabel} data-tip={recording ? micLabel : (voice.local ? t("本机听写") : t("浏览器听写")) + " · Ctrl+Shift+Space"} aria-pressed={recording}
          disabled={(!recording && (disabled || busy || voice.local === null)) || (recording && voice.phase !== "recording")}>
          <Icon name={recording ? "check" : "mic"} />
        </button>
        {!recording && canStop && <button type="button" className="sp-icon-btn sp-task-stop" disabled={stopping} onClick={onStop}
          aria-label={t("停止任务 (⌘.)")} data-tip="停止任务 · Ctrl+."><Icon name="stop" size="sm" /></button>}
        {!recording && <button className="sp-composer-action" type="submit" disabled={!sendable} aria-label={sendLabel} data-tip={sendLabel}>
          <Icon name="arrowUp" />
        </button>}
      </div>
    </form>
  </>;
}
