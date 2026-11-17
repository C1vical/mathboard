import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Pipette } from 'lucide-react';
import { cssColor, Swatches, useEngine, useUI } from './common';

// A colour picker drawn in the page itself. The browser's own <input type="color"> opens a
// separate system picker; closing it with a tap outside also closed our popover, which removed
// the input before the browser reported the colour, so the pick was lost (iPad Safari, some
// desktop browsers). This one never leaves the popover.

type Hsv = { h: number; s: number; v: number };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function hexToHsv(hex: string): Hsv | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return `#${[f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** Drag handler that reports the pointer as fractions (0..1) of the element. */
function useDrag(onMove: (fx: number, fy: number) => void, onEnd: () => void) {
  const start = (e: RPointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const report = (ev: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      onMove(clamp01((ev.clientX - r.left) / r.width), clamp01((ev.clientY - r.top) / r.height));
    };
    report(e);
    const move = (ev: PointerEvent) => report(ev);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      onEnd();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  return start;
}

function CustomColor({ value, onPick, onDone }: { value: string; onPick: (c: string) => void; onDone: (c: string) => void }) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value) ?? { h: 210, s: 0.7, v: 0.75 });
  const [text, setText] = useState(() => hsvToHex(hsv));
  const latest = useRef(hsv);
  const apply = (next: Hsv) => {
    latest.current = next;
    setHsv(next);
    const hex = hsvToHex(next);
    setText(hex);
    onPick(hex);
  };
  const done = () => onDone(hsvToHex(latest.current));
  const dragSV = useDrag((fx, fy) => apply({ ...latest.current, s: fx, v: 1 - fy }), done);
  const dragHue = useDrag((fx) => apply({ ...latest.current, h: Math.min(359.9, fx * 360) }), done);
  // follow a colour picked elsewhere (a swatch) while the panel is open
  useEffect(() => {
    const cur = hexToHsv(value);
    if (cur && value.toLowerCase() !== hsvToHex(latest.current)) { latest.current = cur; setHsv(cur); setText(value.toLowerCase()); }
  }, [value]);
  const commitText = () => {
    const next = hexToHsv(text.startsWith('#') ? text : `#${text}`);
    if (next) { apply(next); onDone(hsvToHex(next)); } else setText(hsvToHex(hsv));
  };
  return (
    <div className="cpick">
      <div className="cpick-sv" style={{ background: `hsl(${hsv.h}, 100%, 50%)` }} onPointerDown={dragSV}>
        <i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hsvToHex(hsv) }} />
      </div>
      <div className="cpick-hue" onPointerDown={dragHue}>
        <i style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>
      <div className="cpick-row">
        <span className="cpick-preview" style={{ background: hsvToHex(hsv) }} />
        <input
          className="field small" value={text} maxLength={7} spellCheck={false} aria-label="Hex colour"
          onChange={(e) => setText(e.target.value)} onBlur={commitText}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') commitText(); }}
        />
      </div>
    </div>
  );
}

/** Swatches, a "Custom" panel and the recently used custom colours. */
export function ColorPicker({ value, onPick, dark, colors }: { value: string; onPick: (c: string) => void; dark: boolean; colors: string[] }) {
  const engine = useEngine();
  const recent = useUI((s) => s.settings.recentColors);
  const [open, setOpen] = useState(false);
  const remember = (c: string) => engine.setSettings((s) => ({ recentColors: [c, ...s.recentColors.filter((x) => x !== c)].slice(0, 8) }));
  const custom = !colors.includes(value);
  return (
    <>
      <Swatches colors={colors} value={value} onPick={onPick} dark={dark} />
      <div className="custom-row">
        <button type="button" className={`btn small ${open || custom ? 'on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Pipette size={14} /> Custom
        </button>
        {recent.length > 0 && <Swatches colors={recent} value={value} onPick={onPick} dark={dark} size={22} />}
      </div>
      {open && <CustomColor value={cssColor(value, dark)} onPick={onPick} onDone={remember} />}
    </>
  );
}
