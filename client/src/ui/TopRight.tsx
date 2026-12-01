import { useEffect, useRef, useState } from 'react';
import {
  Check, CloudOff, Download, FileDown, FileUp, Hash, Keyboard, Link2, LoaderCircle, LogOut, Menu, Moon, Settings, Share2, Sun, Trash2,
} from 'lucide-react';
import { DEFAULT_TITLE, type Background } from '../../../shared/types';
import { exportNotebookJson } from '../engine/exporter';
import { keyLabel } from '../engine/store';
import { IconBtn, Popover, Section, useEngine, useUI } from './common';
import { copyText, initials, pickFiles } from './util';

const BACKGROUNDS: { id: Background; label: string }[] = [
  { id: 'blank', label: 'Blank' }, { id: 'grid', label: 'Grid' }, { id: 'graph', label: 'Graph' }, { id: 'lined', label: 'Lined' }, { id: 'dots', label: 'Dots' },
];

/** The notebook's name: click to rename it for everyone. */
function BoardTitle() {
  const engine = useEngine();
  const title = useUI((s) => s.title);
  const ready = useUI((s) => s.ready);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const btn = useRef<HTMLButtonElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const named = !!title && title !== DEFAULT_TITLE;
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    input.current?.select();
  }, [open]);
  const commit = () => {
    engine.setTitle(text);
    setOpen(false);
  };
  return (
    <>
      <button
        type="button" ref={btn} className={`board-title ${named ? '' : 'unnamed'}`} disabled={!ready} aria-label="Board name"
        data-tip={named ? `${title} (click to rename)` : 'Name this board'}
        onClick={() => { setText(named ? title : ''); setOpen(!open); }}
      >
        <span>{named ? title : 'Untitled'}</span>
      </button>
      {open && (
        <Popover anchor={btn.current} onClose={commit} width={280} align="right">
          <Section title="Board name">
            <input
              ref={input} className="field" value={text} maxLength={120} placeholder="e.g. Algebra 2 — Period 3" aria-label="Board name"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commit();
                else if (e.key === 'Escape') setOpen(false);
              }}
            />
          </Section>
          <p className="hint">Everyone on the board sees this name. It’s also used for the browser tab, your recent boards and exported files.</p>
        </Popover>
      )}
    </>
  );
}

function Presence() {
  const engine = useEngine();
  const users = useUI((s) => s.users);
  const me = useUI((s) => s.me);
  const pages = useUI((s) => s.pages);
  const following = useUI((s) => s.following);
  const myPage = useUI((s) => s.pageId);
  const pageNo = (id: string | null) => pages.findIndex((p) => p.id === id) + 1;
  // me first, then everyone else in a stable order
  const sorted = [...users].sort((a, b) => Number(b.sid === me.sid) - Number(a.sid === me.sid) || a.name.localeCompare(b.name) || a.sid.localeCompare(b.sid));
  return (
    <div className="users">
      {sorted.slice(0, 8).map((u) => {
        const mine = u.sid === me.sid;
        const n = pageNo(u.pageId);
        const where = n ? `page ${n}${pages[n - 1] ? ` (${pages[n - 1].title})` : ''}` : 'another page';
        const body = (
          <>
            <span className="avatar" style={{ background: u.color }}>{initials(u.name)}</span>
            <span className="uname">{mine ? `${u.name} (you)` : u.name}</span>
            {n > 0 && <span className="upage">p{n}</span>}
          </>
        );
        // in a narrow window the page number only shows for people who are somewhere else
        const here = u.pageId === myPage ? 'here' : '';
        if (mine) return <span key={u.sid} className={`user-chip me ${here}`} data-tip={`You (${u.name}), on ${where}`}>{body}</span>;
        const on = following === u.sid;
        return (
          <button
            key={u.sid} type="button" className={`user-chip ${here} ${on ? 'following' : ''}`} aria-pressed={on}
            data-tip={on ? `Following ${u.name}. Click to stop.` : `${u.name} is on ${where}. Click to follow.`}
            onClick={() => engine.follow(on ? null : u.sid)}
          >
            {body}
          </button>
        );
      })}
      {sorted.length > 8 && <span className="user-chip me more">+{sorted.length - 8}</span>}
    </div>
  );
}

/** One indicator for the connection and saving: Saved / Saving… / Reconnecting… / Offline. */
function Status() {
  const conn = useUI((s) => s.conn);
  const saving = useUI((s) => s.saving);
  const kept = 'Keep working: your changes are kept on this device and sync when the connection is back.';
  const [icon, label, tip] = conn === 'connected'
    ? saving
      ? [<LoaderCircle key="i" size={15} className="spin" />, 'Saving…', 'Saving your changes…']
      : [<Check key="i" size={15} />, 'Saved', 'Connected. All changes are saved.']
    : conn === 'reconnecting'
      ? [<span key="i" className="dot" />, 'Reconnecting…', `Connection lost, reconnecting. ${kept}`]
      : [<CloudOff key="i" size={15} />, 'Offline', `You’re offline. ${kept}`];
  return (
    <span className={`status pill ${conn} ${saving ? 'saving' : ''}`} role="status" aria-label={label} data-tip={tip}>
      {icon}<span className="label">{label}</span>
    </span>
  );
}

