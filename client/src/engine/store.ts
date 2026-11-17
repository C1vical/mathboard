import { useSyncExternalStore } from 'react';
import type { Background, BoardObject, Crop, PenType, PresenceUser } from '../../../shared/types';

export type ToolId = 'pen' | 'eraser' | 'select' | 'shape' | 'laser' | 'text';

/** Actions with a single-key shortcut that can be changed in Settings. */
export type KeyAction = 'pen' | 'eraser' | 'select' | 'shape' | 'laser' | 'text' | 'focus' | 'thinner' | 'thicker' | 'help';
export const KEY_ACTIONS: { id: KeyAction; label: string }[] = [
  { id: 'pen', label: 'Pen (the last one used)' },
  { id: 'eraser', label: 'Eraser (again: stroke ↔ partial)' },
  { id: 'select', label: 'Select' },
  { id: 'shape', label: 'Shapes (again: next shape, Shift: previous)' },
  { id: 'laser', label: 'Laser pointer (hold: only while held)' },
  { id: 'text', label: 'Text' },
  { id: 'focus', label: 'Focus mode' },
  { id: 'thinner', label: 'Thinner pen' },
  { id: 'thicker', label: 'Thicker pen' },
  { id: 'help', label: 'Shortcut list' },
];
export const DEFAULT_KEYS: Record<KeyAction, string> = {
  pen: 'p', eraser: 'e', select: 'v', shape: 'r', laser: 'l', text: 't', focus: 'f', thinner: '[', thicker: ']', help: '?',
};

/** The key a shortcut is stored as: one character, lower-case. '' for keys that cannot be a shortcut. */
export function keyOf(ev: { key: string }): string {
  return ev.key.length === 1 && ev.key !== ' ' ? ev.key.toLowerCase() : '';
}
/** Keys that already do something else: 1–9 pick pens. */
export const isReservedKey = (k: string) => k >= '1' && k <= '9';
export function actionForKey(keys: Record<KeyAction, string>, k: string): KeyAction | null {
  if (!k) return null;
  for (const a of KEY_ACTIONS) if (keys[a.id] === k) return a.id;
  return null;
}
/** Shown on screen: letters in capitals. */
export const keyLabel = (k: string) => (k ? k.toUpperCase() : '—');
export type ShapeTool = 'line' | 'arrow' | 'doubleArrow' | 'rect' | 'ellipse' | 'triangle' | 'rightTriangle';
/** The shapes offered, in menu order (pressing the shape key again steps through them). */
export const SHAPES: { kind: ShapeTool; label: string }[] = [
  { kind: 'line', label: 'Line' },
  { kind: 'arrow', label: 'Arrow' },
  { kind: 'rect', label: 'Rectangle' },
  { kind: 'ellipse', label: 'Circle' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'rightTriangle', label: 'Right angle' },
];

/** Pen types that can be chosen for a pen. (Older boards may still hold highlighter strokes; they are drawn as before.) */
export type FavPen = Exclude<PenType, 'highlighter'>;
export const FAV_PENS: FavPen[] = ['ballpoint', 'fountain', 'pencil', 'marker'];

export interface PenFav { id: string; pen: FavPen; color: string; size: number; stab: number }

export interface Settings {
  favs: PenFav[];
  activeFav: number;
  eraser: { mode: 'stroke' | 'partial'; size: number };
  shape: { kind: ShapeTool; dashed: boolean; fill: string | null; fillOpacity: number; snap: boolean };
  select: { mode: 'lasso' | 'rect' };
  laser: { mode: 'trail' | 'dot' };
  text: { fontSize: number; color: string };
  keys: Record<KeyAction, string>;
  inkToShape: boolean;
  scribbleErase: boolean;
  drawWithFinger: boolean;
  autoLockImages: boolean;
  dark: boolean;
  sidebar: boolean;
  recentColors: string[];
  /** version of the saved settings, for one-time fixes of older saves */
  v: number;
}

