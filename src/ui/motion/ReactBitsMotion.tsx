import React, { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "../primitives/Icons";
import "./motion-primitives.css";

export interface SpotlightCardProps {
  children: ReactNode;
  tint?: string;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}

/** Subtle pointer-tracking radial light sheen inspired by React Bits SpotlightCard. */
export function SpotlightCard({ children, tint, className = "", style, onClick }: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
  };

  const mergedStyle = {
    ...style,
    ...(tint ? { "--spot-color": tint } : {})
  } as CSSProperties;

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onClick={onClick}
      className={`rb-spotlight ${className}`}
      style={mergedStyle}
    >
      {children}
    </div>
  );
}

export interface CountUpProps {
  value: number | null | undefined;
  suffix?: string;
  duration?: number;
  className?: string;
}

/** Smooth eased numeric transition inspired by React Bits CountUp. */
export function CountUp({ value, suffix = "", duration = 420, className = "" }: CountUpProps) {
  const [display, setDisplay] = useState<number>(typeof value === "number" ? value : 0);
  const prevRef = useRef<number>(typeof value === "number" ? value : 0);

  useEffect(() => {
    if (typeof value !== "number" || Number.isNaN(value)) { prevRef.current = 0; return; }
    const reduced =
      typeof window !== "undefined" &&
      (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.reducedMotion === "true");

    if (reduced || prevRef.current === value) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }

    const from = prevRef.current;
    const to = value;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round((from + (to - from) * eased) * 10) / 10;
      prevRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
        setDisplay(to);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  if (typeof value !== "number" || Number.isNaN(value)) {
    return <span className={className}>—</span>;
  }

  const formatted = Number.isInteger(value) ? Math.round(display) : display.toFixed(1);
  return (
    <span className={className}>
      {formatted}
      {suffix}
    </span>
  );
}

export interface ShinyBadgeProps {
  label: string;
  color: string;
  bgTint: string;
  live?: boolean;
  className?: string;
}

/** Calm translucent badge with a subtle sweeping sheen inspired by React Bits ShinyText. */
export function ShinyBadge({ label, color, bgTint, live = true, className = "" }: ShinyBadgeProps) {
  return (
    <span
      className={`rb-shiny-badge ${className}`}
      style={{ "--badge-color": color, "--badge-tint": bgTint } as CSSProperties}
    >
      {live && <span className="rb-live-dot" />}
      <span>{label}</span>
    </span>
  );
}

export interface AnimatedBeamProps {
  active: boolean;
  blocked?: boolean;
  direction: "left" | "right";
  colorStart: string;
  colorEnd: string;
  label?: string;
}

/** Directional gradient light beam connecting agents (only glows when active). */
export function AnimatedBeam({
  active,
  blocked = false,
  direction,
  colorStart,
  colorEnd,
  label
}: AnimatedBeamProps) {
  return (
    <div className="rb-beam-wrap" aria-label={label || (active ? "正在协作" : "空闲")}>
      {label && (
        <span
          className="s-caption"
          style={{
            color: blocked ? "var(--err)" : active ? colorStart : "var(--ink-3)",
            fontWeight: active || blocked ? "var(--weight-medium)" : "var(--weight-regular)",
            marginBottom: 2,
            whiteSpace: "nowrap"
          }}
        >
          {label}
        </span>
      )}
      <div className="rb-beam" data-direction={direction} data-active={active && !blocked} aria-hidden="true"
        style={{ "--beam-start": colorStart, "--beam-end": colorEnd } as CSSProperties}>
        {blocked ? <span className="s-mono">42</span> : active && <>
          <span className="rb-beam-pulse" />
          <Icon name="chevronDown" size="sm" />
        </>}
      </div>
    </div>
  );
}

export interface StreamRevealProps {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}

export function StreamReveal({ children, delayMs = 0, className = "" }: StreamRevealProps) {
  return (
    <div
      className={`rb-stream-reveal ${className}`}
      style={delayMs > 0 ? { animationDelay: `${Math.min(delayMs, 360)}ms` } : undefined}
    >
      {children}
    </div>
  );
}
