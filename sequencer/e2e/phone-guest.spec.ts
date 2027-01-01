// What the phones get (R41-7): the DJ's phone as a guest phone. Ticked in the Phone dialog (the show
// not locked): the phone gets the looks, the flashes and Tap, but no Grand master, no Fade out or
// Release all, no Blackout, and never a machine; a raw message for them changes nothing on the wire.
import type { Browser, Page } from '@playwright/test';
import WebSocket from 'ws';
import { FAKE, openConnected, resetFake, channels, test, expect, startTemplate } from './helpers';

const appState = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
async function phoneFor(browser: Browser, code: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote#k=${code}`);
  return phone;
}
const relay = (ws: WebSocket, m: Record<string, unknown>) => ws.send(JSON.stringify({ relay: m }));

test.beforeEach(async () => { await resetFake(); });

test('R41-7: a guest phone for the DJ: the looks and Tap, no masters, no blackout, no machines', async ({ page, browser }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  // a confetti cannon and its shot list: the generated page gets a button for it
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, s = a.show;
    s.fixtures.push({ id: 'cf', name: 'Confetti', typeId: 'gen-confetti', mode: '', universe: 0, address: 200, x: 0.5, y: 0.1 });
    s.cueLists.push({ id: 'M', name: 'Confetti', end: 'stop', cues: [{ id: 'm1', name: 'Shot', values: { cf: { confetti: 1 } }, fade: 0, advance: { mode: 'manual' } }] });
    a.markDirty(0);
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live [data-widget="sfx-M"]')).toBeVisible();
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  const code = (await dlg.locator('.code').textContent())!.trim();
  // the guest preset
  await dlg.getByLabel(/A guest phone/).check();
  await expect(page.locator('.toast', { hasText: 'Phones get every live page, a guest phone' })).toBeVisible();
  await expect(dlg.getByLabel('Grand master')).not.toBeChecked();
  expect(await appState(page, (a) => a.show.settings.phones)).toEqual({ guest: true });
  expect(await appState(page, (a) => a.locked)).toBe(false);
  const phone = await phoneFor(browser, code);
  await expect(phone.locator('#grid .tile.cue').first()).toBeVisible();
  await expect(phone.locator('#grid .tile', { hasText: 'Blinder' }).first()).toBeVisible();
  await expect(phone.locator('#grid .fader', { hasText: 'Grand master' })).toHaveCount(0);
  await expect(phone.locator('#grid .tile', { hasText: 'Fade out' })).toHaveCount(0);
  await expect(phone.locator('#grid .tile', { hasText: 'Release all' })).toHaveCount(0);
  await expect(phone.locator('#grid .tile', { hasText: 'Confetti' })).toHaveCount(0);
  // a look from the phone plays
  await phone.locator('#grid .tile.cue').first().click();
  await expect.poll(async () => (await channels(0, 24)).some((v) => v > 0)).toBe(true);
  // what it may not have, sent raw (a phone page that still shows it): nothing changes
  const ws = new WebSocket(`ws://${FAKE}/ws`);
  await new Promise((r) => ws.once('open', r));
  await page.evaluate(() => (window as any).__luxdmx.armMachines(true));
  relay(ws, { k: 'hello', code, rid: 'raw' });
  relay(ws, { k: 'bo', code, rid: 'raw', on: true });
  relay(ws, { k: 'tap', code, rid: 'raw', w: 'relall' });
  relay(ws, { k: 'down', code, rid: 'raw', w: 'sfx-M' });
  relay(ws, { k: 'fader', code, rid: 'raw', w: 'gm', v: 0 });
  relay(ws, { k: 'tap', code, rid: 'raw', w: 'tap' });                     // (one it may: the last word, so all came)
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.remote.list.find((p: any) => p.rid === 'raw')?.last ?? '')).toContain('tap');
  expect(await appState(page, (a) => [a.blackout, a.grandMaster, a.engine.status('M').running])).toEqual([false, 1, false]);
  expect((await channels(0, 24)).some((v) => v > 0)).toBe(true);           // the look still on
  expect((await channels(0, 200))[199]).toBe(0);                           // the cannon never got a thing
  ws.close();
  // Grand master ticked: on the phone now
  await dlg.getByLabel('Grand master').check();
  await expect(phone.locator('#grid .fader', { hasText: 'Grand master' })).toHaveCount(1, { timeout: 15_000 });
  expect(await appState(page, (a) => a.show.settings.phones)).toEqual({ guest: true, gm: true });
  // a page picked: only that page
  await dlg.getByLabel('The live page phones get').selectOption({ index: 1 });
  expect(await appState(page, (a) => a.show.settings.phones.page)).toBe(await appState(page, (a) => a.pages[0].id));
  // your own phone again: everything
  await dlg.getByLabel(/A guest phone/).uncheck();
  await expect(phone.locator('#grid .tile', { hasText: 'Release all' })).toHaveCount(1, { timeout: 15_000 });
  await phone.context().close();
});

// R61-F1: Undo after a guest said "Undone: a change" (review 61). A guest's tempo goes into the undo
// step it came in (never one of its own); that step says so now, with the phone's name.
test('R61-F1: Undo after a guest\'s tempo says what it took back, and whose', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  const code = (await dlg.locator('.code').textContent())!.trim();
  await dlg.getByLabel(/A guest phone/).check();
  await dlg.getByLabel('Tempo, FX and haze').check();
  expect(await appState(page, (a) => a.show.settings.phones)).toEqual({ guest: true, feel: true });
  const bpm0 = await appState(page, (a) => Math.round(a.show.settings.bpm));
  const ws = new WebSocket(`ws://${FAKE}/ws`);
  await new Promise((r) => ws.once('open', r));
  relay(ws, { k: 'hello', code, rid: 'g1', dev: 'iPhone' });
  relay(ws, { k: 'bpm', code, rid: 'g1', n: 1, v: 200 });
  await expect.poll(() => appState(page, (a) => Math.round(a.show.settings.bpm))).toBe(200);
  ws.close();
  // (no step of its own: the next look at the show makes none either)
  const depth = await appState(page, (a) => { a.checkpoint(); return a.history.undoDepth; });
  await page.waitForTimeout(600);
  expect(await appState(page, (a) => { a.checkpoint(); return a.history.undoDepth; })).toBe(depth);
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.toast')).toContainText('Undone: what the phones get; tempo 200 BPM from a guest\'s iPhone');
  expect(await appState(page, (a) => [Math.round(a.show.settings.bpm), a.show.settings.phones])).toEqual([bpm0, { guest: true }]);
});
