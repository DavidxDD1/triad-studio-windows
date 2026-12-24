import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from './Icons';
import { FloatingLayer } from './FloatingLayer';

interface SelectProps {
  id?: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function Select({ id, label, value, options, onChange, disabled }: SelectProps) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const search = useRef({ text: '', time: 0 });
  const index = options.findIndex(item => item.value === value);
  // A saved model may no longer be in the live catalog.
  const items = index < 0 ? [{ value, label: value }, ...options] : options;
  const selected = Math.max(index, 0);
  const open = cursor !== null && !disabled;
  const active = Math.min(cursor ?? selected, items.length - 1);

  useLayoutEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      const node = event.target as Node;
      if (!trigger.current?.contains(node) && !list.current?.contains(node)) setCursor(null);
    };
    const closeOnScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.contains(trigger.current)) setCursor(null);
    };
    document.addEventListener('scroll', closeOnScroll, true);
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside, true);
    return () => {
      document.removeEventListener('scroll', closeOnScroll, true);
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const menu = list.current?.parentElement;
      const option = list.current?.children[active];
      if (!menu || !option) return;
      const bounds = menu.getBoundingClientRect();
      const item = option.getBoundingClientRect();
      if (item.top < bounds.top + 5) menu.scrollTop += item.top - bounds.top - 5;
      else if (item.bottom > bounds.bottom - 5) menu.scrollTop += item.bottom - bounds.bottom + 5;
    });
    return () => cancelAnimationFrame(frame);
  }, [active, open]);

  function choose(i: number) {
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
    if (i !== selected) onChange(items[i].value);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key === 'Tab') { setCursor(null); return; }
    if (key === 'Escape' && open) { setCursor(null); event.stopPropagation(); }
    else if (key === ' ' || key === 'Enter') {
      if (open) choose(active); else setCursor(selected);
    } else if (key === 'Home') setCursor(0);
    else if (key === 'End') setCursor(items.length - 1);
    else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const next = active + (key === 'ArrowDown' ? 1 : -1);
      setCursor(open ? Math.max(0, Math.min(next, items.length - 1)) : selected);
    } else if (key.length === 1 && !event.altKey) {
      const now = Date.now();
      const text = (now - search.current.time < 600 ? search.current.text : '') + key.toLowerCase();
      search.current = { text, time: now };
      const match = items.findIndex(item => item.label.toLowerCase().startsWith(text));
      if (match >= 0) setCursor(match);
    } else return;
    event.preventDefault();
  }

  return <>
    <button id={id} ref={trigger} type="button" role="combobox" className="s-select"
      aria-label={label} aria-expanded={open} aria-haspopup="listbox" disabled={disabled}
      aria-controls={open ? listId : undefined} aria-activedescendant={open ? listId + active : undefined}
      onKeyDown={navigate} onClick={() => setCursor(open ? null : selected)}>
      <span>{items[selected].label}</span><Icon name="chevronDown" size="sm" />
    </button>
    {open && trigger.current && <FloatingLayer anchor={trigger.current} menu>
      <div id={listId} ref={list} role="listbox" aria-label={label} onMouseDown={e => e.preventDefault()}>
        {items.map((item, i) => <div key={item.value} id={listId + i} role="option"
          aria-selected={i === selected} data-active={i === active}
          onPointerMove={() => { if (i !== active) setCursor(i); }} onClick={() => choose(i)}>
          <span>{item.label}</span>{i === selected && <Icon name="check" size="sm" />}
        </div>)}
      </div>
    </FloatingLayer>}
  </>;
}
