import { useEffect, useRef, useState } from 'react';
import { DEFAULT_EXPORT, exportPagePng, exportPdf, importNotebookJson, type ExportOptions } from '../engine/exporter';
import { importPdfPages, openPdf, type OpenPdf } from '../engine/pdfImport';
import { defaultSettings } from '../engine/store';
import { DEFAULT_TITLE } from '../../../shared/types';
import { Dialog, MOD, Section, Segmented, Toggle, useEngine, useUI } from './common';
import { ShortcutsDialog } from './Shortcuts';
import { ls } from './util';

export function Dialogs() {
  const engine = useEngine();
  const dialog = useUI((s) => s.dialog);
  const restore = useUI((s) => s.restore);
  const close = () => engine.ui.set({ dialog: null, pendingFile: null });

  if (restore) return <RestoreDialog reason={restore.reason} />;
  switch (dialog) {
    case 'shortcuts':
      return <ShortcutsDialog onClose={close} />;
    case 'settings':
      return <SettingsDialog onClose={close} />;
    case 'clearPage':
      return (
        <Dialog
          title="Clear this page?" onClose={close} width={400}
          actions={<>
            <button type="button" className="btn" onClick={close}>Cancel</button>
            <button type="button" className="btn danger solid" onClick={() => { engine.clearPage(); close(); }}>Clear page</button>
          </>}
        >
          <p>Removes everything on this page (ink, images and text) for everyone. Undo ({MOD}+Z) brings it back.</p>
        </Dialog>
      );
    case 'clearMine':
      return (
        <Dialog
          title="Clear my ink on this page?" onClose={close} width={400}
          actions={<>
            <button type="button" className="btn" onClick={close}>Cancel</button>
            <button type="button" className="btn danger solid" onClick={() => { engine.clearMyInk(); close(); }}>Clear my ink</button>
          </>}
        >
          <p>Removes only the ink and shapes you drew. Everyone else’s work and all images stay. Undo ({MOD}+Z) brings it back.</p>
        </Dialog>
      );
    case 'export':
      return <ExportDialog onClose={close} />;
    case 'pdf':
      return <PdfDialog onClose={close} />;
    case 'importJson':
      return <ImportJsonDialog onClose={close} />;
    case 'deleteBoard':
      return <DeleteBoardDialog onClose={close} />;
    default:
      return null;
  }
}

/** Deletes the whole board for everyone; anyone else on it is sent to the start page. */
function DeleteBoardDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const title = useUI((s) => s.title);
  const users = useUI((s) => s.users);
  const me = useUI((s) => s.me);
  const pages = useUI((s) => s.pages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const named = !!title && title !== DEFAULT_TITLE;
  const others = [...new Set(users.filter((u) => u.sid !== me.sid).map((u) => u.name))];
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await engine.deleteBoard(); // on success the board closes and this dialog with it
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={named ? `Delete “${title}”?` : 'Delete this board?'} onClose={busy ? undefined : onClose} width={440}
      actions={<>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className="btn danger solid" disabled={busy} onClick={() => void run()}>{busy ? 'Deleting…' : 'Delete board'}</button>
      </>}
    >
      <p>The board and {pages.length === 1 ? 'its page' : `all ${pages.length} pages`} and images are deleted for everyone who has the link.</p>
      {others.length > 0 && (
        <p><strong>{others.join(', ')}</strong> {others.length === 1 ? 'is' : 'are'} on it now and will be sent back to the start page.</p>
      )}
      <p className="hint">You can restore it from “Recently deleted” on the start page for 30 days.</p>
      {error && <div className="notice error" role="alert">{error}</div>}
    </Dialog>
  );
}

