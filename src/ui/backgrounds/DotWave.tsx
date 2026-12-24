import { useEffect, useRef } from "react";
import { drawWave } from "./drawWave";

export function DotWave() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0, time = 0, last = 0, frame = 0;
    const animate = (now: number) => {
      if (now - last >= 1000 / 24) {
        time += Math.min(now - last, 100) / 1000;
        last = now;
        drawWave(ctx, width, height, time);
      }
      frame = requestAnimationFrame(animate);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height || document.hidden) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawWave(ctx, width, height, time);
      if (!motion.matches) {
        last = performance.now();
        frame = requestAnimationFrame(animate);
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return <canvas ref={ref} className="sp-dot-wave" aria-hidden="true" />;
}
