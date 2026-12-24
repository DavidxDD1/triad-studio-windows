import { useState } from "react";

const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;

// Keep at most one animated suffix. Corrections, bursts and continuations of
// a grapheme render immediately so the browser can shape the whole string.
export function AppendedText({ text, fresh = false }: { text: string; fresh?: boolean }) {
  const [part, setPart] = useState(() => ({ text, start: fresh && text.length <= 180 ? 0 : text.length }));
  if (part.text !== text) {
    const boundary = part.text.length;
    const appended = text.length > boundary && text.length - boundary <= 180 && text.startsWith(part.text);
    const start = appended && graphemes?.segment(text).containing(boundary)?.index === boundary ? boundary : text.length;
    setPart({ text, start });
  }
  if (part.start >= text.length) return <>{text}</>;
  return <>{text.slice(0, part.start)}<span key={part.start} className="cs-new-text"
    onAnimationEnd={() => setPart(current => current === part ? { text, start: text.length } : current)}>
    {text.slice(part.start)}
  </span></>;
}
