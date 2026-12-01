import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minus, PanelLeftOpen, Plus, Scan } from 'lucide-react';
import { textSize } from '../../../shared/geometry';
import { Engine } from '../engine/Engine';
import { FONT, resolveColor } from '../engine/render';
import { initialUI, keyLabel, Store, type UIState } from '../engine/store';
import { Ctx, IconBtn, MOD, useEngine, useUI } from './common';
import { Dialogs } from './Dialogs';
import { SelectionBar } from './SelectionBar';
import { Sidebar } from './Sidebar';
import { FocusBar, Toolbar } from './Toolbar';
import { TopRight } from './TopRight';
import { DEFAULT_TITLE } from '../../../shared/types';
import { pickFiles, rememberBoard } from './util';

interface BoardProps {
  notebookId: string;
  name: string;
  userId: string;
  passcode: string;
  onExit: () => void;
  onBadPasscode: () => void;
  /** the board was deleted (by me or someone else): back to the start page with this message */
  onDeleted: (message: string) => void;
  /** a name typed on the start page for this new board */
  initialTitle?: string;
  onTitleUsed?: () => void;
}

export function Board({ notebookId, name, userId, passcode, onExit, onBadPasscode, onDeleted, initialTitle, onTitleUsed }: BoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const [ctx, setCtx] = useState<{ engine: Engine; ui: Store<UIState> } | null>(null);

  useEffect(() => {
    const ui = new Store<UIState>(initialUI(name, userId));
    const engine = new Engine(host.current!, ui, { notebookId, userId, name, passcode });
    setCtx({ engine, ui });
    // handle for debugging from the browser console
    (window as unknown as { mathboard?: Engine }).mathboard = engine;

    // keep the browser's own zoom and file-drop navigation away from the app
    const wheel = (ev: WheelEvent) => { if (ev.ctrlKey || ev.metaKey) ev.preventDefault(); };
    const gesture = (ev: Event) => ev.preventDefault();
    const dragOver = (ev: DragEvent) => ev.preventDefault();
    const drop = (ev: DragEvent) => {
      ev.preventDefault();
      if ((ev.target as HTMLElement | null)?.tagName === 'CANVAS') return; // the board handles its own drops
      const files = Array.from(ev.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
      void engine.insertImages(files);
    };
    const beforeUnload = (ev: BeforeUnloadEvent) => {
      if (engine.sync.pending.length) { ev.preventDefault(); ev.returnValue = ''; }
    };
    window.addEventListener('wheel', wheel, { passive: false });
    document.addEventListener('gesturestart', gesture);
    window.addEventListener('dragover', dragOver);
    window.addEventListener('drop', drop);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('wheel', wheel);
      document.removeEventListener('gesturestart', gesture);
      window.removeEventListener('dragover', dragOver);
      window.removeEventListener('drop', drop);
      window.removeEventListener('beforeunload', beforeUnload);
      setCtx(null);
      engine.destroy();
    };
  }, [notebookId, name, userId, passcode]);

  return (
    <div className="app">
      <Ctx.Provider value={ctx as never}>
        {ctx && <TopBar onExit={onExit} />}
        <div className="main">
          {ctx && <Sidebar />}
          <div className="board-wrap">
            <div className="board" ref={host} />
            {ctx && <Overlays onExit={onExit} onBadPasscode={onBadPasscode} />}
          </div>
        </div>
        {ctx && <Dialogs />}
        {ctx && <Toasts />}
        {ctx && <TitleSync notebookId={notebookId} />}
        {ctx && initialTitle && <InitialTitle title={initialTitle} onUsed={onTitleUsed} />}
        {ctx && <DeletedWatch notebookId={notebookId} onDeleted={onDeleted} />}
        <Tooltips />
      </Ctx.Provider>
    </div>
  );
}

/** Keeps the browser tab title and the "recent boards" list in step with the board's name. */
function TitleSync({ notebookId }: { notebookId: string }) {
  const title = useUI((s) => s.title);
  const ready = useUI((s) => s.ready);
  const conn = useUI((s) => s.conn);
  const engine = useEngine();
  useEffect(() => {
    const named = !!title && title !== DEFAULT_TITLE;
    document.title = named ? `${title} — MathBoard` : `MathBoard — ${notebookId}`;
    if (ready) rememberBoard(notebookId, named ? title : undefined);
  }, [title, ready, notebookId]);
  // after an outage (shown by ConnBanner), say when it is over
  const lost = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (conn !== 'connected') lost.current = true;
    else if (lost.current) { lost.current = false; engine.toast('Back online. Everything is synced.'); }
  }, [conn, ready, engine]);
  return null;
}

/** Names a just-created board with the name typed on the start page, once it has opened. */
function InitialTitle({ title, onUsed }: { title: string; onUsed?: () => void }) {
  const engine = useEngine();
  const ready = useUI((s) => s.ready);
  const current = useUI((s) => s.title);
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    // only a board nobody has named yet (the code could, in theory, belong to an existing board)
    if (!current || current === DEFAULT_TITLE) engine.setTitle(title);
    onUsed?.();
  }, [ready, current, title, engine, onUsed]);
  return null;
}

