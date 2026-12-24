import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Stay inside the active modal's top layer, outside its scrolling form. */
export function FloatingLayer({ anchor, menu, children }: {
  anchor: HTMLElement;
  menu?: boolean;
  children: ReactNode;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = layer.current!;
    const dialog = anchor.closest('dialog');
    const bounds = { boundary: dialog ?? undefined, padding: 8 };
    let active = true;
    const cleanup = autoUpdate(anchor, el, () => {
      void computePosition(anchor, el, {
        placement: menu ? 'bottom-start' : 'bottom',
        strategy: 'fixed',
        middleware: [
          offset(menu ? 5 : 8), flip(bounds), shift(bounds),
          size({ ...bounds, apply({ availableHeight, availableWidth, rects }) {
            if (menu) el.style.minWidth = rects.reference.width + 'px';
            el.style.maxWidth = Math.min(availableWidth, menu ? 340 : 380) + 'px';
            el.style.maxHeight = Math.min(availableHeight, menu ? 238 : 180) + 'px';
          } })
        ]
      }).then(({ x, y }) => {
        if (active) Object.assign(el.style, { left: x + 'px', top: y + 'px', visibility: 'visible' });
      });
    });
    return () => { active = false; cleanup(); };
  }, [anchor, menu]);
  return createPortal(
    <div className={menu ? 's-ui s-float s-menu' : 's-ui s-float s-tip'} ref={layer}>{children}</div>,
    anchor.closest('dialog') ?? document.body
  );
}