export const PEN_COLORS = [
  'ink', '#868e96', '#e03131', '#f76707', '#f59f00', '#f8d800', '#2f9e44', '#12b886',
  '#1098ad', '#1971c2', '#4263eb', '#7048e8', '#ae3ec9', '#d6336c', '#8d5524', '#ffffff',
];
/** soft colours for shape fills */
export const FILL_COLORS = ['#ffe8a3', '#ffc9c9', '#ffd8a8', '#c3fae8', '#b2f2bb', '#a5d8ff', '#d0bfff', '#e9ecef'];
export const SIZE_PRESETS: Record<FavPen, number[]> = {
  ballpoint: [1.5, 2.5, 3.5, 5, 8],
  fountain: [2.5, 4, 6, 9, 13],
  pencil: [2, 3, 4.5, 7, 10],
  marker: [5, 8, 12, 18, 26],
};
export const ERASER_SIZES = [8, 16, 30]; // radius, screen px

const SETTINGS_VERSION = 3;

export const defaultSettings = (): Settings => ({
  favs: [
    { id: 'f1', pen: 'ballpoint', color: 'ink', size: 2.5, stab: 30 },
    { id: 'f2', pen: 'ballpoint', color: '#1971c2', size: 2.5, stab: 30 },
    { id: 'f3', pen: 'ballpoint', color: '#e03131', size: 2.5, stab: 30 },
    { id: 'f4', pen: 'ballpoint', color: '#2f9e44', size: 2.5, stab: 30 },
    { id: 'f5', pen: 'pencil', color: 'ink', size: 3, stab: 30 },
  ],
  activeFav: 0,
  eraser: { mode: 'stroke', size: 1 },
  shape: { kind: 'line', dashed: false, fill: null, fillOpacity: 0.25, snap: true },
  select: { mode: 'lasso' },
  laser: { mode: 'trail' },
  text: { fontSize: 24, color: 'ink' },
  keys: { ...DEFAULT_KEYS },
  inkToShape: true,
  scribbleErase: false,
  drawWithFinger: false,
  autoLockImages: true,
  dark: false,
  sidebar: true,
  recentColors: [],
  v: SETTINGS_VERSION,
});

const KEY = 'mathboard.settings.v1';

/** Saved shortcuts: anything unusable or taken twice falls back to the default. */
function cleanKeys(saved: unknown): Record<KeyAction, string> {
  const out = { ...DEFAULT_KEYS };
  if (!saved || typeof saved !== 'object') return out;
  const mine = new Set<KeyAction>();
  const taken = new Set<string>();
  for (const { id } of KEY_ACTIONS) {
    const k = (saved as Record<string, unknown>)[id];
    if (typeof k !== 'string' || (k !== '' && (k.length !== 1 || isReservedKey(k) || taken.has(k)))) continue;
    out[id] = k;
    mine.add(id);
    if (k) taken.add(k);
  }
  // a default key that a changed shortcut now uses is left unset rather than shared
  for (const { id } of KEY_ACTIONS) if (!mine.has(id) && taken.has(out[id])) out[id] = '';
  return out;
}

/** First visit (nothing saved yet): start from the system's light / dark preference. */
function systemDark(): boolean {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches; } catch { return false; }
}

export function loadSettings(): Settings {
  flushSettings();
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...d, dark: systemDark() };
    const s = JSON.parse(raw) as Partial<Settings>;
    const merged: Settings = {
      ...d, ...s,
      eraser: { ...d.eraser, ...s.eraser }, shape: { ...d.shape, ...s.shape },
      select: { ...d.select, ...s.select }, laser: { ...d.laser, ...s.laser },
      text: { ...d.text, ...s.text }, keys: cleanKeys(s.keys),
    };
    if (!Array.isArray(merged.favs) || !merged.favs.length) merged.favs = d.favs;
    // there is no highlighter any more: the default highlighter pen of older saves is dropped, and
    // one someone added themselves becomes a marker in the same colour
    const old = merged.favs as { id?: string; pen: PenType }[];
    const i = old.findIndex((f) => f?.id === 'f6' && f.pen === 'highlighter');
    if (!(Number(s.v) >= 2) && i >= 0 && old.length > 1) {
      merged.favs = merged.favs.filter((_, j) => j !== i);
      if (merged.activeFav > i) merged.activeFav--;
    }
    merged.favs = merged.favs.map((f) => ((f.pen as PenType) === 'highlighter' ? { ...f, pen: 'marker', size: Math.min(f.size, 26) } : f));
    // settings of removed tools
    for (const k of ['hl', 'rulerKind', 'space', 'axes', 'tape']) delete (merged as unknown as Record<string, unknown>)[k];
    delete (merged.eraser as { hlOnly?: boolean }).hlOnly;
    merged.v = SETTINGS_VERSION;
    merged.activeFav = Math.max(0, Math.min(merged.favs.length - 1, merged.activeFav | 0));
    return merged;
  } catch {
    return { ...d, dark: systemDark() };
  }
}