/** Leaves the board once it has been deleted, saying by whom. */
function DeletedWatch({ notebookId, onDeleted }: { notebookId: string; onDeleted: (message: string) => void }) {
  const deleted = useUI((s) => s.deleted);
  const title = useUI((s) => s.title);
  useEffect(() => {
    if (!deleted) return;
    const name = title && title !== DEFAULT_TITLE ? `“${title}”` : `Board ${notebookId}`;
    onDeleted(deleted.refused ? `Board ${notebookId} was deleted. You can restore it from “Recently deleted” below.`
      : deleted.mine ? `${name} was deleted.`
        : deleted.by ? `${name} was deleted by ${deleted.by}.` : `${name} was deleted.`);
  }, [deleted, title, notebookId, onDeleted]);
  return null;
}

function useInsertImage() {
  const engine = useEngine();
  return useCallback(() => {
    void pickFiles('image/png,image/jpeg,image/gif,image/webp,image/*', true).then((files) => engine.insertImages(files));
  }, [engine]);
}

/** Choose a PDF, then pick its pages in the import dialog. */
function useImportPdf() {
  const engine = useEngine();
  return useCallback(() => {
    void pickFiles('application/pdf,.pdf').then(([file]) => { if (file) engine.ui.set({ pendingFile: file, dialog: 'pdf' }); });
  }, [engine]);
}

function TopBar({ onExit }: { onExit: () => void }) {
  const focus = useUI((s) => s.focus);
  const dark = useUI((s) => s.settings.dark);
  const insertImage = useInsertImage();
  const importPdf = useImportPdf();
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  if (focus) return null;
  return (
    <header className="topbar">
      <Toolbar onInsertImage={insertImage} onImportPdf={importPdf} />
      <TopRight onExit={onExit} />
    </header>
  );
}

function Overlays({ onExit, onBadPasscode }: { onExit: () => void; onBadPasscode: () => void }) {
  const ready = useUI((s) => s.ready);
  const fatal = useUI((s) => s.fatal);
  const focus = useUI((s) => s.focus);

  useEffect(() => { if (fatal === 'passcode') onBadPasscode(); }, [fatal, onBadPasscode]);

  if (fatal) {
    return (
      <div className="center-note">
        <strong style={{ color: 'var(--text)', fontSize: 16 }}>Can’t open this board</strong>
        <span>
          {fatal === 'passcode' ? 'The passcode wasn’t accepted.'
            : fatal === 'rate' ? 'Too many wrong passcodes from this network. Try again in a few minutes.'
              : 'The server turned the connection down. Check the link and try again.'}
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn primary" onClick={() => location.reload()}>Try again</button>
          <button type="button" className="btn" onClick={onExit}>Back to start</button>
        </div>
      </div>
    );
  }
  return (
    <>
      {!ready && <div className="center-note"><div className="spinner" />Opening board…</div>}
      <TextEditor />
      <SelectionBar />
      {focus && <FocusBar />}
      <div className={`banners ${focus ? 'below-focusbar' : ''}`}>
        <ConnBanner />
        <FollowBanner />
      </div>
      <Pager />
      <ZoomControls />
    </>
  );
}

