import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { FloatingLayer } from "./FloatingLayer";
import { Icon, type IconName } from "./Icons";

type Item = { label: string; icon: IconName; run: () => void; checked?: boolean; compact?: boolean };

export function ActionMenu({ label, icon, items, triggerRef, disabled, tip = label }: {
  label: string; icon: IconName; items: Item[]; triggerRef?: RefObject<HTMLButtonElement | null>;
  disabled?: boolean; tip?: string;
}) {
  const id = useId();
  const local = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? local;
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const node = event.target as Node;
      if (!trigger.current?.contains(node) && !list.current?.contains(node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    const frame = requestAnimationFrame(() => {
      Array.from(list.current?.querySelectorAll("button") ?? []).find(b => b.offsetWidth)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [open, trigger]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  return <>
    <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} disabled={disabled}
      aria-controls={open ? id : undefined} className="sp-icon-btn" aria-label={label} data-tip={tip}
      onClick={() => setOpen(!open)} onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }}>
      <Icon name={icon} />
    </button>
    {open && trigger.current && <FloatingLayer anchor={trigger.current} menu>
      <div role="menu" ref={list} id={id} aria-label={label} className="sp-action-menu" onKeyDown={e => {
        if (e.key === "Escape" || e.key === "Tab") { close(); e.stopPropagation(); return; }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const buttons = Array.from(e.currentTarget.querySelectorAll("button")).filter(b => b.offsetWidth);
        const i = buttons.findIndex(b => b === document.activeElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }}>
        {items.map(item => <button key={item.label} type="button" tabIndex={-1} data-compact={item.compact}
          role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={item.checked}
          onClick={() => { close(); item.run(); }}>
          <Icon name={item.icon} />{item.label}{item.checked && <Icon name="check" size="sm" />}
        </button>)}
      </div>
    </FloatingLayer>}
  </>;
}
