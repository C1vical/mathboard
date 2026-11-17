import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AArrowDown, AArrowUp, BringToFront, Check, ClipboardCopy, Copy, Crop, Lock, LockOpen, Pencil, RotateCcw, Scissors, SendToBack, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type { BoardObject, Shape } from '../../../shared/types';
import { PEN_COLORS } from '../engine/store';
import { cssColor, IconBtn, MOD, Popover, Section, Slider, Swatches, Toggle, useEngine, useUI } from './common';
import { clamp, copyText, UndoGroup } from './util';

const colorOf = (o: BoardObject): string | null => (o.type === 'stroke' || o.type === 'shape' || o.type === 'text' ? o.color : null);
const sizeOf = (o: BoardObject): number | null => (o.type === 'stroke' || o.type === 'shape' ? o.size : null);

/** While an image is being cropped: apply, show the whole image again, or cancel. */
function CropBar() {
  const engine = useEngine();
  const sel = useUI((s) => s.sel);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = sel?.rect ?? { x: engine.vw / 2, y: 60, w: 0, h: 0 };
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${clamp(r.x + r.w / 2 - w / 2, 8, Math.max(8, engine.vw - w - 8))}px`;
    let top = r.y - h - 18;
    if (top < 8) top = clamp(r.y + r.h + 14, 8, Math.max(8, engine.vh - h - 60));
    el.style.top = `${top}px`;
  });
  return (
    <div ref={ref} className="float selbar cropbar" role="toolbar" aria-label="Crop" onPointerDown={(e) => e.stopPropagation()}>
      <span className="cropbar-hint">Drag the handles to crop</span>
      <button type="button" className="txt" data-tip="Show the whole image again" onClick={() => engine.resetCrop()}><RotateCcw size={15} /> Reset</button>
      <button type="button" className="txt" data-tip="Cancel (Esc)" onClick={() => engine.cancelCrop()}><X size={16} /> Cancel</button>
      <button type="button" className="txt primary" data-tip="Apply the crop (Enter)" onClick={() => engine.commitCrop()}><Check size={16} /> Done</button>
    </div>
  );
}

/** Small floating action bar that follows the current selection. */
export function SelectionBar() {
  const engine = useEngine();
  const sel = useUI((s) => s.sel);
  const dark = useUI((s) => s.settings.dark);
  const recent = useUI((s) => s.settings.recentColors);
  const textEdit = useUI((s) => s.textEdit);
  const busy = useUI((s) => s.selBusy);
  const crop = useUI((s) => s.crop);
  const ref = useRef<HTMLDivElement>(null);
  const colorBtn = useRef<HTMLButtonElement | null>(null);
  const sizeBtn = useRef<HTMLButtonElement | null>(null);
  const [pop, setPop] = useState<'color' | 'size' | null>(null);
  const group = useMemo(() => new UndoGroup(engine), [engine]);
  const key = sel ? sel.ids.join(',') : '';

  // keep the bar next to the selection, inside the board
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !sel) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    const r = sel.rect;
    const right = engine.vw - 8;
    const left = clamp(r.x + r.w / 2 - w / 2, 8, Math.max(8, right - w));
    // above the rotate handle when there is room, otherwise below the selection
    let top = r.y - h - 46;
    if (top < 8) top = r.y + r.h + 14;
    if (top > engine.vh - h - 60) top = clamp(r.y + 10, 8, Math.max(8, engine.vh - h - 60));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  });

  useLayoutEffect(() => { setPop(null); group.end(); }, [key, group]);

  if (crop) return <CropBar />;
  if (!sel || textEdit || busy) return null;
  const page = engine.page;
  const objs = sel.ids.map((id) => page.objects[id]).filter(Boolean);
  if (!objs.length) return null;
  const single = objs.length === 1 ? objs[0] : null;
  const locked = sel.allLocked;
  const color = objs.map(colorOf).find((c) => c !== null) ?? null;
  const size = objs.map(sizeOf).find((s) => s !== null) ?? null;
  // shape styling, like the shape tool's own popover
  const shapes = objs.filter((o): o is Shape => o.type === 'shape');
  const fillable = shapes.filter((s) => s.kind === 'rect' || s.kind === 'ellipse' || s.kind === 'triangle' || s.kind === 'polygon');
  const dashed = shapes.length > 0 && shapes.every((s) => s.dashed);
  const fill = fillable.find((s) => s.fill)?.fill ?? null;
  const fillOpacity = fillable.find((s) => s.fill)?.fillOpacity ?? 0.25;
  const patchFill = (patch: Record<string, unknown>, grouped = false) => {
    const ops = fillable.map((s) => ({ kind: 'update' as const, id: s.id, patch }));
    if (!ops.length) return;
    if (grouped) group.apply(ops);
    else { group.end(); engine.commit(ops); }
  };
  const closePop = () => { setPop(null); group.end(); };

  const copy = () => {
    const marker = engine.copySelection();
    if (marker) void copyText(marker).then(() => engine.toast(`Copied — paste with ${MOD}+V`));
  };
  const cut = () => {
    const marker = engine.copySelection();
    if (!marker) return;
    void copyText(marker);
    engine.deleteSelection();
  };
  const fontStep = (dir: 1 | -1) => {
    if (single?.type !== 'text') return;
    const sizes = [12, 14, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128];
    const next = dir > 0 ? sizes.find((s) => s > single.fontSize) : [...sizes].reverse().find((s) => s < single.fontSize);
    if (next) engine.patchSelection((o) => (o.type === 'text' ? { fontSize: next } : null));
  };

  return (
    <div ref={ref} className="float selbar" role="toolbar" aria-label="Selection actions" onPointerDown={(e) => e.stopPropagation()}>
      {!locked && sel.hasColor && color !== null && (
        <IconBtn tip="Colour" className="swatch-btn" active={pop === 'color'} btnRef={(el) => { colorBtn.current = el; }} onClick={() => setPop(pop === 'color' ? null : 'color')}>
          <span style={{ background: cssColor(color, dark) }} />
        </IconBtn>
      )}
      {!locked && sel.hasSize && size !== null && (
        <IconBtn tip={sel.hasShape ? 'Thickness, dashes and fill' : 'Thickness'} active={pop === 'size'} btnRef={(el) => { sizeBtn.current = el; }} onClick={() => setPop(pop === 'size' ? null : 'size')}>
          <SlidersHorizontal size={17} />
        </IconBtn>
      )}
      {!locked && single?.type === 'text' && (
        <>
          <IconBtn tip="Edit text (double-click)" onClick={() => engine.beginText(single)}><Pencil size={17} /></IconBtn>
          <IconBtn tip="Smaller text" onClick={() => fontStep(-1)}><AArrowDown size={18} /></IconBtn>
          <IconBtn tip="Larger text" onClick={() => fontStep(1)}><AArrowUp size={18} /></IconBtn>
        </>
      )}
      {!locked && single?.type === 'image' && (
        <IconBtn tip={single.crop ? 'Crop (change or reset the crop)' : 'Crop'} onClick={() => engine.beginCrop()}><Crop size={17} /></IconBtn>
      )}
      {!locked && (
        <>
          <IconBtn tip={`Duplicate (${MOD}+D)`} onClick={() => engine.duplicateSelection()}><Copy size={17} /></IconBtn>
          <IconBtn tip={`Copy (${MOD}+C)`} onClick={copy}><ClipboardCopy size={17} /></IconBtn>
          <IconBtn tip={`Cut (${MOD}+X)`} onClick={cut}><Scissors size={17} /></IconBtn>
        </>
      )}
      <IconBtn tip="Bring to front" onClick={() => engine.reorderSelection('front')}><BringToFront size={17} /></IconBtn>
      <IconBtn tip="Send to back" onClick={() => engine.reorderSelection('back')}><SendToBack size={17} /></IconBtn>
      <IconBtn tip={locked ? 'Unlock' : 'Lock (ignore drags, so you can write on top)'} active={locked} onClick={() => engine.toggleLockSelection()}>
        {locked ? <LockOpen size={17} /> : <Lock size={17} />}
      </IconBtn>
      <IconBtn tip="Delete (Del)" onClick={() => engine.deleteSelection()}><Trash2 size={17} /></IconBtn>

      {pop === 'color' && (
        <Popover anchor={colorBtn.current} onClose={closePop} width={236}>
          <Section title="Colour">
            <Swatches colors={PEN_COLORS} value={color} onPick={(c) => engine.recolorSelection(c)} dark={dark} />
          </Section>
          {recent.length > 0 && (
            <Section title="Recent"><Swatches colors={recent} value={color} onPick={(c) => engine.recolorSelection(c)} dark={dark} size={22} /></Section>
          )}
        </Popover>
      )}
      {pop === 'size' && size !== null && (
        <Popover anchor={sizeBtn.current} onClose={closePop} width={262}>
          <Section title="Thickness">
            <div onPointerUp={() => group.end()} onKeyUp={() => group.end()}>
              <Slider
                value={size} min={0.5} max={40} step={0.5} label={`${size} px`}
                onChange={(v) => {
                  const ops = engine.selObjects()
                    .filter((o) => o.type === 'stroke' || o.type === 'shape')
                    .map((o) => ({ kind: 'update' as const, id: o.id, patch: { size: v } }));
                  if (ops.length) group.apply(ops);
                }}
              />
            </div>
          </Section>
          {shapes.length > 0 && (
            <Toggle
              label="Dashed line" checked={dashed}
              onChange={(on) => { group.end(); engine.commit(shapes.map((s) => ({ kind: 'update' as const, id: s.id, patch: { dashed: on ? true : null } }))); }}
            />
          )}
          {fillable.length > 0 && (
            <Section title="Fill">
              <div className="swatches">
                <button type="button" className={`swatch none ${fill === null ? 'on' : ''}`} title="No fill" style={{ width: 26, height: 26 }} onClick={() => patchFill({ fill: null, fillOpacity: null })} />
              </div>
              <Swatches colors={PEN_COLORS} value={fill} onPick={(c) => patchFill({ fill: c, fillOpacity })} dark={dark} />
              {fill && (
                <div onPointerUp={() => group.end()} onKeyUp={() => group.end()}>
                  <Slider
                    value={Math.round(fillOpacity * 100)} min={5} max={100} step={5} label={`${Math.round(fillOpacity * 100)}%`}
                    onChange={(v) => patchFill({ fillOpacity: v / 100 }, true)}
                  />
                </div>
              )}
            </Section>
          )}
        </Popover>
      )}
    </div>
  );
}
