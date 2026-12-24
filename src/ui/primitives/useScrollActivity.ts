import { useEffect } from 'react';

const idleDelay = 650;

export function useScrollActivity() {
  useEffect(() => {
    const timers = new Map<HTMLElement, number>();

    // Scroll doesn't bubble. Capture also covers nested logs, dialogs and portalled menus.
    function onScroll({ target }: Event) {
      if (!(target instanceof HTMLElement)) return;
      const timer = timers.get(target);
      if (timer === undefined) target.setAttribute('data-scrolling', '');
      else window.clearTimeout(timer);

      timers.set(target, window.setTimeout(() => {
        target.removeAttribute('data-scrolling');
        timers.delete(target);
      }, idleDelay));
    }

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, true);
      timers.forEach((timer, target) => {
        window.clearTimeout(timer);
        target.removeAttribute('data-scrolling');
      });
    };
  }, []);
}
