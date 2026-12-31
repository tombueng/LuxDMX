// Round 32, batch A (review 32: a festival stage, the house operator and guest lighting people), on
// the fake box. The lock's words and the phone's tempo while locked; a guest's file that names its own
// box keeps the house box (asked), and On stage never shows while nothing goes out; handing the box
// over (nothing on the wire, a fade to take it back); two windows of this browser on one box; someone
// guessing the phone code; a newer file on a pinned laptop; Check the patch's colours.
import type { Page } from '@playwright/test';
import WebSocket from 'ws';
import { FAKE, channels, expect, fresh, frames, history, lockPage, newBlankShow, openConnected, patch, resetFake, showBoxes, startTemplate, startWhereTestsDo, test } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
// every light of the show at this level (the programmer), as a person would set it
const allAt = (page: Page, v: number) => page.evaluate((x) => { const a = (window as any).__luxdmx; a.selectAll(); a.set({ intensity: x }); }, v);
const count = async (uni = 0) => (await frames())[uni]?.count ?? 0;
const handOverButton = (page: Page) => page.getByRole('button', { name: /^Hand (the box )?over$/ });
const warnRow = (page: Page) => page.locator('.toast .tw');

test('R32-12 a locked show says "this page only" and "Unlock this show?"; a phone\'s tempo waits while locked', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await app(page, (a) => { if (a.pages.length < 2) { a.ownPages(); a.show.pages.push({ id: 'p2', name: 'Two', widgets: [] }); a.markDirty(0); } });
  await lockPage(page);
  // (a Next page button, a pedal or a MIDI pad steps the page; PageDown itself stays quiet when locked)
  await app(page, (a) => a.stepPage(1));
  await expect(page.locator('.toast')).toContainText('Locked for the show: this page only');
  // a phone's tempo (the remote's own message, as the box passes it on): not while locked
  const bpm = await app(page, (a) => a.show.settings.bpm);
  await app(page, (a) => { a.remote.start(); a.remote.handle({ relay() {} }, { k: 'bpm', v: 200, code: a.remote.code, rid: 'r1', n: 1 }); });
  expect(await app(page, (a) => a.show.settings.bpm)).toBe(bpm);
  // the way out of a forgotten PIN
  await page.evaluate(() => { location.hash = 'unlock'; });
  await expect(page.getByRole('dialog', { name: 'Unlock this show?' })).toBeVisible();
});

// a copy of the open show as a guest's file: their own box at home, and a button pointing at a list
// it doesn't have (put right on open: a mend note)
const guestFile = (page: Page, name = 'Guest DJ') => page.evaluate((n) => {
  const s = JSON.parse((window as any).__luxdmx.fileText());
  s.meta.name = n; delete s.meta.id;
  s.outputs.devices = [{ host: '192.168.77.7' }];
  s.pages = [{ id: 'pg', name: 'Gig', widgets: [{ id: 'w1', type: 'list', list: 'gone' }] }];
  return JSON.stringify(s);
}, name);
async function openFile(page: Page, text: string) {
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: 'guest.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  const q = page.getByRole('dialog', { name: 'This show is on stage' });
  const boxes = page.getByRole('dialog', { name: 'The file names other boxes' });
  await expect(q.or(boxes).first()).toBeVisible();
  if (await q.isVisible()) await q.getByRole('button', { name: 'On stage' }).click();
  return boxes;
}

