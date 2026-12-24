import { t } from "../../i18n";
import React, { useEffect, useRef, useState } from "react";
import { AppendedText } from "./AppendedText";
import { Icon } from "../primitives/Icons";

interface RichMarkdownProps {
  markdown: string;
  fresh?: boolean;
  live?: boolean;
}

function CopyCodeButton({ text }: { text: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  const request = useRef(0);
  useEffect(() => () => { request.current++; window.clearTimeout(timer.current); }, []);
  const copy = async () => {
    const id = ++request.current;
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      if (id !== request.current) return;
      setStatus("copied");
      timer.current = window.setTimeout(() => setStatus("idle"), 2500);
    } catch {
      if (id === request.current) setStatus("failed");
    }
  };
  return <>
    <button type="button" className="md-copy-btn" onClick={copy}>
      <Icon name={status === "copied" ? "check" : "copy"} size="sm" />
      {status === "copied" ? t("已复制") : status === "failed" ? t("重试") : t("复制")}
    </button>
    <span className={status === "failed" ? "s-caption" : "s-sr-only"} role="status">
      {status === "failed" ? t("请选中代码手动复制") : status === "copied" ? t("已复制到剪贴板") : ""}
    </span>
  </>;
}

function inlineNodes(text: string, live: boolean, fresh: boolean): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  // Matches `code`, **bold**, [label](url), or plain text
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  const plain = (value: string) => live ? <AppendedText key={`text-${k++}`} text={value} fresh={fresh} /> : value;

  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      tokens.push(plain(text.slice(last, match.index)));
    }
    const seg = match[0];
    if (seg.startsWith("`")) {
      tokens.push(
        <code key={k++} className="md-inline-code">
          {seg.slice(1, -1)}
        </code>
      );
    } else if (seg.startsWith("**")) {
      tokens.push(<strong key={k++}>{seg.slice(2, -2)}</strong>);
    } else if (seg.startsWith("[")) {
      const lm = seg.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (lm) {
        const href = lm[2];
        const isSafe = /^https?:\/\//i.test(href);
        tokens.push(
          isSafe ? (
            <a key={k++} className="md-link" href={href} target="_blank" rel="noreferrer">
              {lm[1]}
            </a>
          ) : (
            <code key={k++} className="md-inline-code">
              {lm[1]}
            </code>
          )
        );
      } else {
        tokens.push(seg);
      }
    }
    last = match.index + seg.length;
  }

  if (last < text.length) {
    tokens.push(plain(text.slice(last)));
  }
  return tokens;
}

/** Clean Markdown renderer for Claude and Codex rich responses (zero raw markdown syntax). */
export function RichMarkdown({ markdown, live = false, fresh = false }: RichMarkdownProps) {
  const source = markdown.replace(/\r\n/g, "\n");
  const [revision, setRevision] = useState(() => ({ source, start: fresh ? 0 : Infinity }));
  if (source !== revision.source) {
    const size = source.length - revision.source.length;
    const appended = size > 0 && size <= 180 && source.startsWith(revision.source);
    setRevision({ source, start: appended ? revision.source.length : Infinity });
  }
  const animateText = live || (fresh && source.length <= 180);
  const lines = source.split("\n");
  let offset = 0;
  const starts = lines.map(line => { const start = offset; offset += line.length + 1; return start; });
  const elements: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const isNew = starts[i] >= revision.start;
    const renderInline = (text: string) => inlineNodes(text, animateText, isNew);
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim() || "text";
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const codeText = codeLines.join("\n");
      elements.push(
        <div key={key++} className="md-code-block">
          <div className="md-code-head">
            <span className="md-code-lang">{lang}</span>
            <CopyCodeButton text={codeText} />
          </div>
          <pre className="md-code-pre">
            <code>{animateText ? <AppendedText text={codeText} fresh={isNew} /> : codeText}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={key++} className="md-hr" />);
      i++;
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const content = renderInline(hMatch[2]);
      if (level === 1) elements.push(<h2 key={key++} className="md-h1">{content}</h2>);
      else if (level === 2) elements.push(<h3 key={key++} className="md-h2">{content}</h3>);
      else if (level === 3) elements.push(<h4 key={key++} className="md-h3">{content}</h4>);
      else elements.push(<h5 key={key++} className="md-h4">{content}</h5>);
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      elements.push(
        <blockquote key={key++} className="md-quote">
          {renderInline(qLines.join(" "))}
        </blockquote>
      );
      continue;
    }

    // Markdown Table
    if (trimmed.includes("|") && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      elements.push(
        <div key={key++} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx}>{renderInline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>{renderInline(r[cIdx] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i++;
      }
      elements.push(
        <ul key={key++} className="md-ul">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      elements.push(
        <ol key={key++} className="md-ol">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const pLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("#") &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    elements.push(
      <p key={key++} className="md-p">
        {renderInline(pLines.join(" "))}
      </p>
    );
  }

  return (
    <div className="md-root" data-live={live}>
      {elements}
    </div>
  );
}
