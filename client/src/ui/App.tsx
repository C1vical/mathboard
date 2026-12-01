import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { customAlphabet, nanoid } from 'nanoid';
import { ID_RE } from '../../../shared/types';
import { forgetCachedBoard } from '../engine/idb';
import { loadSettings } from '../engine/store';
import { Board } from './Board';
import { RotateCcw, Trash2 } from 'lucide-react';
import { Dialog } from './common';
import {
  forgetBoard, forgetDeleted, loadDeleted, loadRecent, ls, rememberBoard, rememberDeleted, type DeletedBoard, type RecentBoard,
} from './util';

const KEYS = { name: 'mathboard.name', user: 'mathboard.userId', pass: 'mathboard.passcode' };
// no look-alike characters, so a code can be read out loud over Zoom
const newBoardId = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 9);
const NO_SERVER = 'Can’t reach the server. Check your connection and try again.';

const routeId = (): string | null => {
  const m = /^\/b\/([A-Za-z0-9_-]{1,64})\/?$/.exec(location.pathname);
  return m ? m[1] : null;
};

function getUserId(): string {
  let id = ls.get(KEYS.user);
  if (!id || !ID_RE.test(id)) {
    id = nanoid(16);
    ls.set(KEYS.user, id);
  }
  return id;
}

/** Accepts a bare code or a pasted share link. */
function parseCode(input: string): string | null {
  const s = input.trim();
  const m = /\/b\/([A-Za-z0-9_-]{1,64})/.exec(s);
  if (m) return m[1];
  return ID_RE.test(s) ? s : null;
}

const boardLabel = (b: { id: string; title?: string }) => (b.title ? `“${b.title}”` : `Board ${b.id}`);

