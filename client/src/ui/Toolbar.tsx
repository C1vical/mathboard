import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Circle, Eraser, FileUp, ImagePlus, Lasso, Minimize2, MoveRight, Plus, Redo2, Shapes, Slash, Sparkles, Square,
  SquareDashed, Trash2, Triangle, TriangleRight, Type, Undo2, Zap,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import { drawLiveStroke } from '../engine/render';
import {
  ERASER_SIZES, FAV_PENS, FILL_COLORS, keyLabel, PEN_COLORS, SHAPES, SIZE_PRESETS, type FavPen, type KeyAction, type PenFav, type ShapeTool, type ToolId,
} from '../engine/store';
import { ColorPicker } from './ColorPicker';
import { cssColor, IconBtn, MOD, Popover, Section, Segmented, Slider, Swatches, Toggle, useEngine, useUI } from './common';

/** Pen glyph drawn in the pen's own colour, with a different silhouette per pen type. */
export function PenIcon({ pen, color, dark }: { pen: FavPen; color: string; dark: boolean }) {
  const c = cssColor(color, dark);
  const outline = dark ? '#cfc6b8' : '#4a443c';
  const body = dark ? '#3d3832' : '#f6f1e8';
  if (pen === 'marker') {
    return (
      <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden>
        <rect x="8" y="2" width="10" height="15" rx="2.5" fill={c} stroke={outline} strokeWidth="1.3" />
        <path d="M9 17h8l-1 5h-6z" fill={body} stroke={outline} strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M10.5 22h5l-0.6 5.5h-3.8z" fill={c} stroke={outline} strokeWidth="1" strokeLinejoin="round" />
      </svg>
    );
  }
  if (pen === 'pencil') {
    return (
      <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden>
        <rect x="9" y="2" width="8" height="4" rx="1.5" fill="#f4a3b4" stroke={outline} strokeWidth="1.2" />
        <rect x="9" y="6" width="8" height="12" fill={c} stroke={outline} strokeWidth="1.3" />
        <path d="M9 18h8l-4 9.5z" fill="#f0d6a8" stroke={outline} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M11.6 24.2h2.8L13 27.6z" fill={c} />
      </svg>
    );
  }
  if (pen === 'fountain') {
    return (
      <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden>
        <rect x="9" y="2" width="8" height="13" rx="2" fill={c} stroke={outline} strokeWidth="1.3" />
        <path d="M9 15h8l1.2 4.5L13 28l-5.2-8.5z" fill={body} stroke={outline} strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M13 19.5V27" stroke={outline} strokeWidth="1.1" />
        <circle cx="13" cy="19.5" r="1.1" fill={outline} />
      </svg>
    );
  }
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden>
      <rect x="9.5" y="2" width="7" height="16" rx="2.5" fill={c} stroke={outline} strokeWidth="1.3" />
      <path d="M9.5 18h7L13 26.5z" fill={body} stroke={outline} strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="13" cy="26.2" r="1.6" fill={c} />
    </svg>
  );
}

const PEN_NAMES: Record<FavPen, string> = { ballpoint: 'Ballpoint', fountain: 'Fountain', pencil: 'Pencil', marker: 'Marker' };

/** Live preview squiggle rendered with exactly the engine's ink code. */
function Squiggle({ pen, color, size, stab, dark }: { pen: FavPen; color: string; size: number; stab: number; dark: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = 228, H = 58;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const pts: number[] = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      pts.push(16 + t * (W - 32), H / 2 + Math.sin(t * Math.PI * 2.4) * 14, 0.25 + 0.6 * Math.sin(t * Math.PI));
    }
    const k = Math.min(1, 26 / size); // keep very thick pens inside the preview
    ctx.save();
    if (k < 1) { ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2); }
    drawLiveStroke(ctx, { pen, color, size, opacity: 1, stab, sim: false }, pts, { dark, getImage: () => null });
    ctx.restore();
  }, [pen, color, size, stab, dark]);
  return <canvas ref={ref} className="squiggle" style={{ width: 228, height: 58 }} />;
}