// Saving is batched: dragging a slider or the colour picker changes settings many times a second.
let unsaved: Settings | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** Writes any batched settings change now (also done when the page is hidden or closed). */
export function flushSettings() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!unsaved) return;
  try { localStorage.setItem(KEY, JSON.stringify(unsaved)); } catch { /* storage full or blocked */ }
  unsaved = null;
}

export function saveSettings(s: Settings) {
  unsaved = s;
  if (!saveTimer) saveTimer = setTimeout(flushSettings, 300);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushSettings);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSettings(); });
}

export interface SelInfo {
  ids: string[];
  /** selection bounds in screen (CSS px) coordinates relative to the board */
  rect: { x: number; y: number; w: number; h: number };
  allLocked: boolean;
  anyLocked: boolean;
  hasColor: boolean;
  hasSize: boolean;
  /** the selection contains at least one shape (dashed / fill can be edited) */
  hasShape: boolean;
  single: BoardObject | null;
}

export interface TextEdit {
  /** unique per editing session, so the editor remounts and refocuses */
  key: number;
  id: string | null;
  x: number; y: number; // world
  text: string;
  fontSize: number;
  color: string;
  rotation: number;
}

export interface Toast { id: number; msg: string; kind: 'info' | 'error'; action?: { label: string; run: () => void } }

export type ExportKind = 'png' | 'pdf';
/** an image being cropped: `rect` is the crop in fractions of the whole source image */
export interface CropEdit { id: string; rect: Crop }
export interface PageInfo { id: string; title: string; background: Background; count: number }

export interface UIState {
  ready: boolean;
  fatal: string | null;
  tool: ToolId;
  /** a tool that is active only while a key is held (hold L for the laser) */
  heldTool: ToolId | null;
  settings: Settings;
  /** the notebook's name (shown in the top bar, the tab title and export file names) */
  title: string;
  pages: PageInfo[];
  pageId: string;
  users: PresenceUser[];
  me: { sid: string; userId: string; name: string; color: string };
  conn: 'connected' | 'reconnecting' | 'offline';
  saving: boolean;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  sel: SelInfo | null;
  /** true while the selection is being dragged / resized / rotated */
  selBusy: boolean;
  popover: string | null;
  textEdit: TextEdit | null;
  following: string | null;
  focus: boolean;
  toasts: Toast[];
  restore: { reason: 'empty' | 'older' } | null;
  dialog: null | 'shortcuts' | 'settings' | 'pdf' | 'clearPage' | 'clearMine' | 'importJson' | 'export' | 'deleteBoard';
  /**
   * The board was deleted. `by`: who deleted it ('' when not known); `mine` when it was me;
   * `refused` when it was already deleted before it could be opened.
   */
  deleted: { by: string; mine: boolean; refused: boolean } | null;
  /** what the export dialog was opened for */
  exportKind: ExportKind;
  crop: CropEdit | null;
  /** the file chosen for the 'pdf' / 'importJson' dialogs */
  pendingFile: File | null;
}

type Listener = () => void;

export class Store<T> {
  private listeners = new Set<Listener>();
  constructor(private state: T) {}
  get = (): T => this.state;
  set = (patch: Partial<T> | ((s: T) => Partial<T>)) => {
    const p = typeof patch === 'function' ? patch(this.state) : patch;
    let changed = false;
    for (const k in p) if (p[k] !== this.state[k]) { changed = true; break; }
    if (!changed) return;
    this.state = { ...this.state, ...p };
    for (const l of this.listeners) l();
  };
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  };
}

/** Subscribe to a slice. Selectors must return a stable reference (a field of the state). */
export function useStore<T, S>(store: Store<T>, selector: (s: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}

export function initialUI(name: string, userId: string): UIState {
  return {
    ready: false, fatal: null, tool: 'pen', heldTool: null, settings: loadSettings(), title: '', pages: [], pageId: '',
    users: [], me: { sid: '', userId, name, color: '#1971c2' }, conn: 'reconnecting', saving: false, zoom: 1,
    canUndo: false, canRedo: false, sel: null, selBusy: false,
    popover: null, textEdit: null, following: null, focus: false, toasts: [], restore: null,
    dialog: null, pendingFile: null, exportKind: 'pdf', crop: null, deleted: null,
  };
}
