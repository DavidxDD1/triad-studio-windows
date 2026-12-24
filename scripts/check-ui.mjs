import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";

const scale = {
  "--text-sm": "12px", "--text-md": "13px", "--text-lg": "14px", "--text-xl": "16px",
  "--leading-sm": "16px", "--leading-md": "20px", "--leading-lg": "22px", "--leading-xl": "24px",
  "--icon-sm": "14px", "--icon-md": "16px", "--icon-lg": "20px",
  "--icon-stage": "32px", "--text-task": "17px",
  "--stage-node": "48px", "--topbar-height": "56px",
  "--hit-inline": "24px", "--control-height": "32px", "--tracking-xl": "-0.01em",
  "--weight-regular": "400", "--weight-medium": "500", "--weight-strong": "600"
};
for (const [target, aliases] of Object.entries({
  "text-sm": ["meta", "compact", "code"],
  "text-md": ["ui"],
  "text-lg": ["body", "stream", "md-h3", "md-h4", "quote"],
  "text-xl": ["panel", "brand", "display", "md-h1", "md-h2"],
  "leading-lg": ["body"],
  "leading-md": ["code"]
})) {
  for (const name of aliases) scale[`--${target.split("-")[0]}-${name}`] = `var(--${target})`;
}
const missing = new Set(Object.keys(scale));
const headings = new Map([[".s-display", "xl"], [".s-h1", "xl"], [".s-h3", "lg"]]);
const size = /^var\(--text-(sm|md|lg|xl)\)$/;
const errors = [];
let sizes = 0;
let svgs = 0;
const hues = new Set(["--hue-beam", "--hue-ember", "--hue-signal"]);
const themes = new Map([":root", ":root[data-theme='light']"].map(selector =>
  [selector, { seen: new Set(), colors: new Set() }]));

// Ignore alpha in hex, legacy rgba() and space-separated rgb().
function* colorsIn(value) {
  for (const match of value.matchAll(/#([\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b|\brgba?\(([^()]*)\)/gi)) {
    if (match[1]) {
      const hex = match[1].length < 5 ? [...match[1]].map(c => c + c).join("") : match[1];
      yield [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    } else {
      const channels = match[2].trim().split(/[,\s/]+/).slice(0, 3)
        .map(v => Math.max(0, Math.min(255, parseFloat(v) * (v.endsWith("%") ? 255 / 100 : 1))));
      if (channels.length === 3 && channels.every(Number.isFinite)) yield channels;
    }
  }
}
const chromatic = rgb => Math.max(...rgb) - Math.min(...rgb) > 24;

function checkStyles(file, source) {
  const normalizedFile = file.split("\\").join("/");
  postcss.parse(source, { from: file }).walkDecls(decl => {
    const { prop, value, parent } = decl;
    const report = () => errors.push(`${file}:${decl.source.start.line}  ${prop}: ${value}`);
    const theme = themes.get(parent.selector?.replaceAll('"', "'"));
    const colors = [...colorsIn(value)];
    if (normalizedFile === "src/ui/tokens/tokens.css" && hues.has(prop) && theme) {
      if (theme.seen.has(prop) || colors.length !== 1) report();
      theme.seen.add(prop);
      colors.forEach(rgb => theme.colors.add(rgb.join(",")));
    } else if (prop.startsWith("--hue-") || colors.some(chromatic)) report();
    const inStage = parent.selectors?.every(s => /^\.triad-stage(?:$|[\s.:>\[])/.test(s));
    if (/var\(\s*--icon-stage\b/.test(value) && !inStage) report();
    if (Object.hasOwn(scale, prop)) {
      if (!missing.delete(prop) || value !== scale[prop] || parent.selector !== ":root") report();
    }
    if (prop === "font-size") {
      sizes++;
      if (!size.test(value) && !(parent.selector === ".sp-stream-title" && value === "var(--text-task)")) report();
      for (const selector of parent.selectors ?? []) {
        const level = headings.get(selector);
        if (level && value !== `var(--text-${level})`) report();
      }
    }
    if (prop === "font" && value !== "inherit" && !value.split(/[\s/]+/).some(v => size.test(v))) report();
    if (prop === "font-weight" && !/^(?:[456]00|var\(--weight-(regular|medium|strong)\))$/.test(value)) report();
    if (prop === "letter-spacing" && !["0", "var(--tracking-xl)"].includes(value)) report();
    if (prop === "line-height" && !/^(inherit|var\(--leading-(sm|md|lg|xl)\))$/.test(value)) report();
    if (/^(width|height)$/.test(prop) && /\bsvg\b|\.agent-icon\b|\[data-icon-size/.test(parent.selector)
      && !/^(auto|var\(--icon(?:-sm|-md|-lg)?\))$/.test(value)
      && value !== "var(--icon-stage)") report();
  });
}

function checkMarkup(file, source) {
  const report = match => errors.push(`${file}:${source.slice(0, match.index).split("\n").length}  ${match[0].trim()}`);
  for (const match of source.matchAll(/\b(?:fontSize|font-size)["']?\s*[:=]\s*[{]?\s*["']?([^,;\n}<>"']+)/g)) {
    if (!size.test(match[1].trim())) report(match);
  }
  for (const match of source.matchAll(/<[^>]+\bstyle=\{\{[^}]*\bfont:\s*["'`][^"'`]*\d(?:px|r?em)\b/g)) report(match);
  for (const match of source.matchAll(/\bstyle=(?:\{\{[^}]*\}\}|"[^"]*"|'[^']*')|\b(?:fill|stroke|stopColor)="[^"]*"/g)) {
    if ([...colorsIn(match[0])].some(chromatic) || match[0].includes("--icon-stage")) report(match);
  }
  for (const match of source.matchAll(/<svg\b[^>]*>/g)) {
    svgs++;
    if (!/\sviewBox\s*=/.test(match[0])) report(match);
    if (/\s(?:width|height)\s*=/.test(match[0]) &&
      !(file.endsWith("InlineQuotaStrip.tsx") && /width=\{RING_SIZE\}\s+height=\{RING_SIZE\}/.test(match[0]))) report(match);
  }
}

const files = ["index.html", ...["src", "public"].flatMap(dir =>
  readdirSync(dir, { recursive: true }).map(name => join(dir, name)))];
for (const file of files) {
  if (file.split("\\").join("/").startsWith("src/ui/brand/vendor/")) continue;
  if (file.endsWith(".css")) checkStyles(file, readFileSync(file, "utf8"));
  if (/\.(?:[jt]sx?|html|svg)$/.test(file)) checkMarkup(file, readFileSync(file, "utf8"));
}
for (const [selector, theme] of themes) {
  if (theme.colors.size > 3 || theme.seen.size !== hues.size) errors.push(`${selector}: expected beam, ember and signal only`);
}
if (missing.size) errors.push(`Missing tokens: ${[...missing].join(", ")}`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`UI scale and palette passed (${sizes} font-size declarations, ${svgs} SVG roots, ${themes.size} themes).`);
}
