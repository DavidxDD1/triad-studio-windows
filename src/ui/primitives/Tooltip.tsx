import { useEffect, useId, useLayoutEffect, useState } from 'react';
import { FloatingLayer } from './FloatingLayer';

export function Tooltip() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  useEffect(() => {
    let timer: number | undefined;
    let target: HTMLElement | null = null;
    function clear() {
      window.clearTimeout(timer);
      target = null;
      setAnchor(null);
    }
    function enter(event: Event) {
      if (!(event.target instanceof Element)) return;
      const el = event.target.closest<HTMLElement>('[data-tip]');
      if (target === el) return;
      clear();
      if (!el?.dataset.tip || (event.type === 'focusin' && !el.matches(':focus-visible'))) return;
      target = el;
      timer = window.setTimeout(() => {
        if (el.isConnected) setAnchor(el);
      }, 420);
    }
    function leave(event: FocusEvent | PointerEvent) {
      if (target && !target.contains(event.relatedTarget as Node | null)) clear();
    }
    const events = new AbortController();
    const opts = { capture: true, signal: events.signal };
    document.addEventListener('pointerover', enter, opts);
    document.addEventListener('focusin', enter, opts);
    document.addEventListener('pointerout', leave, opts);
    document.addEventListener('focusout', leave, opts);
    for (const type of ['pointerdown', 'scroll', 'keydown', 'close']) document.addEventListener(type, clear, opts);
    window.addEventListener('blur', clear, opts);
    return () => { events.abort(); window.clearTimeout(timer); };
  }, []);
  useLayoutEffect(() => {
    if (!anchor) return;
    const previous = anchor.getAttribute('aria-describedby');
    anchor.setAttribute('aria-describedby', [previous, id].filter(Boolean).join(' '));
    return () => {
      if (previous) anchor.setAttribute('aria-describedby', previous);
      else anchor.removeAttribute('aria-describedby');
    };
  }, [anchor, id]);
  return anchor?.isConnected && anchor.dataset.tip ?
    <FloatingLayer anchor={anchor}><div role="tooltip" id={id}>{anchor.dataset.tip}</div></FloatingLayer> : null;
}