/** Share: copy the board's link or just its code. */
function ShareButton() {
  const engine = useEngine();
  const popover = useUI((s) => s.popover);
  const btn = useRef<HTMLButtonElement | null>(null);
  const id = engine.opts.notebookId;
  const url = `${location.origin}/b/${id}`;
  const copy = async (text: string, what: 'Link' | 'Board code') => {
    engine.ui.set({ popover: null });
    if (await copyText(text)) engine.toast(`${what} copied`);
    else window.prompt(`Copy this ${what.toLowerCase()}:`, text);
  };
  return (
    <>
      <button
        type="button" ref={btn} className={`btn small primary share-btn ${popover === 'share' ? 'active' : ''}`} data-tip="Share this board" aria-label="Share"
        onClick={() => engine.ui.set({ popover: popover === 'share' ? null : 'share' })}
      >
        <Share2 size={15} /><span>Share</span>
      </button>
      {popover === 'share' && (
        <Popover anchor={btn.current} onClose={() => engine.ui.set({ popover: null })} width={320} align="right">
          <div className="share-rows">
            <div className="share-row">
              <span className="share-label">Link</span>
              <code className="share-value" title={url}>{url}</code>
              <button type="button" className="btn small" onClick={() => void copy(url, 'Link')}><Link2 size={15} /> Copy link</button>
            </div>
            <div className="share-row">
              <span className="share-label">Code</span>
              <code className="share-value code">{id}</code>
              <button type="button" className="btn small" onClick={() => void copy(id, 'Board code')}><Hash size={15} /> Copy code</button>
            </div>
          </div>
          <p className="hint">Anyone with the link or the code can open and edit this board. To use the code, enter it on the start page under “Join”.</p>
        </Popover>
      )}
    </>
  );
}

export function TopRight({ onExit }: { onExit: () => void }) {
  const engine = useEngine();
  const popover = useUI((s) => s.popover);
  const settings = useUI((s) => s.settings);
  const pages = useUI((s) => s.pages);
  const pageId = useUI((s) => s.pageId);
  const menuBtn = useRef<HTMLButtonElement | null>(null);
  const background = pages.find((p) => p.id === pageId)?.background ?? 'blank';
  const close = () => engine.ui.set({ popover: null });
  const run = (fn: () => void | Promise<void>) => () => {
    close();
    void Promise.resolve().then(fn).catch((err: unknown) => engine.toast(`Something went wrong: ${(err as Error).message}`, 'error'));
  };
  const chooseBackup = async () => {
    const [file] = await pickFiles('application/json,.json');
    if (file) engine.ui.set({ pendingFile: file, dialog: 'importJson' });
  };

  return (
    <div className="topright">
      <BoardTitle />
      <Presence />
      <Status />
      <ShareButton />
      <IconBtn tip="Leave board" onClick={run(onExit)}><LogOut size={19} /></IconBtn>
      <IconBtn tip="Delete board…" className="danger" onClick={run(() => engine.ui.set({ dialog: 'deleteBoard' }))}><Trash2 size={19} /></IconBtn>
      <IconBtn tip="Menu" active={popover === 'menu'} btnRef={(el) => { menuBtn.current = el; }} onClick={() => engine.ui.set({ popover: popover === 'menu' ? null : 'menu' })}>
        <Menu size={20} />
      </IconBtn>
      {popover === 'menu' && (
        <Popover anchor={menuBtn.current} onClose={close} width={292} align="right">
          <Section title="Page background">
            <div className="bg-options">
              {BACKGROUNDS.map((b) => (
                <button key={b.id} type="button" className={background === b.id ? 'on' : ''} onClick={() => engine.setBackground(b.id)}>
                  <span className={`bg-thumb ${b.id}`} />
                  {b.label}
                </button>
              ))}
            </div>
          </Section>
          <div className="menu">
            <div className="menu-sep" />
            <button type="button" className="menu-item" onClick={run(() => engine.ui.set({ dialog: 'export' }))}><FileDown size={17} />Export as PDF or image…</button>
            <button type="button" className="menu-item" onClick={run(() => exportNotebookJson(engine))}><Download size={17} />Save a backup file</button>
            <button type="button" className="menu-item" onClick={run(chooseBackup)}><FileUp size={17} />Replace with a backup file…</button>
            <div className="menu-sep" />
            <button type="button" className="menu-item" onClick={run(() => engine.setSettings({ dark: !settings.dark }))}>
              {settings.dark ? <Sun size={17} /> : <Moon size={17} />}{settings.dark ? 'Light mode' : 'Dark mode'}
            </button>
            <button type="button" className="menu-item" onClick={run(() => engine.ui.set({ dialog: 'settings' }))}><Settings size={17} />Settings</button>
            <button type="button" className="menu-item" onClick={run(() => engine.ui.set({ dialog: 'shortcuts' }))}>
              <Keyboard size={17} />Keyboard shortcuts <span className="key">{settings.keys.help && keyLabel(settings.keys.help)}</span>
            </button>
          </div>
        </Popover>
      )}
    </div>
  );
}
