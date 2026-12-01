// Naming a board while creating it, Share, the top bar's Leave / Delete, R through shapes, and restoring deleted boards.
// Usage: start the app (npm start), then: BASE=http://localhost:3000 node tests/browser/start.mjs
import os from 'node:os';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = process.env.SHOTS || path.join(os.tmpdir(), 'mathboard-shots');
mkdirSync(OUT, { recursive: true });
const errors = [];
let failures = 0;
const log = (...a) => console.log(...a);
const expect = (cond, what) => { if (!cond) throw new Error(what); };
async function step(name, fn) {
  try { await fn(); log('OK  ', name); } catch (err) { failures++; log('FAIL', name, '—', err.message); }
}

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
const A = await ctx.newPage();
A.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
A.on('pageerror', (e) => errors.push(`PAGEERROR ${e.stack || e.message}`));
const ui = () => A.evaluate(() => window.mathboard.ui.get());
const ready = () => A.waitForFunction(() => window.mathboard?.ui.get().ready && window.mathboard.ui.get().conn === 'connected');

let boardId = '';
await step('create a board with a name', async () => {
  await A.goto(BASE);
  await A.fill('.card label:has-text("Your name") input', 'Ann');
  expect(await A.getAttribute('.card label:has-text("Board name") input', 'placeholder') === null, 'no example name');
  await A.fill('.card label:has-text("Board name") input', 'Fractions — week 3');
  await A.screenshot({ path: path.join(OUT, 'start-landing.png') });
  await A.keyboard.press('Enter'); // Enter in the name field creates the board
  await ready();
  await A.waitForFunction(() => window.mathboard.ui.get().title === 'Fractions — week 3');
  boardId = new URL(A.url()).pathname.split('/')[2];
  expect((await A.textContent('.board-title')).includes('Fractions — week 3'), 'title in the top bar');
  expect((await A.title()).startsWith('Fractions — week 3'), 'tab title: ' + await A.title());
});

await step('Share: copy the link or just the code', async () => {
  await A.waitForSelector('.status.pill:has-text("Saved")');
  await A.click('.topright .share-btn');
  await A.waitForSelector('.popover .share-row');
  const text = await A.textContent('.popover');
  expect(text.includes(`/b/${boardId}`) && text.includes(boardId), 'link and code shown: ' + text);
  await A.screenshot({ path: path.join(OUT, 'start-share.png') });
  await A.click('.popover button:has-text("Copy code")');
  await A.waitForSelector('.toast:has-text("Board code copied")');
  expect(await A.evaluate(() => navigator.clipboard.readText()) === boardId, 'code on the clipboard');
  await A.click('.topright .share-btn');
  await A.click('.popover button:has-text("Copy link")');
  await A.waitForSelector('.toast:has-text("Link copied")');
  expect((await A.evaluate(() => navigator.clipboard.readText())).endsWith(`/b/${boardId}`), 'link on the clipboard');
  expect(!(await A.textContent('.toasts')).includes('co-teacher'), 'plain message');
});

await step('a board created without a name stays untitled', async () => {
  await A.click('.topright .ibtn[aria-label^="Leave board"]');
  await A.waitForSelector('.landing');
  expect(await A.isVisible('.recent-row:has-text("Fractions — week 3")'), 'recent list has the named board');
  await A.click('.btn.primary:has-text("Create a new board")');
  await ready();
  await A.waitForTimeout(300);
  expect((await ui()).title !== 'Fractions — week 3', 'second board did not take the old name');
  expect((await A.textContent('.board-title')).includes('Untitled'), 'untitled');
});

await step('the menu no longer has leave / delete / focus / replay', async () => {
  await A.click('.topright .ibtn[aria-label="Menu"]');
  const text = await A.textContent('.popover');
  for (const t of ['Leave board', 'Delete board', 'Focus mode', 'Replay']) expect(!text.includes(t), `menu still has ${t}`);
  await A.keyboard.press('Escape');
});