/** The plain-text box editor: a textarea laid exactly over where the text is drawn. */
function TextEditor() {
  const engine = useEngine();
  const te = useUI((s) => s.textEdit);
  const dark = useUI((s) => s.settings.dark);
  const ref = useRef<HTMLTextAreaElement>(null);
  const key = te?.key;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || key === undefined) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [key]);

  // follow the camera while the box is open (pan / zoom do not go through React)
  useEffect(() => {
    if (key === undefined) return;
    let raf = 0;
    const place = () => {
      const el = ref.current, cur = engine.ui.get().textEdit;
      if (el && cur) {
        const z = engine.cam.zoom;
        const [sx, sy] = engine.toScreen(cur.x, cur.y);
        const size = textSize({ text: cur.text || ' ', fontSize: cur.fontSize });
        el.style.fontSize = `${cur.fontSize * z}px`;
        el.style.width = `${Math.ceil((size.w + cur.fontSize * 1.2) * z)}px`;
        el.style.height = `${Math.ceil(size.h * z) + 2}px`;
        el.style.transform = `translate(${sx}px, ${sy}px)${cur.rotation ? ` rotate(${cur.rotation}rad)` : ''}`;
      }
      raf = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [engine, key]);

  if (!te) return null;
  return (
    <textarea
      key={te.key} ref={ref} className="text-edit" value={te.text} maxLength={5000} spellCheck={false} autoCapitalize="off"
      style={{ color: resolveColor(te.color, dark), fontFamily: FONT, caretColor: resolveColor(te.color, dark) }}
      onChange={(e) => {
        const cur = engine.ui.get().textEdit;
        if (cur) engine.ui.set({ textEdit: { ...cur, text: e.target.value } });
      }}
      onBlur={() => {
        const cur = engine.ui.get().textEdit;
        if (cur && cur.key === te.key) engine.commitText(cur.text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.currentTarget.blur(); }
        e.stopPropagation();
      }}
    />
  );
}

function ZoomControls() {
  const engine = useEngine();
  const zoom = useUI((s) => s.zoom);
  const focus = useUI((s) => s.focus);
  const focusKey = useUI((s) => s.settings.keys.focus);
  return (
    <div className="float zoom">
      <IconBtn tip={`Zoom out (${MOD}+−)`} onClick={() => engine.zoomStep(-1)}><Minus size={18} /></IconBtn>
      <button type="button" className="pct" data-tip={`Reset to 100% (${MOD}+0)`} aria-label="Reset zoom" onClick={() => engine.resetZoom()}>{Math.round(zoom * 100)}%</button>
      <IconBtn tip={`Zoom in (${MOD}++)`} onClick={() => engine.zoomStep(1)}><Plus size={18} /></IconBtn>
      <IconBtn tip="Fit everything on the page" onClick={() => engine.fitContent()}><Scan size={18} /></IconBtn>
      {!focus && <IconBtn tip={`Focus mode${focusKey ? ` (${keyLabel(focusKey)})` : ''}`} onClick={() => engine.ui.set({ focus: true, popover: null })}><Maximize2 size={17} /></IconBtn>}
    </div>
  );
}

function Pager() {
  const engine = useEngine();
  const pages = useUI((s) => s.pages);
  const pageId = useUI((s) => s.pageId);
  const sidebar = useUI((s) => s.settings.sidebar);
  const focus = useUI((s) => s.focus);
  const i = pages.findIndex((p) => p.id === pageId);
  if (i < 0) return null;
  return (
    <div className="float pager">
      {!sidebar && !focus && <IconBtn tip="Show pages" onClick={() => engine.setSettings({ sidebar: true })}><PanelLeftOpen size={18} /></IconBtn>}
      <IconBtn tip="Previous page (PageUp)" disabled={i === 0} onClick={() => engine.stepPage(-1)}><ChevronLeft size={18} /></IconBtn>
      <span className="where" data-tip={pages[i].title}>{i + 1} / {pages.length}</span>
      <IconBtn tip="Next page (PageDown)" disabled={i === pages.length - 1} onClick={() => engine.stepPage(1)}><ChevronRight size={18} /></IconBtn>
    </div>
  );
}

/** Connection trouble, said in words over the board (the top bar only has room for a coloured dot). */
function ConnBanner() {
  const conn = useUI((s) => s.conn);
  const ready = useUI((s) => s.ready);
  const [show, setShow] = useState(false);
  // a blip shorter than a second and a half is not worth a banner
  useEffect(() => {
    if (conn === 'connected' || !ready) { setShow(false); return; }
    const t = window.setTimeout(() => setShow(true), 1500);
    return () => window.clearTimeout(t);
  }, [conn, ready]);
  if (!show || conn === 'connected') return null;
  return (
    <div className={`banner conn ${conn}`} role="status">
      {conn === 'offline' ? 'You’re offline.' : 'Reconnecting…'} Keep writing; your changes sync when the connection is back.
    </div>
  );
}

function FollowBanner() {
  const engine = useEngine();
  const following = useUI((s) => s.following);
  const users = useUI((s) => s.users);
  if (!following) return null;
  const u = users.find((x) => x.sid === following);
  return (
    <div className="banner" style={{ background: u?.color }}>
      Following {u?.name ?? 'collaborator'}
      <button type="button" onClick={() => engine.stopFollow()}>Stop</button>
    </div>
  );
}

function Toasts() {
  const toasts = useUI((s) => s.toasts);
  if (!toasts.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span>{t.msg}</span>
          {t.action && <button type="button" className="toast-action" onClick={t.action.run}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/** One shared tooltip for every element carrying a `data-tip` attribute. */
function Tooltips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    let cur: Element | null = null;
    const hide = () => { cur = null; window.clearTimeout(timer); setTip(null); };
    const over = (ev: PointerEvent) => {
      const el = (ev.target as Element | null)?.closest?.('[data-tip]') ?? null;
      if (el === cur) return;
      hide();
      if (!el || ev.pointerType === 'touch') return;
      cur = el;
      timer = window.setTimeout(() => {
        if (!el.isConnected) return;
        const text = el.getAttribute('data-tip');
        if (!text) return;
        const r = el.getBoundingClientRect();
        const half = Math.min(window.innerWidth / 2 - 4, text.length * 3.3 + 10);
        const x = Math.max(half + 4, Math.min(window.innerWidth - half - 4, r.left + r.width / 2));
        const below = r.bottom + 34 < window.innerHeight;
        setTip({ text, x, y: below ? r.bottom + 6 : r.top - 30 });
      }, 420);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);
  if (!tip) return null;
  return <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>;
}