test('R32-3 a guest\'s file that names its own box: Keep my boxes plays on the house box; Use the file\'s says plainly that nothing goes out', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await allAt(page, 1);
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  const file = await guestFile(page);
  const ask = await openFile(page, file);
  await expect(ask).toContainText('The file was made for 192.168.77.7');
  await ask.getByRole('button', { name: 'Keep my boxes' }).click();
  await expect(page.locator('.toast .tr')).toContainText(/Opened "Guest DJ.*" on .* \(the file's box 192\.168\.77\.7 left out\), with one thing put right/);
  expect(await app(page, (a) => a.show.outputs.devices.map((d: any) => d.host))).toEqual([FAKE]);
  await expect(page.locator('.top .out .txt')).toHaveText('On stage');
  // the box still gets it: the guest's look goes out
  await allAt(page, 0.4);
  await expect.poll(() => channels(0, 2)).toEqual([102, 102]);
  // the other answer: the house box lets go, and nothing pretends otherwise
  const ask2 = await openFile(page, await guestFile(page, 'Guest band'));
  await ask2.getByRole('button', { name: "Use the file's" }).click();
  await expect(warnRow(page)).toContainText(/The lights don't get "Guest band" yet: its box \(192\.168\.77\.7\) isn't connected, so nothing goes out/);
  await expect(page.locator('.toast .tr')).toContainText('put right');
  await expect(page.locator('.top .out .txt')).toHaveText('Not sent: no box');
  await expect(page.locator('.top .out')).toHaveAttribute('title', /no box is connected: nothing reaches the lights/);
});

test('R32-2 hand the box over: nothing on the wire (not even the frozen look), kept over a reload; taken back from Ctrl+K with a fade from dark', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await allAt(page, 1);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  await showBoxes(page);
  await handOverButton(page).click();
  await expect(page.locator('.toast')).toContainText('Handed over: this laptop sends nothing to');
  await expect(page.locator('.top .out .txt')).toHaveText('Handed over');
  await expect(page.getByTestId('handed-over')).toContainText('this laptop sends nothing to the box');
  await page.keyboard.press('Escape');
  // nothing more reaches the box, whatever happens here (a still look sends a frame every 250 ms)
  const c0 = await count();
  await allAt(page, 0.2);
  await page.waitForTimeout(1500);
  expect(await count()).toBe(c0);
  // a reload: still handed over
  await page.reload();
  await expect(page.locator('.top .out .txt')).toHaveText('Handed over');
  await page.waitForTimeout(1000);
  expect(await count()).toBe(c0);
  // taken back from Ctrl+K: asked, then the look fades in from dark
  await allAt(page, 1);
  const t0 = Date.now();
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('take the box back');
  await page.keyboard.press('Enter');
  const q = page.getByRole('dialog', { name: 'Take the box back?' });
  await expect(q).toContainText('faded in from dark over 3 seconds');
  await q.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.top .out .txt')).toHaveText('On stage');
  // (the box still holds the 255 it had before the hand over: what came after, from dark up to it)
  await expect.poll(async () => {
    const after = (await history(0, 1)).filter(([t]) => t >= t0).map(([, v]) => v);
    return after.some((v) => v < 200) && after.at(-1) === 255 ? 'faded in' : after.join(',');
  }, { timeout: 10_000 }).toBe('faded in');
});

// the second window: its own show, the same box (the box's page needs no Allow again)
async function secondWindow(page: Page) {
  const p2 = await page.context().newPage();
  await startWhereTestsDo(p2);
  await p2.goto('/');
  await newBlankShow(p2);
  await showBoxes(p2);
  if (!(await p2.locator('.dev.ready').count())) {
    const [pop] = await Promise.all([p2.waitForEvent('popup'), p2.locator('.dev').getByRole('button', { name: 'Connect' }).click()]);
    if (await pop.locator('#allow').isVisible().catch(() => false)) await pop.locator('#allow').click();
  }
  await expect(p2.locator('.dev.ready').or(p2.locator('.top .boxes.ready')).first()).toBeVisible();
  await p2.keyboard.press('Escape');
  return p2;
}

test('R32-1 two windows of this browser on one box: each says so, one hands it over (or is asked to), the wire carries one show', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await allAt(page, 1);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  const p2 = await secondWindow(page);
  await patch(p2, 'gen-dimmer', 1, 0, 'G');
  // its Go on stage question already says it
  await p2.locator('.top .out').click();
  const go = p2.getByRole('dialog', { name: 'Send to the stage?' });
  await expect(go).toContainText('Another window in this browser sends to');
  await go.getByRole('button', { name: 'Go on stage' }).click();
  await allAt(p2, 0.4);
  await expect(page.getByTestId('other-sender')).toContainText('Another window sends to');
  await expect(p2.getByTestId('other-sender')).toContainText('the box gets both');
  // the guest's window hands it over: one show on the wire, the warnings go
  await p2.getByTestId('other-sender').getByRole('button', { name: 'Hand it over' }).click();
  await expect(p2.locator('.top .out .txt')).toHaveText('Handed over');
  await expect(page.getByTestId('other-sender')).toHaveCount(0);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  // back again, then the house asks it to let go
  await p2.locator('.top .out').click();
  await p2.getByRole('dialog', { name: 'Take the box back?' }).getByRole('button', { name: 'Take it back' }).click();
  await expect(page.getByTestId('other-sender')).toBeVisible();
  await page.getByTestId('other-sender').getByRole('button', { name: 'Take it' }).click();
  await page.getByRole('dialog', { name: 'Take the box from the other window?' }).getByRole('button', { name: 'Take it' }).click();
  await expect(p2.locator('.top .out .txt')).toHaveText('Handed over');
  await expect(p2.locator('.toast')).toContainText('Another window here');
  await expect(page.getByTestId('other-sender')).toHaveCount(0);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  await p2.close();
});