function SizePicker({ pen, size, onChange, color, dark }: { pen: FavPen; size: number; onChange: (v: number) => void; color: string; dark: boolean }) {
  const presets = SIZE_PRESETS[pen];
  const max = pen === 'marker' ? 40 : 20;
  return (
    <>
      <div className="size-presets">
        {presets.map((p) => (
          <button key={p} type="button" className={Math.abs(size - p) < 0.01 ? 'on' : ''} onClick={() => onChange(p)} title={`${p} px`}>
            <span style={{ width: Math.min(26, Math.max(3, p * 1.4)), height: Math.min(26, Math.max(3, p * 1.4)), background: cssColor(color, dark) }} />
          </button>
        ))}
      </div>
      <Slider value={size} min={0.5} max={max} step={0.5} onChange={onChange} label={`${size} px`} />
    </>
  );
}

function PenPopover({ index, anchor, onClose }: { index: number; anchor: HTMLElement | null; onClose: () => void }) {
  const engine = useEngine();
  const settings = useUI((s) => s.settings);
  const fav = settings.favs[index];
  const dark = settings.dark;
  if (!fav) return null;
  const update = (patch: Partial<PenFav>) => engine.setSettings((s) => ({ favs: s.favs.map((f, i) => (i === index ? { ...f, ...patch } : f)) }));
  const remove = () => {
    if (settings.favs.length <= 1) return;
    engine.setSettings((s) => ({ favs: s.favs.filter((_, i) => i !== index), activeFav: Math.max(0, Math.min(s.favs.length - 2, index)) }));
    onClose();
  };
  const setType = (pen: FavPen) => {
    // keep a sensible size when switching between thin pens and wide markers
    const from = SIZE_PRESETS[fav.pen], to = SIZE_PRESETS[pen];
    let slot = 0;
    from.forEach((v, i) => { if (Math.abs(v - fav.size) < Math.abs(from[slot] - fav.size)) slot = i; });
    update({ pen, size: to[slot] });
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={268}>
      <Squiggle pen={fav.pen} color={fav.color} size={fav.size} stab={fav.stab} dark={dark} />
      <Section title="Pen type">
        <div className="pen-types">
          {FAV_PENS.map((p) => (
            <button key={p} type="button" className={fav.pen === p ? 'on' : ''} onClick={() => setType(p)} title={PEN_NAMES[p]}>
              <PenIcon pen={p} color={fav.color} dark={dark} />
              <span>{PEN_NAMES[p]}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Colour">
        <ColorPicker value={fav.color} onPick={(color) => update({ color })} dark={dark} colors={PEN_COLORS} />
      </Section>
      <Section title="Thickness">
        <SizePicker pen={fav.pen} size={fav.size} onChange={(size) => update({ size })} color={fav.color} dark={dark} />
      </Section>
      <Section title="Stabilization">
        <Slider value={fav.stab} min={0} max={100} step={1} onChange={(stab) => update({ stab })} label={`${fav.stab}`} />
      </Section>
      <div className="pop-actions">
        <span className="hint grow">Drag pens in the toolbar to reorder.</span>
        <button type="button" className="btn small danger" onClick={remove} disabled={settings.favs.length <= 1}><Trash2 size={15} /> Delete pen</button>
      </div>
    </Popover>
  );
}

const SHAPE_ICONS: Partial<Record<ShapeTool, ReactNode>> = {
  line: <Slash size={20} />, arrow: <MoveRight size={20} />, rect: <Square size={20} />,
  ellipse: <Circle size={20} />, triangle: <Triangle size={20} />, rightTriangle: <TriangleRight size={20} />,
};

function ToolPopovers({ anchors, close, onInsertImage, onImportPdf }: {
  anchors: Record<string, HTMLElement | null>; close: () => void; onInsertImage: () => void; onImportPdf: () => void;
}) {
  const engine = useEngine();
  const popover = useUI((s) => s.popover);
  const st = useUI((s) => s.settings);
  const dark = st.dark;
  if (!popover) return null;
  if (popover.startsWith('fav:')) {
    const i = Number(popover.slice(4));
    return <PenPopover index={i} anchor={anchors[popover]} onClose={close} />;
  }
  const anchor = anchors[popover];
  const setShape = (patch: Partial<typeof st.shape>) => engine.setSettings((s) => ({ shape: { ...s.shape, ...patch } }));
  switch (popover) {
    case 'eraser':
      return (
        <Popover anchor={anchor} onClose={close} width={270}>
          <Section title="Eraser">
            <Segmented
              value={st.eraser.mode}
              options={[{ value: 'stroke', label: 'Whole stroke', tip: 'Erases a whole stroke at a touch' }, { value: 'partial', label: 'Partial', tip: 'Erases only what is under the eraser' }]}
              onChange={(mode) => engine.setSettings((s) => ({ eraser: { ...s.eraser, mode } }))}
            />
          </Section>
          <Section title="Size">
            <div className="eraser-sizes">
              {ERASER_SIZES.map((r, i) => (
                <button key={r} type="button" className={st.eraser.size === i ? 'on' : ''} onClick={() => engine.setSettings((s) => ({ eraser: { ...s.eraser, size: i } }))} title={['Small', 'Medium', 'Large'][i]}>
                  <span style={{ width: r * 1.5 + 6, height: r * 1.5 + 6 }} />
                </button>
              ))}
            </div>
          </Section>
          <Toggle label="Scribble to erase" hint="A quick zigzag erases the ink under it" checked={st.scribbleErase} onChange={(scribbleErase) => engine.setSettings({ scribbleErase })} />
          <div className="pop-actions column">
            <button type="button" className="btn small" onClick={() => engine.ui.set({ dialog: 'clearMine', popover: null })}>Clear my ink on this page…</button>
            <button type="button" className="btn small danger" onClick={() => engine.ui.set({ dialog: 'clearPage', popover: null })}>Clear page…</button>
          </div>
        </Popover>
      );
    case 'select':
      return (
        <Popover anchor={anchor} onClose={close} width={240}>
          <Section title="Select by">
            <Segmented
              value={st.select.mode}
              options={[{ value: 'lasso', label: <><Lasso size={15} /> Lasso</> }, { value: 'rect', label: <><SquareDashed size={15} /> Box</> }]}
              onChange={(mode) => engine.setSettings({ select: { mode } })}
            />
          </Section>
          <p className="hint">Tap something to select it; Shift-click to add more. Locked images can only be selected with a tap.</p>
        </Popover>
      );
    case 'shape':
      return (
        <Popover anchor={anchor} onClose={close} width={284}>
          <div className="shape-grid">
            {SHAPES.map((s) => (
              <button key={s.kind} type="button" className={st.shape.kind === s.kind ? 'on' : ''} onClick={() => setShape({ kind: s.kind })}>
                {SHAPE_ICONS[s.kind]}<span>{s.label}</span>
              </button>
            ))}
          </div>
          <Section title="Outline">
            <Segmented
              value={st.shape.dashed ? 'dashed' : 'solid'}
              options={[{ value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }]}
              onChange={(v) => setShape({ dashed: v === 'dashed' })}
            />
          </Section>
          <Section title="Fill">
            <div className="swatches">
              <button type="button" className={`swatch none ${st.shape.fill === null ? 'on' : ''}`} title="No fill" style={{ width: 26, height: 26 }} onClick={() => setShape({ fill: null })} />
              {FILL_COLORS.map((c) => (
                <button key={c} type="button" className={`swatch ${st.shape.fill === c ? 'on' : ''}`} title={c} style={{ background: c, width: 26, height: 26 }} onClick={() => setShape({ fill: c })} />
              ))}
            </div>
            {st.shape.fill && (
              <Slider value={Math.round(st.shape.fillOpacity * 100)} min={10} max={100} step={5} label={`${Math.round(st.shape.fillOpacity * 100)}%`}
                onChange={(v) => setShape({ fillOpacity: v / 100 })} />
            )}
          </Section>
          <Toggle label="Snap to the page grid" checked={st.shape.snap} onChange={(snap) => setShape({ snap })} />
          <p className="hint">
            Drawn in the current pen's colour and size. Hold Shift for 15° lines, squares and circles.
            {st.keys.shape && <> Press {keyLabel(st.keys.shape)} again for the next shape.</>}
          </p>
        </Popover>
      );
    case 'insert':
      return (
        <Popover anchor={anchor} onClose={close} width={250}>
          <div className="menu">
            <button type="button" className="menu-item" onClick={() => { close(); onInsertImage(); }}><ImagePlus size={17} />Image…</button>
            <button type="button" className="menu-item" onClick={() => { close(); onImportPdf(); }}><FileUp size={17} />Pages from a PDF…</button>
          </div>
          <p className="hint pop-foot">You can also paste images with {MOD}+V or drop them onto the board.</p>
        </Popover>
      );
    case 'laser':
      return (
        <Popover anchor={anchor} onClose={close} width={220}>
          <Section title="Laser pointer">
            <Segmented value={st.laser.mode} options={[{ value: 'trail', label: 'Trail' }, { value: 'dot', label: 'Dot' }]} onChange={(mode) => engine.setSettings({ laser: { mode } })} />
          </Section>
        </Popover>
      );
    case 'text':
      return (
        <Popover anchor={anchor} onClose={close} width={260}>
          <Section title="Size">
            <div className="chip-row">
              {[16, 20, 24, 32, 48, 64].map((n) => (
                <button key={n} type="button" className={`chip ${st.text.fontSize === n ? 'on' : ''}`} onClick={() => engine.setSettings((s) => ({ text: { ...s.text, fontSize: n } }))}>{n}</button>
              ))}
            </div>
          </Section>
          <Section title="Colour"><Swatches colors={PEN_COLORS} value={st.text.color} onPick={(color) => engine.setSettings((s) => ({ text: { ...s.text, color } }))} dark={dark} /></Section>
          <p className="hint">Tap the board to add text. Double-tap text to edit it.</p>
        </Popover>
      );
  }
  return null;
}

export function Toolbar({ onInsertImage, onImportPdf }: { onInsertImage: () => void; onImportPdf: () => void }) {
  const engine = useEngine();
  const tool = useUI((s) => s.tool);
  const settings = useUI((s) => s.settings);
  const canUndo = useUI((s) => s.canUndo);
  const canRedo = useUI((s) => s.canRedo);
  const popover = useUI((s) => s.popover);
  const heldTool = useUI((s) => s.heldTool);
  const dark = settings.dark;
  const anchors = useRef<Record<string, HTMLElement | null>>({});
  const [, force] = useState(0);
  const dragFrom = useRef<number | null>(null);
  const close = useCallback(() => engine.ui.set({ popover: null }), [engine]);
  const anchor = (key: string) => (el: HTMLButtonElement | null) => { anchors.current[key] = el; };
  /** " (E)" after a tool's name, or nothing when its shortcut was cleared */
  const key = (a: KeyAction) => (settings.keys[a] ? ` (${keyLabel(settings.keys[a])})` : '');
  const shapeName = SHAPES.find((s) => s.kind === settings.shape.kind)?.label ?? 'Shapes';

  // tapping the tool that is already selected opens its settings
  const pick = (t: ToolId) => {
    if (tool === t) { engine.ui.set({ popover: popover === t ? null : t }); force((n) => n + 1); } else engine.setTool(t);
  };
  const laserOn = tool === 'laser' || heldTool === 'laser';
  const pickFav = (i: number) => {
    if (tool === 'pen' && settings.activeFav === i) {
      engine.ui.set({ popover: popover === `fav:${i}` ? null : `fav:${i}` });
      force((n) => n + 1);
    } else engine.selectFav(i);
  };
  const addFav = () => {
    if (settings.favs.length >= 15) return;
    const base = settings.favs[settings.activeFav] ?? settings.favs[0];
    engine.setSettings((s) => ({ favs: [...s.favs, { ...base, id: nanoid(6) }], activeFav: s.favs.length }));
    engine.setTool('pen');
    // open the new pen's settings once its button exists
    requestAnimationFrame(() => { engine.ui.set({ popover: `fav:${settings.favs.length}` }); force((n) => n + 1); });
  };
  const dropFav = (to: number) => {
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null || from === to) return;
    engine.setSettings((s) => {
      const favs = [...s.favs];
      const [moved] = favs.splice(from, 1);
      favs.splice(to, 0, moved);
      const activeId = s.favs[s.activeFav]?.id;
      return { favs, activeFav: Math.max(0, favs.findIndex((f) => f.id === activeId)) };
    });
  };

  return (
    <div className="toolbar" role="toolbar" aria-label="Drawing tools">
      <div className="tool-group">
        <IconBtn tip={`Undo (${MOD}+Z)`} disabled={!canUndo} onClick={() => engine.undo()}><Undo2 size={20} /></IconBtn>
        <IconBtn tip={`Redo (${MOD}+Shift+Z)`} disabled={!canRedo} onClick={() => engine.redo()}><Redo2 size={20} /></IconBtn>
      </div>
      <div className={`tool-group favs ${settings.favs.length > 10 ? 'many' : ''}`} onDragOver={(e) => e.preventDefault()}>
        {settings.favs.map((f, i) => (
          <button
            key={f.id} type="button" ref={anchor(`fav:${i}`)} draggable
            className={`fav ${tool === 'pen' && settings.activeFav === i ? 'active' : ''}`}
            data-tip={`${PEN_NAMES[f.pen]} ${f.size}px${i < 9 ? ` (${i + 1})` : ''}. Tap again to change it.`}
            aria-label={`Pen ${i + 1}: ${PEN_NAMES[f.pen]}`}
            onClick={() => pickFav(i)}
            onDragStart={(e) => { dragFrom.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); dropFav(i); }}
          >
            <PenIcon pen={f.pen} color={f.color} dark={dark} />
          </button>
        ))}
        {settings.favs.length < 15 && <IconBtn tip="Add a pen" onClick={addFav} className="add-fav"><Plus size={18} /></IconBtn>}
      </div>
      <div className="tool-group">
        <IconBtn tip={`Eraser${key('eraser')}`} active={tool === 'eraser'} onClick={() => pick('eraser')} btnRef={anchor('eraser')}><Eraser size={20} /></IconBtn>
        <IconBtn tip={`Select${key('select')}`} active={tool === 'select'} onClick={() => pick('select')} btnRef={anchor('select')}><Lasso size={20} /></IconBtn>
      </div>
      <div className="tool-group">
        <IconBtn tip={`Shapes: ${shapeName}${key('shape')}`} active={tool === 'shape'} onClick={() => pick('shape')} btnRef={anchor('shape')}>
          {SHAPE_ICONS[settings.shape.kind] ?? <Shapes size={20} />}
        </IconBtn>
        <IconBtn tip={`Tidy hand-drawn shapes: ${settings.inkToShape ? 'on' : 'off'}`} active={settings.inkToShape} onClick={() => engine.setSettings({ inkToShape: !settings.inkToShape })} className="toggle-btn"><Sparkles size={20} /></IconBtn>
        <IconBtn tip={`Text${key('text')}`} active={tool === 'text'} onClick={() => pick('text')} btnRef={anchor('text')}><Type size={20} /></IconBtn>
        <IconBtn tip={`Laser pointer${key('laser')}`} active={laserOn} onClick={() => pick('laser')} btnRef={anchor('laser')}><Zap size={20} /></IconBtn>
      </div>
      <div className="tool-group">
        <IconBtn
          tip="Insert an image or PDF" active={popover === 'insert'} btnRef={anchor('insert')}
          onClick={() => { engine.ui.set({ popover: popover === 'insert' ? null : 'insert' }); force((n) => n + 1); }}
        >
          <ImagePlus size={20} />
        </IconBtn>
      </div>
      <ToolPopovers anchors={anchors.current} close={close} onInsertImage={onInsertImage} onImportPdf={onImportPdf} />
    </div>
  );
}

/** Small floating bar for Focus / presentation mode. */
export function FocusBar() {
  const engine = useEngine();
  const tool = useUI((s) => s.tool);
  const heldTool = useUI((s) => s.heldTool);
  const settings = useUI((s) => s.settings);
  const canUndo = useUI((s) => s.canUndo);
  const canRedo = useUI((s) => s.canRedo);
  const key = (a: KeyAction) => (settings.keys[a] ? ` (${keyLabel(settings.keys[a])})` : '');
  return (
    <div className="focusbar" role="toolbar" aria-label="Focus mode tools">
      {settings.favs.map((f, i) => (
        <button key={f.id} type="button" className={`fav ${tool === 'pen' && settings.activeFav === i ? 'active' : ''}`} aria-label={`Pen ${i + 1}`} onClick={() => engine.selectFav(i)}>
          <PenIcon pen={f.pen} color={f.color} dark={settings.dark} />
        </button>
      ))}
      <span className="sep" />
      <IconBtn tip={`Eraser${key('eraser')}`} active={tool === 'eraser'} onClick={() => engine.setTool('eraser')}><Eraser size={19} /></IconBtn>
      <IconBtn tip={`Select${key('select')}`} active={tool === 'select'} onClick={() => engine.setTool('select')}><Lasso size={19} /></IconBtn>
      <IconBtn tip={`Laser pointer${key('laser')}`} active={tool === 'laser' || heldTool === 'laser'} onClick={() => engine.setTool('laser')}><Zap size={19} /></IconBtn>
      <IconBtn tip={`Undo (${MOD}+Z)`} disabled={!canUndo} onClick={() => engine.undo()}><Undo2 size={19} /></IconBtn>
      <IconBtn tip="Redo" disabled={!canRedo} onClick={() => engine.redo()}><Redo2 size={19} /></IconBtn>
      <span className="sep" />
      <IconBtn tip={`Leave focus mode${key('focus')}`} onClick={() => engine.ui.set({ focus: false })}><Minimize2 size={19} /></IconBtn>
    </div>
  );
}
