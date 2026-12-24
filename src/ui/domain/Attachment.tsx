import { useRef, useState } from "react";
import { t } from "../../i18n";
import type { AttachmentRef } from "../../types";
import { Icon } from "../primitives/Icons";

export function fileTime(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map(n => String(n).padStart(2, "0")).join(":");
}

type Preview = Pick<AttachmentRef, "name" | "url" | "kind" | "size" | "durationSeconds">;

function AudioPreview({ file }: { file: Preview }) {
  const player = useRef<HTMLAudioElement>(null);
  const [duration, setDuration] = useState(file.durationSeconds);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = failed ? t("无法播放音频") : playing ? t("暂停") : t("播放");
  return <>
    <audio ref={player} preload="metadata" src={file.url} onDurationChange={e => {
      if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
    }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
    <button type="button" aria-label={label} data-tip={label} className="sp-audio-play" onClick={() => {
      const audio = player.current!;
      if (playing) audio.pause();
      else void audio.play().catch(() => setFailed(true));
    }}><Icon name={failed ? "warning" : playing ? "pause" : "play"} size="sm" /></button>
    <span>{duration == null ? "–:–" : fileTime(duration)}</span>
  </>;
}

export function Attachment({ file, remove, progress, error }: {
  file: Preview; remove?: () => void; progress?: number; error?: string;
}) {
  const { size, name, url, kind } = file;
  const bytes = size < 1024 ? size + " B" : size < 1048576 ? Math.ceil(size / 1024) + " KB" : (size / 1048576).toFixed(1) + " MB";
  const preview = kind === "image" ? <img src={url} alt={name} /> : <span className="sp-file-name">{name}</span>;
  return <div className="sp-attachment" data-kind={kind} data-error={!!error}>
    <div className="sp-file-box" data-tip={name}>
      {kind === "file" && <Icon name="file" />}
      {kind === "audio" && <AudioPreview file={file} />}
      {remove ? preview : <a href={url} download={name}>{preview}</a>}
      {kind !== "image" && <span>{bytes}</span>}
      {progress !== undefined && !error && <span className="sp-upload-progress" role="progressbar"
        aria-label={name} aria-valuenow={progress} style={{ width: progress + "%" }} />}
    </div>
    {remove && <button type="button" className="sp-remove-file" aria-label={t("删除 {name}", { name })} onClick={remove}>
      <Icon name="close" size="sm" />
    </button>}
    {error && <span className="sp-file-error" role="alert">{error}</span>}
  </div>;
}
