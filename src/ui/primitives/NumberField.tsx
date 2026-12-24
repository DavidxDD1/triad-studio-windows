import { useId, useRef } from 'react';
import { Icon } from './Icons';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (value: number) => void;
}

export function NumberField({ label, value, min, max, unit, onChange }: NumberFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return <div className="s-number-field">
    <label htmlFor={id}>{label}</label>
    <div className="s-number">
      <input ref={input} id={id} type="number" required min={min} max={max}
        aria-label={unit ? label + ' (' + unit + ')' : label}
        value={Number.isFinite(value) ? value : ''} onChange={e => onChange(e.target.valueAsNumber)} />
      {unit && <span aria-hidden="true">{unit}</span>}
      <div className="s-number-steps">
        {([1, -1] as const).map(delta => <button type="button" key={delta} tabIndex={-1}
          aria-label={(delta > 0 ? '增加' : '减少') + label}
          disabled={delta > 0 ? value >= max : value <= min}
          onClick={() => {
            const el = input.current!;
            el.focus({ preventScroll: true });
            if (delta > 0) el.stepUp(); else el.stepDown();
            onChange(el.valueAsNumber);
          }}><Icon name="chevronDown" size="sm" /></button>)}
      </div>
    </div>
  </div>;
}