const EXPORT_KEY = 'mathboard.export';
function loadExportOptions(): ExportOptions {
  try {
    const s = JSON.parse(ls.get(EXPORT_KEY) ?? '{}') as Partial<ExportOptions>;
    return {
      scope: s.scope === 'page' ? 'page' : 'notebook',
      paper: s.paper === 'letter' || s.paper === 'a4' ? s.paper : 'fit',
      background: s.background === 'page' ? 'page' : 'white',
    };
  } catch {
    return DEFAULT_EXPORT;
  }
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const kind = useUI((s) => s.exportKind);
  const pageCount = useUI((s) => s.pages.length);
  const [opts, setOpts] = useState(loadExportOptions);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ExportOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const run = async () => {
    setBusy(true);
    ls.set(EXPORT_KEY, JSON.stringify(opts));
    try {
      if (kind === 'png') await exportPagePng(engine, opts);
      else {
        const r = await exportPdf(engine, opts);
        if (r.sheets > r.pages) engine.toast(`PDF saved: ${r.pages} page${r.pages === 1 ? '' : 's'} on ${r.sheets} sheets`);
      }
      onClose();
    } catch (err) {
      engine.toast(`Export didn’t work: ${(err as Error).message}`, 'error');
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Export" onClose={busy ? undefined : onClose} width={460}
      actions={<>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void run()}>{busy ? 'Exporting…' : 'Export'}</button>
      </>}
    >
      <div className="export-form">
        <Section title="Format">
          <Segmented
            value={kind} onChange={(exportKind) => engine.ui.set({ exportKind })}
            options={[{ value: 'pdf', label: 'PDF' }, { value: 'png', label: 'Image (PNG)' }]}
          />
          {kind === 'png' && <p className="hint">Saves the page you’re on as a picture.</p>}
        </Section>
        {kind === 'pdf' && (
          <>
            <Section title="Pages">
              <Segmented
                value={opts.scope} onChange={(scope) => set({ scope })}
                options={[{ value: 'page', label: 'This page' }, { value: 'notebook', label: `All pages (${pageCount})` }]}
              />
            </Section>
            <Section title="Paper">
              <Segmented
                value={opts.paper} onChange={(paper) => set({ paper })}
                options={[{ value: 'fit', label: 'Fit to content' }, { value: 'letter', label: 'Letter' }, { value: 'a4', label: 'A4' }]}
              />
              <p className="hint">
                {opts.paper === 'fit'
                  ? 'Each page becomes one PDF page, sized to fit what’s on it.'
                  : 'Content fits inside the margins. A very tall page continues onto more sheets instead of shrinking.'}
              </p>
            </Section>
          </>
        )}
        <Section title="Background">
          <Segmented
            value={opts.background} onChange={(background) => set({ background })}
            options={[{ value: 'white', label: 'Plain white' }, { value: 'page', label: 'Grid, lines or dots' }]}
          />
        </Section>
        {kind === 'pdf' && <p className="hint">Ink stays sharp when you zoom in on the PDF.</p>}
      </div>
    </Dialog>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const st = useUI((s) => s.settings);
  const me = useUI((s) => s.me);
  const [name, setName] = useState(me.name);
  const saveName = () => {
    if (name.trim()) engine.rename(name); else setName(me.name);
  };
  return (
    <Dialog title="Settings" onClose={() => { saveName(); onClose(); }} width={440} actions={<button type="button" className="btn primary" onClick={() => { saveName(); onClose(); }}>Done</button>}>
      <label className="name-row">
        <span className="toggle-text">Your name<small>Shown to others next to your cursor and in the top bar.</small></span>
        <input
          className="field" value={name} maxLength={40} aria-label="Your name" autoComplete="name"
          onChange={(e) => setName(e.target.value)} onBlur={saveName}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
      </label>
      <Toggle label="Draw with finger" hint="For touch screens without a pen. When off, one finger pans, two fingers zoom and only a pen draws." checked={st.drawWithFinger} onChange={(drawWithFinger) => engine.setSettings({ drawWithFinger })} />
      <Toggle label="Lock pasted images" hint="New images stay put while you write on them. Unlock one from its selection bar." checked={st.autoLockImages} onChange={(autoLockImages) => engine.setSettings({ autoLockImages })} />
      <Toggle label="Tidy hand-drawn shapes" hint="Hand-drawn lines, arrows, triangles, rectangles and circles turn into clean shapes." checked={st.inkToShape} onChange={(inkToShape) => engine.setSettings({ inkToShape })} />
      <Toggle label="Scribble to erase" hint="A quick zigzag over ink erases it instead of drawing." checked={st.scribbleErase} onChange={(scribbleErase) => engine.setSettings({ scribbleErase })} />
      <div className="row">
        <button
          type="button" className="btn small"
          onClick={() => { const d = defaultSettings(); engine.setSettings({ favs: d.favs, activeFav: 0 }); engine.toast('Pens are back to the defaults'); }}
        >
          Reset pens to defaults
        </button>
      </div>
    </Dialog>
  );
}

function RestoreDialog({ reason }: { reason: 'empty' | 'older' }) {
  const engine = useEngine();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      title="Restore this board from your device?" width={440}
      actions={<>
        <button type="button" className="btn" disabled={busy} onClick={() => engine.declineRestore()}>No, keep the server's copy</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => { setBusy(true); void engine.restoreFromDevice().finally(() => setBusy(false)); }}>
          {busy ? 'Restoring…' : 'Restore'}
        </button>
      </>}
    >
      <p>
        {reason === 'empty'
          ? 'The server has nothing for this board, but this device has a saved copy. The server probably lost its files when it restarted.'
          : 'This device has a newer copy of this board than the server. The server probably restarted before it finished saving.'}
      </p>
      <p>Restoring sends this device’s copy to the server and makes it the board for everyone.</p>
    </Dialog>
  );
}

function ImportJsonDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const file = useUI((s) => s.pendingFile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!file) return null;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await importNotebookJson(engine, file);
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Replace this board with a backup?" onClose={busy ? undefined : onClose} width={440}
      actions={<>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className="btn danger solid" disabled={busy} onClick={() => void run()}>{busy ? 'Replacing…' : 'Replace board'}</button>
      </>}
    >
      <p>
        Everything on this board, on every page, is replaced with <strong>{file.name}</strong> for everyone.
        To keep what’s here now, save a backup file first (☰ menu).
      </p>
      {error && <div className="notice error" role="alert">{error}</div>}
    </Dialog>
  );
}

function PdfThumb({ pdf, pageNo }: { pdf: OpenPdf; pageNo: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    // render only when scrolled into view, so a 200-page PDF opens instantly
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      pdf.render(pageNo, 0.4, 220).then((r) => { if (!cancelled) setCanvas(r.canvas); }).catch(() => { /* placeholder stays */ });
    });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); };
  }, [pdf, pageNo]);
  // the canvas goes into its own slot that React never puts children in
  useEffect(() => {
    const el = slot.current;
    if (!el || !canvas) return;
    el.replaceChildren(canvas);
  }, [canvas]);
  return (
    <div ref={ref} style={{ width: '100%' }}>
      {!canvas && <div className="ph" />}
      <div ref={slot} style={{ display: 'flex' }} />
    </div>
  );
}

function PdfDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const file = useUI((s) => s.pendingFile);
  const [pdf, setPdf] = useState<OpenPdf | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<'stack' | 'pages'>('stack');
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    if (!file) return;
    let alive = true;
    let opened: OpenPdf | null = null;
    openPdf(file).then((p) => {
      if (!alive) { p.destroy(); return; }
      opened = p;
      setPdf(p);
      setPicked(new Set(Array.from({ length: Math.min(p.numPages, 30) }, (_, i) => i + 1)));
    }).catch((err: unknown) => { if (alive) setError(`Can’t open that PDF: ${(err as Error).message || 'unknown error'}`); });
    return () => { alive = false; opened?.destroy(); };
  }, [file]);

  if (!file) return null;
  const busy = progress !== null;
  const pages = [...picked].sort((a, b) => a - b);
  const toggle = (n: number) => setPicked((old) => { const next = new Set(old); if (next.has(n)) next.delete(n); else next.add(n); return next; });
  const run = async () => {
    if (!pdf || !pages.length) return;
    setProgress(0);
    try {
      const ok = await importPdfPages(engine, pdf, pages, mode, setProgress);
      engine.toast(ok === pages.length ? `Added ${ok} page${ok === 1 ? '' : 's'} from the PDF` : `Added ${ok} of ${pages.length} pages. The rest couldn’t be read.`, ok === pages.length ? 'info' : 'error');
      if (mode === 'stack' && ok) engine.fitContent();
      onClose();
    } catch (err) {
      setError(`Import didn’t work: ${(err as Error).message}`);
      setProgress(null);
    }
  };

  return (
    <Dialog
      title={`Add pages from ${file.name}`} onClose={busy ? undefined : onClose} width={620}
      actions={<>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" disabled={busy || !pdf || !pages.length} onClick={() => void run()}>
          {busy ? `Adding ${progress} of ${pages.length}…` : `Add ${pages.length} page${pages.length === 1 ? '' : 's'}`}
        </button>
      </>}
    >
      {error && <div className="notice error" role="alert">{error}</div>}
      {!pdf && !error && <div className="row"><div className="spinner" /> Reading the PDF…</div>}
      {pdf && (
        <>
          <div className="pdf-tools">
            <span>{pdf.numPages} page{pdf.numPages === 1 ? '' : 's'}. Click to choose.</span>
            <span className="grow" />
            <button type="button" className="btn small" disabled={busy} onClick={() => setPicked(new Set(Array.from({ length: pdf.numPages }, (_, i) => i + 1)))}>All</button>
            <button type="button" className="btn small" disabled={busy} onClick={() => setPicked(new Set())}>None</button>
          </div>
          <div className="pdf-grid">
            {Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" disabled={busy} className={`pdf-page ${picked.has(n) ? 'on' : ''}`} aria-pressed={picked.has(n)} onClick={() => toggle(n)}>
                <PdfThumb pdf={pdf} pageNo={n} />
                Page {n}
              </button>
            ))}
          </div>
          <Segmented
            value={mode}
            options={[{ value: 'stack', label: 'All on this page' }, { value: 'pages', label: 'A new page for each' }]}
            onChange={(m) => { if (!busy) setMode(m); }}
          />
          {busy && <div className="progress"><div style={{ width: `${(100 * (progress ?? 0)) / Math.max(1, pages.length)}%` }} /></div>}
          <p className="hint">Pages are added as locked images, so you can write straight on top of them.</p>
        </>
      )}
    </Dialog>
  );
}