await step('R steps through shapes; the toolbar shows the current one', async () => {
  await A.mouse.click(640, 400);
  await A.keyboard.press('r');
  expect((await ui()).tool === 'shape', 'shape tool');
  const first = (await ui()).settings.shape.kind;
  await A.keyboard.press('r');
  const second = (await ui()).settings.shape.kind;
  expect(second !== first, 'R again changed the shape');
  await A.keyboard.press('Shift+R');
  expect((await ui()).settings.shape.kind === first, 'Shift+R went back');
  for (let i = 0; i < 6; i++) await A.keyboard.press('r');
  expect((await ui()).settings.shape.kind === first, 'six presses come round again');
  expect((await ui()).toasts.length <= 1, 'one shape message at a time');
  const tip = await A.getAttribute('.toolbar .ibtn[aria-label^="Shapes"]', 'aria-label');
  expect(/Shapes: \w/.test(tip), 'button names the shape: ' + tip);
  await A.screenshot({ path: path.join(OUT, 'start-toolbar.png') });
});

let deletedId = '';
await step('delete from the top bar', async () => {
  deletedId = new URL(A.url()).pathname.split('/')[2];
  await A.evaluate(() => { const e = window.mathboard; e.commit([{ kind: 'add', obj: { id: 'keep1', type: 'text', authorId: e.me.userId, createdAt: Date.now(), x: 100, y: 100, text: 'keep me', fontSize: 24, color: 'ink' } }]); });
  await A.waitForFunction(() => !window.mathboard.ui.get().saving);
  await A.click('.topright .ibtn[aria-label="Delete board…"]');
  expect((await A.textContent('.dialog')).includes('Recently deleted'), 'dialog says how to restore');
  await A.waitForSelector('.dialog:has-text("Delete")');
  await A.click('.dialog .btn.danger:has-text("Delete board")');
  await A.waitForSelector('.landing .notice:has-text("was deleted")');
});

await step('restore it from Recently deleted on the start page', async () => {
  await A.click('details.deleted summary');
  await A.waitForSelector(`details.deleted .recent-row:has-text("${deletedId}")`);
  await A.screenshot({ path: path.join(OUT, 'start-deleted.png') });
  await A.click(`details.deleted .recent-row:has-text("${deletedId}") button:has-text("Restore")`);
  await A.waitForSelector('.landing .notice:has-text("is back")');
  expect(await A.isVisible(`.recent:not(.deleted) .recent-row:has-text("${deletedId}")`), 'back in the recent list');
  expect(!(await A.isVisible('details.deleted')), 'nothing left to restore');
  await A.click(`.recent-row:has-text("${deletedId}") .recent-open`);
  await ready();
  expect(await A.evaluate(() => !!window.mathboard.page.objects.keep1), 'its content is back');
  await A.click('.topright .ibtn[aria-label^="Leave board"]');
});

await step('Undo right after deleting from the start page', async () => {
  await A.waitForSelector('.landing');
  await A.click(`.recent-row:has-text("${deletedId}") .recent-delete`);
  await A.click('.dialog .btn.danger:has-text("Delete board")');
  await A.waitForSelector('.landing .notice:has-text("was deleted")');
  expect(!(await A.isVisible(`.recent:not(.deleted) .recent-row:has-text("${deletedId}")`)), 'gone from recent');
  await A.click('.landing .notice .notice-action:has-text("Undo")');
  await A.waitForSelector('.landing .notice:has-text("is back")');
  expect(await A.isVisible(`.recent:not(.deleted) .recent-row:has-text("${deletedId}")`), 'back after Undo');
});

await step('Insert menu: image and PDF in one place', async () => {
  await A.goto(`${BASE}/b/${boardId}`);
  await ready();
  await A.click('.toolbar .ibtn[aria-label="Insert an image or PDF"]');
  const text = await A.textContent('.popover');
  expect(text.includes('Image') && text.includes('PDF'), 'menu: ' + text);
  await A.screenshot({ path: path.join(OUT, 'start-insert.png') });
  await A.keyboard.press('Escape');
});

await step('sidebar: one Add page button, no Move up / down', async () => {
  await A.goto(`${BASE}/b/${boardId}`);
  await ready();
  expect(await A.locator('.sidebar button:has-text("Add page")').count() === 0, 'no footer Add page button');
  await A.click('.sidebar-head .ibtn[aria-label="Add page"]');
  await A.waitForFunction(() => window.mathboard.ui.get().pages.length === 2);
  await A.click('.page-row.active .more');
  const text = await A.textContent('.popover');
  expect(!text.includes('Move up') && !text.includes('Move down'), 'menu: ' + text);
});

await browser.close();
if (errors.length) { log('\nConsole errors:'); for (const e of errors) log('  ' + e); }
log(failures ? `\n${failures} step(s) failed` : '\nAll steps passed');
process.exit(failures ? 1 : 0);