test('R32-13 someone trying codes on the phone remote is seen on the laptop: that phone shut out, then no new phones, a new code ends it', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  // (the code is settled once this tab holds its lock: a code taken in another tab gets a new one,
  // and that cleared the guesses counted so far, R47-F1)
  await expect.poll(() => app(page, (a) => a.remote.on && !!a.remote.code && a.remote.codeLocked === a.remote.code && typeof a.remote.codeLock === 'function')).toBe(true);
  const code = await app(page, (a) => a.remote.code as string);
  await expect(dlg.locator('.code')).toHaveText(code);
  await page.keyboard.press('Escape');
  // a raw client on the box's /ws, like a phone page that types codes
  const ws = new WebSocket(`ws://${FAKE}/ws`);
  await new Promise((r) => ws.once('open', r));
  ws.send('{"type":"relay"}');
  const guess = (c: string, rid: string) => ws.send(JSON.stringify({ relay: { k: 'hello', code: c === code ? '0000' : c, rid, n: 1, dev: 'Phone' } }));
  for (const c of ['1001', '1002', '1003', '1004', '1005']) guess(c, 'g1');
  // (another warning can still be up from the start, "The lights don't get ...": the guessing one by its words)
  // (at least these 5: in a full run a phone page left from an earlier test can still knock with
  // its old code on the shared fake box, and that one counts too)
  await expect(warnRow(page).filter({ hasText: 'guessing' })).toContainText(/Someone is guessing the phone remote's code: ([5-9]|\d\d+) wrong codes/);
  // (when it's more than these 5: whose, so a red run says which page it was, R47-F1)
  const others = await app(page, (a) => (a.remote.wrong as { rid: string; code: string }[]).filter((w) => w.rid !== 'g1'));
  if (others.length) { test.info().annotations.push({ type: 'other phones', description: JSON.stringify(others) }); console.log(`other phones guessing: ${JSON.stringify(others)}`); }
  for (let i = 0; i < 12; i++) guess(String(3000 + i), `x${i}`);
  await expect(warnRow(page).filter({ hasText: 'No new phone' })).toContainText('No new phone gets in for 1 min (the ones in stay)');
  await warnRow(page).filter({ hasText: 'No new phone' }).getByRole('button', { name: 'New code' }).click();
  expect(await app(page, (a) => a.remote.code)).not.toBe(code);
  ws.close();
});

test('R32-14 a newer file on a laptop that stays on its version: what to do, and the button that does it', async ({ page }) => {
  await fresh(page);
  const text = await page.evaluate(() => { const s = JSON.parse((window as any).__luxdmx.fileText()); s.minReaderVersion = '99.0.0'; s.meta.name = 'Future'; delete s.meta.id; return JSON.stringify(s); });
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /^Stay on this version/ }).click();
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: 'future.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(shows.locator('.err')).toContainText('was made with a newer LuxDMX Sequencer (it needs format 99.0.0');
  await expect(shows.locator('.err')).toContainText('switch off Stay on this version and update (best after the show)');
  await shows.getByRole('button', { name: 'Stop staying, update now' }).click();
  await expect(page.locator('.toast')).toContainText('Updates come with the installed app');
  await page.keyboard.press('Escape');
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  await expect(page.locator('.ctx').getByRole('menuitem', { name: 'Stay on this version (no updates by themselves)' })).toBeVisible();
});

test('R32-9 Check the patch walks red, green, blue and the dimmer: a wrong colour points at the mode', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await page.locator('.fl').getByRole('button', { name: 'Check the patch' }).click();
  const dlg = page.getByRole('dialog', { name: 'Check the patch' });
  await expect(dlg.locator('h3')).toHaveText('PAR 1');
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 255, 255]);
  await dlg.getByRole('button', { name: 'This one' }).click();
  await expect(dlg.getByRole('group', { name: 'Colours' })).toContainText(/Colour 1 of 4: does it look like this\?\s*Red/);
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 0, 0]);
  await dlg.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect.poll(() => channels(0, 4)).toEqual([255, 0, 255, 0]);
  // green came out as something else: the mode, said
  await dlg.getByRole('button', { name: "No, that's not what it did" }).click();
  await expect(dlg.getByTestId('wrong-mode')).toContainText('It\'s most likely in another mode. The show has it in');
  await expect(dlg.getByTestId('wrong-mode')).toContainText('the mode with 7 channels');
  await dlg.getByRole('button', { name: 'Note it, go on' }).click();
  await expect(dlg.locator('h3')).toHaveText('PAR 2');
  await expect(dlg.getByRole('status')).toContainText('Did something else (mode or channels?): PAR 1');
  // the second one: all four right
  await dlg.getByRole('button', { name: 'This one' }).click();
  for (const want of [[255, 255, 0, 0], [255, 0, 255, 0], [255, 0, 0, 255]]) {
    await expect.poll(() => channels(0, 11).then((c) => c.slice(7, 11))).toEqual(want);
    await dlg.getByRole('button', { name: 'Yes', exact: true }).click();
  }
  await expect.poll(() => channels(0, 8).then((c) => c[7])).toBe(64);   // (the dimmer at a quarter)
  await dlg.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(dlg.getByRole('status')).toContainText('1 of 2 came on.');
});