/** Deletes a board from the start page. Resolves with an error message, or null when it is gone. */
async function deleteBoardRemote(id: string, passcode: string, by: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/boards/${encodeURIComponent(id)}/delete`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-passcode': passcode }, body: JSON.stringify({ by }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return res.status === 401 ? 'Wrong passcode.' : body.error ?? 'The board could not be deleted. Try again.';
  } catch {
    return NO_SERVER;
  }
}

/** Brings back a deleted board. Resolves with its name, or an error message. */
async function restoreBoardRemote(id: string, passcode: string): Promise<{ title: string } | { error: string; gone?: boolean }> {
  try {
    const res = await fetch(`/api/boards/${encodeURIComponent(id)}/restore`, { method: 'POST', headers: { 'x-passcode': passcode } });
    const body = (await res.json().catch(() => ({}))) as { title?: string; error?: string };
    if (res.ok) return { title: body.title ?? '' };
    if (res.status === 404) return { title: '' }; // not deleted (any more): someone already brought it back
    if (res.status === 401) return { error: 'Wrong passcode.' };
    if (res.status === 410) return { error: 'This board was deleted more than 30 days ago, so it can’t be restored.', gone: true };
    return { error: body.error ?? 'The board could not be restored. Try again.' };
  } catch {
    return { error: NO_SERVER };
  }
}

async function checkPasscode(passcode: string): Promise<boolean | null | 'wait'> {
  try {
    const res = await fetch('/api/passcode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode }) });
    if (res.status === 429) return 'wait';
    if (!res.ok) return null;
    return !!((await res.json()) as { ok?: boolean }).ok;
  } catch {
    return null;
  }
}

export function App() {
  const [boardId, setBoardId] = useState<string | null>(routeId);
  const [name, setName] = useState(() => (ls.get(KEYS.name) ?? '').trim().slice(0, 40));
  const [passcode, setPasscode] = useState(() => ls.get(KEYS.pass) ?? '');
  const [passcodeRequired, setPasscodeRequired] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [userId] = useState(getUserId);
  /** the name typed for a board being created, given to it once it opens */
  const [newTitle, setNewTitle] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = loadSettings().dark ? 'dark' : 'light';
    const onPop = () => setBoardId(routeId());
    window.addEventListener('popstate', onPop);
    let alive = true;
    fetch('/api/config')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((c: { passcodeRequired?: boolean }) => { if (alive) setPasscodeRequired(!!c.passcodeRequired); })
      .catch(() => { if (alive) setPasscodeRequired(false); });
    return () => { alive = false; window.removeEventListener('popstate', onPop); };
  }, []);

  const go = useCallback((id: string | null) => {
    const path = id ? `/b/${id}` : '/';
    if (location.pathname !== path) history.pushState(null, '', path);
    setBoardId(id);
  }, []);

  const inBoard = !!boardId && !!name && passcodeRequired !== null && (!passcodeRequired || !!passcode);

  useEffect(() => {
    // inside a board the title follows the board's name (see TitleSync in Board.tsx)
    if (!inBoard) document.title = 'MathBoard';
    else if (boardId) rememberBoard(boardId);
  }, [inBoard, boardId]);

  const onExit = useCallback(() => go(null), [go]);
  const onDeleted = useCallback((message: string) => {
    if (boardId) {
      // it can be brought back from "Recently deleted" on the start page
      rememberDeleted(boardId, loadRecent().find((r) => r.id === boardId)?.title);
      forgetBoard(boardId);
    }
    setNotice(message);
    go(null);
  }, [boardId, go]);
  const onBadPasscode = useCallback(() => {
    ls.del(KEYS.pass);
    setPasscode('');
    setPasscodeRequired(true);
    setNotice('This server needs a passcode. Enter it to open the board.');
  }, []);

  if (passcodeRequired === null) {
    return <div className="landing"><div className="spinner" /></div>;
  }
  if (inBoard && boardId) {
    return (
      <Board
        key={boardId} notebookId={boardId} name={name} userId={userId} passcode={passcode} onExit={onExit} onBadPasscode={onBadPasscode} onDeleted={onDeleted}
        initialTitle={newTitle?.id === boardId ? newTitle.title : undefined} onTitleUsed={() => setNewTitle(null)}
      />
    );
  }
  return (
    <Landing
      boardId={boardId} name={name} passcode={passcode} passcodeRequired={passcodeRequired} notice={notice}
      onEnter={(n, p, id, title) => {
        ls.set(KEYS.name, n);
        setNewTitle(title ? { id, title } : null);
        if (p) ls.set(KEYS.pass, p);
        setNotice(null);
        setName(n);
        setPasscode(p);
        go(id);
      }}
    />
  );
}

function Landing({ boardId, name: name0, passcode: pass0, passcodeRequired, notice: notice0, onEnter }: {
  boardId: string | null; name: string; passcode: string; passcodeRequired: boolean; notice: string | null;
  onEnter: (name: string, passcode: string, id: string, title?: string) => void;
}) {
  const [name, setName] = useState(name0);
  const [pass, setPass] = useState(pass0);
  const [code, setCode] = useState('');
  const [boardName, setBoardName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState(loadRecent);
  const [deleted, setDeleted] = useState(loadDeleted);
  const [toDelete, setToDelete] = useState<RecentBoard | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** the latest message on the start page; `undo` offers to restore a board just deleted */
  const [notice, setNotice] = useState<{ text: string; undo?: DeletedBoard } | null>(notice0 ? { text: notice0 } : null);

  const refreshLists = () => { setRecent(loadRecent()); setDeleted(loadDeleted()); };
  const needPasscode = (what: string) => {
    if (passcodeRequired && !pass) { setError(`Enter the passcode first, then ${what}.`); return true; }
    return false;
  };

  const askDelete = (r: RecentBoard) => {
    if (needPasscode('delete the board')) return;
    setError(null);
    setDeleteError(null);
    setToDelete(r);
  };
  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    const err = await deleteBoardRemote(toDelete.id, passcodeRequired ? pass : '', name.trim().slice(0, 40));
    setDeleting(false);
    if (err) { setDeleteError(err); return; }
    forgetBoard(toDelete.id);
    rememberDeleted(toDelete.id, toDelete.title);
    void forgetCachedBoard(toDelete.id);
    refreshLists();
    setNotice({ text: `${boardLabel(toDelete)} was deleted.`, undo: { id: toDelete.id, t: Date.now(), title: toDelete.title } });
    setToDelete(null);
  };

  const restore = async (d: DeletedBoard) => {
    if (needPasscode('restore the board')) return;
    setError(null);
    setBusy(true);
    const r = await restoreBoardRemote(d.id, passcodeRequired ? pass : '');
    setBusy(false);
    if ('error' in r) {
      if (r.gone) { forgetDeleted(d.id); refreshLists(); }
      setNotice(null);
      setError(r.error);
      return;
    }
    const title = r.title || d.title;
    forgetDeleted(d.id);
    rememberBoard(d.id, title);
    refreshLists();
    setNotice({ text: `${boardLabel({ id: d.id, title })} is back in your recent boards.` });
  };

  const enter = async (id: string | null, title?: string) => {
    const n = name.trim().slice(0, 40);
    if (!n) { setError('Enter your name first.'); return; }
    if (!id) { setError('That doesn’t look like a board code or link.'); return; }
    if (passcodeRequired) {
      if (!pass) { setError('Enter the passcode.'); return; }
      setBusy(true);
      const ok = await checkPasscode(pass);
      setBusy(false);
      if (ok === 'wait') { setError('Too many wrong passcodes from this network. Try again in a few minutes.'); return; }
      if (ok === false) { setError('Wrong passcode.'); return; }
      if (ok === null) { setError(NO_SERVER); return; }
    }
    setError(null);
    onEnter(n, passcodeRequired ? pass : '', id, title?.trim().slice(0, 120) || undefined);
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (boardId) void enter(boardId);
    else if (code.trim()) void enter(parseCode(code));
    else void enter(newBoardId(), boardName);
  };

  return (
    <div className="landing">
      <form className="card" onSubmit={submit}>
        <div className="brand">
          <div className="logo">
            <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden><path d="M12 46c9-26 13-26 20-9s11 16 20-17" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" /></svg>
          </div>
          <div>
            <h1>MathBoard</h1>
            <p>A live pen whiteboard for teaching math together.</p>
          </div>
        </div>
        {notice && (
          <div className="notice" role="status">
            <span>{notice.text}</span>
            {notice.undo && <button type="button" className="notice-action" disabled={busy} onClick={() => void restore(notice.undo!)}>Undo</button>}
          </div>
        )}
        {error && <div className="notice error" role="alert">{error}</div>}
        <label>
          Your name
          <input className="field" value={name} maxLength={40} autoFocus={!name} autoComplete="name" placeholder="e.g. Alex" onChange={(e) => setName(e.target.value)} />
        </label>
        {passcodeRequired && (
          <label>
            Passcode
            <input className="field" type="password" value={pass} maxLength={200} autoComplete="current-password" onChange={(e) => setPass(e.target.value)} />
          </label>
        )}
        {boardId ? (
          <>
            <button type="submit" className="btn primary block" disabled={busy}>Join board {boardId}</button>
            <button type="button" className="btn block" disabled={busy} onClick={() => void enter(newBoardId())}>Start a new board instead</button>
          </>
        ) : (
          <>
            <label>
              <span>Board name <span className="optional">(optional)</span></span>
              <input
                className="field" value={boardName} maxLength={120} onChange={(e) => setBoardName(e.target.value)}
                // Enter creates the board (the form's own Enter goes to Join, which is disabled while the code is empty)
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy) void enter(newBoardId(), boardName); } }}
              />
            </label>
            <button type="button" className="btn primary block" disabled={busy} onClick={() => void enter(newBoardId(), boardName)}>Create a new board</button>
            <div className="or">or join one</div>
            <div className="join-row">
              <input className="field" value={code} placeholder="Board code or link" aria-label="Board code or link" autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
              <button type="submit" className="btn" disabled={busy || !code.trim()}>Join</button>
            </div>
            {recent.length > 0 && (
              <div className="recent">
                <div className="recent-title">Recent boards on this device</div>
                {recent.map((r) => (
                  <div key={r.id} className="recent-row">
                    <button type="button" className="recent-open" disabled={busy} onClick={() => void enter(r.id)}>
                      <span className="recent-name">{r.title ? <strong>{r.title}</strong> : <em>Untitled</em>}<code>{r.id}</code></span>
                      <span>{new Date(r.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </button>
                    <button
                      type="button" className="recent-delete" disabled={busy} onClick={() => askDelete(r)}
                      title={`Delete ${boardLabel(r)}`} aria-label={`Delete board ${r.title || r.id}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {deleted.length > 0 && (
              <details className="recent deleted">
                <summary className="recent-title">Recently deleted ({deleted.length})</summary>
                {deleted.map((d) => (
                  <div key={d.id} className="recent-row">
                    <span className="recent-open static">
                      <span className="recent-name">{d.title ? <strong>{d.title}</strong> : <em>Untitled</em>}<code>{d.id}</code></span>
                      <span>Deleted {new Date(d.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </span>
                    <button type="button" className="btn small" disabled={busy} onClick={() => void restore(d)} aria-label={`Restore ${d.title || d.id}`}>
                      <RotateCcw size={14} /> Restore
                    </button>
                  </div>
                ))}
                <p className="hint">Deleted boards can be restored for 30 days.</p>
              </details>
            )}
          </>
        )}
      </form>
      {toDelete && (
        <Dialog
          title={`Delete ${boardLabel(toDelete)}?`} onClose={deleting ? undefined : () => setToDelete(null)} width={420}
          actions={<>
            <button type="button" className="btn" disabled={deleting} onClick={() => setToDelete(null)}>Cancel</button>
            <button type="button" className="btn danger solid" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? 'Deleting…' : 'Delete board'}</button>
          </>}
        >
          <p>The board and all its pages and images are deleted for everyone who has the link. Anyone who has it open is sent back to the start page.</p>
          <p className="hint">You can restore it from “Recently deleted” on this page for 30 days.</p>
          {deleteError && <div className="notice error" role="alert">{deleteError}</div>}
        </Dialog>
      )}
    </div>
  );
}
