import { useEffect, useState } from 'react';
import { DEFAULT_KEYS, isReservedKey, KEY_ACTIONS, keyLabel, keyOf, type KeyAction } from '../engine/store';
import { Dialog, MOD, useEngine, useUI } from './common';

/** Shortcuts that cannot be changed. */
const FIXED: [string[], string][] = [
  [['1', '…', '9'], 'Pens 1–9'],
  [['Delete'], 'Delete the selection'],
  [['Arrows'], 'Nudge the selection (Shift: bigger steps)'],
  [[MOD, 'Z'], 'Undo'],
  [[MOD, 'Shift', 'Z'], `Redo (also ${MOD}+Y)`],
  [[MOD, 'C / X / V'], 'Copy, cut, paste (also pastes screenshots)'],
  [[MOD, 'D'], 'Duplicate'],
  [[MOD, 'A'], 'Select everything that is not locked'],
  [[MOD, '0'], 'Zoom to 100%'],
  [[MOD, '+ / −'], 'Zoom in / out'],
  [['Right-drag'], 'Pan (also middle-drag, or Space + drag)'],
  [[MOD, 'wheel'], 'Zoom toward the pointer'],
  [['Shift'], 'While drawing shapes: 15° lines, squares, circles'],
  [['PageUp', 'PageDown'], 'Previous / next page'],
  [['Esc'], 'Cancel, deselect or leave focus mode'],
];

/** The shortcut list. The letter shortcuts can be changed here: click one, then press the new key. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const engine = useEngine();
  const keys = useUI((s) => s.settings.keys);
  const [listening, setListening] = useState<KeyAction | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!listening) return;
    // capture phase on window: runs before the board's own key handling, which never sees the key
    const down = (ev: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(ev.key)) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.key === 'Escape') { setListening(null); return; }
      if (ev.key === 'Backspace' || ev.key === 'Delete') {
        engine.setSettings((s) => ({ keys: { ...s.keys, [listening]: '' } }));
        setNote(null);
        setListening(null);
        return;
      }
      const k = keyOf(ev);
      if (!k || ev.ctrlKey || ev.metaKey || ev.altKey) { setNote('Use a single key, without Ctrl, Alt or ⌘.'); return; }
      if (isReservedKey(k)) { setNote('1–9 always pick pens. Choose a different key.'); return; }
      const cur = engine.settings.keys;
      const other = KEY_ACTIONS.find((a) => a.id !== listening && cur[a.id] === k);
      // a key already in use moves over; the other action gets this one's old key
      engine.setSettings((s) => ({ keys: { ...s.keys, [listening]: k, ...(other ? { [other.id]: s.keys[listening] } : {}) } }));
      setNote(other ? `${keyLabel(k)} was used for “${other.label}”, which now has ${keyLabel(cur[listening])}.` : null);
      setListening(null);
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [listening, engine]);

  const changed = KEY_ACTIONS.some((a) => keys[a.id] !== DEFAULT_KEYS[a.id]);
  return (
    <Dialog
      title="Keyboard shortcuts" onClose={listening ? undefined : onClose} width={540}
      actions={<>
        <button type="button" className="btn" disabled={!changed} onClick={() => { engine.setSettings({ keys: { ...DEFAULT_KEYS } }); setNote('Shortcuts are back to the defaults.'); }}>
          Reset to defaults
        </button>
        <button type="button" className="btn primary" onClick={onClose}>Done</button>
      </>}
    >
      <p className="hint">To change a shortcut, click it and press the new key. Backspace removes it; Esc cancels. Changes are saved in this browser.</p>
      <table className="shortcuts">
        <tbody>
          {KEY_ACTIONS.map((a) => (
            <tr key={a.id}>
              <td>
                <button type="button" className={`keycap ${listening === a.id ? 'listening' : ''}`} onClick={() => { setNote(null); setListening(listening === a.id ? null : a.id); }}>
                  {listening === a.id ? 'Press a key…' : keyLabel(keys[a.id])}
                </button>
              </td>
              <td>{a.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <div className="notice" role="status">{note}</div>}
      <table className="shortcuts fixed">
        <tbody>
          {FIXED.map(([ks, what]) => (
            <tr key={what}>
              <td>{ks.map((k, i) => <span key={i}>{i > 0 && ' + '}<kbd>{k}</kbd></span>)}</td>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">With a pen, the eraser end erases and dragging with the side button held selects. On touch screens, tap with two fingers to undo and three to redo.</p>
    </Dialog>
  );
}
