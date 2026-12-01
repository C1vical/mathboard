# MathBoard

A calm, real-time pen whiteboard for teaching math together. Two or more people write on the same
board from different computers or iPads and see each other's ink as it is drawn.

## Features

- **Ink:** pressure-sensitive ballpoint, fountain, pencil and marker pens, up to 15 saved pens with
  your own colours (built-in colour picker), whole-stroke and partial erasers, scribble to erase.
- **Shapes:** line, arrow, rectangle, circle, triangle and right angle, solid or dashed, with soft
  fills. Hand-drawn shapes can be tidied up automatically, and holding the pen still at the end of a
  stroke straightens it.
- **Live together:** strokes, cursors and the laser pointer appear for everyone at once. Click a
  person's chip to follow their view. Share a board by its link or its short code.
- **Boards and pages:** name a board when you create it, unlimited canvas per page, page thumbnails,
  grid / graph / lined / dotted paper. Deleted boards can be restored from the start page for 30 days.
- **Material:** paste or drop screenshots, insert images, import PDF pages (locked so you can write
  on top), crop images, add text.
- **Selecting:** lasso or box select, move, resize, rotate, recolour, duplicate, copy and paste
  across boards, lock, undo and redo (per person).
- **Export:** PDF (fit to content, Letter or A4, vector ink) or PNG, plus JSON backups you can
  restore.
- **Comfortable to use:** warm light and dark themes, focus mode for screen sharing, changeable
  keyboard shortcuts (press **?**), right- or middle-drag to pan, two- and three-finger taps for undo
  and redo.
- **Devices:** iPad with Apple Pencil (palm rejection, add to home screen), Wacom and Surface pens
  (eraser end, side button to select), mouse and trackpad.
- **Simple to host:** no accounts and no database. One Node process and a folder of JSON files; each
  browser also keeps a copy of its boards and offers to restore them if the server lost its files.

## Run it

Requires Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173 — open it in two windows to try live sync
```

Production build:

```bash
npm run build
npm start          # http://localhost:3000
```

Other scripts: `npm test` (unit and server tests), `npm run typecheck`. Browser checks are described
in [tests/browser](./tests/browser/README.md).

## Deploy

Anyone with a board's link can open it, so set `APP_PASSCODE` whenever the server is reachable from
the internet.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `DATA_DIR` | `./data` | Where boards and uploaded images are stored |
| `APP_PASSCODE` | *(unset)* | Passcode needed to open boards and upload images |
| `UPLOAD_QUOTA_MB` | `500` | Image storage limit per board |
| `TRUST_PROXY` | `true` | Read visitor addresses from `X-Forwarded-For`; set `false` with nothing in front |

**Render.** Create a *Web Service* from the GitHub repository.
- Build command: `npm install --include=dev && npm run build`. Start command: `npm start`.
- Environment: `APP_PASSCODE` and `NODE_VERSION=22`.
- To keep boards across restarts, add a *Disk* mounted at `/var/data` and set `DATA_DIR=/var/data`.
- Without a disk, files are lost on every restart. Browsers offer to restore their copy, and
  ☰ → *Download a backup* gives you one more.
- Free instances sleep when idle; the first visit afterwards takes up to a minute.

**Docker.**

```bash
docker build -t mathboard .
docker run -d -p 3000:3000 -v mathboard-data:/data -e APP_PASSCODE=something mathboard
```

**From your own computer.** Run `npm run build && npm start`, then
`cloudflared tunnel --url http://localhost:3000` prints a public https address to share. It changes
each time the tunnel restarts.

### Your data

- Each board is `DATA_DIR/<code>.json` plus one file per page in `DATA_DIR/<code>.pages/`. Images are
  in `DATA_DIR/uploads/<code>/`.
- Before a restore replaces a board, the server keeps `DATA_DIR/<code>.backup-<date>.json` (the
  newest five per board).
- A damaged file still opens. Only the broken objects are left out, and the original is kept as
  `<file>.corrupt-<date>`.
- Deleted boards are moved to `DATA_DIR/deleted/<code>/` and erased after 30 days. Until then they
  can be restored from “Recently deleted” on the start page of any device that had the board open,
  or by moving the files back into `DATA_DIR` while the server is stopped.

## Project layout

- `client/`: the canvas engine and the React interface
- `server/`: Express + Socket.IO; validates every message and saves boards to `DATA_DIR`
- `shared/`: data model, operations and geometry used by both sides
- `tests/`: unit, server and browser tests
