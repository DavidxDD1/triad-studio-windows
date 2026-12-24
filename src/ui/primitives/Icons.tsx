import type { SVGProps } from 'react';
import './primitives.css';

export const iconNames = ['folder', 'more', 'diff', 'mic', 'image', 'audio', 'stop', 'panelLeft', 'plus', 'close', 'arrowUp', 'arrowRight', 'arrowLeft', 'chevronDown', 'check', 'search', 'command', 'lock', 'copy', 'file', 'grid', 'sliders', 'sun', 'moon', 'pause', 'play', 'spark', 'layers', 'terminal', 'clock', 'refresh', 'warning'] as const;
export type IconName = typeof iconNames[number];
// Inline, control and identity icons.
export type IconSize = 'sm' | 'md' | 'lg';
export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> { name: IconName; size?: IconSize; label?: string }

const paths: Record<IconName, React.ReactNode> = {
  folder: <path d="M3 7V5a2 2 0 0 1 2-2h5l2.5 3H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 2h18" />,
  more: <g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></g>,
  diff: <path d="M3 6h8M7 2v8m6 8h8M4 20 20 4" />,
  mic: <><rect x="9" y="2" width="6" height="13" rx="3" /><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="1.5" /><path d="m4 18 5-5 3 3 4-5 5 6" /></>,
  audio: <path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4" />,
  stop: <rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor" stroke="none" />,
  panelLeft: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M10 4v16" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  arrowUp: <path d="M12 19V5m-6 6 6-6 6 6" />,
  arrowRight: <path d="M4 12h16m-6-6 6 6-6 6" />,
  arrowLeft: <path d="M20 12H4m6-6-6 6 6 6" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  check: <path d="m5 13 4 4L19 7" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
  command: <path d="M8 8h8v8H8V5.5A2.5 2.5 0 1 0 5.5 8H19a2.5 2.5 0 1 0-3-2.5V19a2.5 2.5 0 1 0 2.5-3H5.5A2.5 2.5 0 1 0 8 18.5Z" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3" /></>,
  file: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8m-8 4h5" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  sliders: <><path d="M4 7h7m4 0h5M4 17h2m4 0h10" /><circle cx="13" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.25 8.25 0 1 0 20 14.5Z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  play: <path d="m7 4 12 8-12 8Z" />,
  spark: <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />,
  layers: <><path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" /></>,
  terminal: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m7 8 4 4-4 4m7 0h3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  refresh: <><path d="M20 8a8.5 8.5 0 1 0 0 8M20 3.5V8h-4.5" /></>,
  warning: <><path d="m12 3 10 18H2Z" /><path d="M12 9v5m0 3v.1" /></>,
};

export function Icon({ name, size = 'md', label, ...props }: IconProps) {
  return <svg data-icon-size={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false" {...props}>{paths[name]}</svg>;
}
