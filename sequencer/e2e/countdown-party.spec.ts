// Review 61: a countdown party run by a host who isn't technical (review61/REPORT.md). The rig made
// the way the host makes it (These are my lights: 6 PARs, 2 heads, a bar, a strobe, a hazer; Looks
// for a DJ), the fake box on stage. The midnight moment on the second with its countdown on the
// laptop and the phone (R61-1, R61-10), the Autopilot waiting for the timetable (R61-2), a laptop
// that slept over it (R61-6), the guests' phones and the host's own (R61-3, R61-4), the shelf
// laptop's keyboard mashed (R61-5). Measured on the engine and on the wire.
import type { Browser, Page } from '@playwright/test';
import WebSocket from 'ws';
import { FAKE, openConnected, resetFake, channels, history, test, expect } from './helpers';

const app = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
const appArg = <T, A>(page: Page, f: (a: any, x: A) => T, x: A) => page.evaluate(([src, y]) => (0, eval)(src as string)((window as any).__luxdmx, y), [f.toString(), x] as const) as Promise<T>;
const Y = 2026;
const at = (h: number, m: number, s: number) => new Date(Y, 11, 31, h, m, s).getTime();
const MID = new Date(Y + 1, 0, 1, 0, 0, 0).getTime();
// the page's clock against this process's (the fake box stamps its history with the latter)
async function offset(page: Page) { const a = Date.now(); const f = await page.evaluate(() => Date.now()); const b = Date.now(); return f - (a + b) / 2; }
const relay = (ws: WebSocket, m: Record<string, unknown>) => ws.send(JSON.stringify({ relay: m }));

test.beforeEach(async () => { await resetFake(); });

// The host's rig: PARs at 1/8/15/22/29/36 (7 ch), heads 43/51, bar 59, strobe 83-84, hazer 85-86
async function buildParty(page: Page) {
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  const set = async (what: string, n: string) => { const l = d.getByLabel(`How many ${what}`); await l.fill(n); await l.blur(); };
  await set('LED PARs', '6'); await set('Moving heads', '2'); await set('LED bars', '1'); await set('Strobes', '1'); await set('Fog or haze', '1');
  const fogTypes = await d.getByLabel('Channels of the Fog or haze').locator('option').allInnerTexts();
  await d.getByLabel('Channels of the Fog or haze').selectOption({ index: fogTypes.findIndex((t) => /haze/i.test(t)) });
  await d.getByRole('radio', { name: /Small/ }).click();
  await d.getByRole('radio', { name: /Looks for a DJ/ }).click();
  await d.getByLabel('Name of the show').fill('NYE');
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done).toBeVisible({ timeout: 20000 });
  await done.getByRole('button', { name: 'Try the looks' }).click();
  await expect.poll(() => app(page, (a) => a.view)).toBe('live');
}
const liveTile = (page: Page, text: string | RegExp) => page.locator('.live .tile', { hasText: text }).first();
const looksCue = (page: Page) => app(page, (a) => { const l = a.liveList, st = a.engine.status(l.id); return st.running && !st.releasing ? l.cues[st.index].name : '-'; });
async function timetable(page: Page) {
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('schedule');
  await page.keyboard.press('Enter');
  return page.getByRole('dialog', { name: 'Timetable' });
}
async function phoneFor(browser: Browser, code: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote#k=${code}`);
  return phone;
}
async function remoteOn(page: Page) {
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  return { dlg, code: (await dlg.locator('.code').textContent())!.trim() };
}

test('R61-1/R61-10: a row counted down to: 0:10 .. 1 big on the laptop and the phone, the look lands on the second', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await page.clock.install({ time: at(23, 50, 0) });
  await buildParty(page);
  const { dlg: rd, code } = await remoteOn(page);
  const phone = await phoneFor(browser, code);
  await expect(phone.locator('#grid .tile.cue').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rd).toBeHidden();
  // the row the host makes: Add a time, count down, 00:00:00, play look 9
  const dlg = await timetable(page);
  await dlg.getByRole('button', { name: 'Add a time' }).click();
  const row = dlg.locator('[data-entry]').first();
  await row.getByRole('button', { name: 'count down' }).click();
  await expect(row.getByRole('button', { name: 'count down' })).toHaveAttribute('aria-pressed', 'true');
  await row.getByLabel('Time').fill('00:00:00');
  await row.getByLabel('Time').press('Enter');
  await row.getByLabel('Cue', { exact: true }).selectOption({ index: 8 });
  const target = await app(page, (a) => { const e = a.show.settings.schedule[0]; return a.show.cueLists.find((l: any) => l.id === e.do.list).cues.find((c: any) => c.id === e.do.cue).name; });
  expect(await app(page, (a) => { const e = a.show.settings.schedule[0]; return [e.at, e.sec ?? 0, e.count]; })).toEqual(['00:00', 0, true]);
  await page.keyboard.press('Escape');
  // a steady look, the autopilot off: the first change on the wire is the timetable's
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.liveList.id, 0); });
  await page.clock.setSystemTime(at(23, 59, 48));
  // the laptop: big, in seconds; the phone: the moment's tile and its line under Next
  const big = page.getByTestId('countdown');
  await expect(big).toBeVisible({ timeout: 5000 });
  await expect(big.locator('.num')).toHaveText(/^(1[0-2]|[1-9]|0:1[0-2])$/);
  const tile = phone.locator('#grid .tile', { hasText: 'Count down now' });
  await expect(tile).toBeVisible({ timeout: 10_000 });
  await expect(tile.locator('.sub')).toContainText(/0:\d\d/);
  await expect(phone.locator('#next')).toContainText('⏱');
  const seen = new Set<string>();
  for (let i = 0; i < 40 && Date.now(); i++) { const t = await big.locator('.num').textContent().catch(() => null); if (t) seen.add(t); if (t === '1') break; await page.waitForTimeout(250); }
  expect([...seen].filter((x) => /^\d$/.test(x)).length).toBeGreaterThanOrEqual(5);      // 9, 8, 7 ... counted
  await expect.poll(() => looksCue(page), { timeout: 8000 }).toBe(target);
  await page.waitForTimeout(1500);
  // on the wire: the first change of the PARs after 23:59:59.5 is at 00:00:00, within a frame or two
  const off = await offset(page);
  let first = Infinity;
  for (const ch of [1, 2, 3, 4, 8, 9, 10, 11]) {
    const h = await history(0, ch);
    let prev: number | undefined;
    for (const [t, v] of h) { const pt = t + off; if (pt < MID - 500) { prev = v; continue; } if (prev !== undefined && v !== prev) { first = Math.min(first, pt); break; } prev = v; }
  }
  expect(Math.abs(first - MID)).toBeLessThan(150);
  await expect(big).toBeHidden();
  await phone.context().close();
});

test('R61-2: a timetable look holds the Autopilot; a list the timetable starts has the stage until it ends, then the Autopilot goes on', async ({ page }) => {
  test.setTimeout(150_000);
  await page.clock.install({ time: at(23, 50, 0) });
  await buildParty(page);
  await liveTile(page, 'Autopilot').click();
  await expect.poll(() => app(page, (a) => a.autopilot)).toBe(true);
  // a short countdown list: 3, 2, 1 a second each at 10/20/30 % white, then Burst at full for 2 s
  const pars = await app(page, (a) => a.show.fixtures.filter((f: any) => /PAR/i.test(f.name)).map((f: any) => f.id));
  await appArg(page, (a, ids: string[]) => {
    const white = (v: number) => Object.fromEntries(ids.map((id) => [id, { intensity: v, color: { r: 1, g: 1, b: 1 } }]));
    const l = a.liveList;
    a.show.cueLists.push({ id: 'lmid', name: 'Midnight', end: 'release', priority: 'high', cues: [
      { id: 'm3', name: '3', values: white(0.1), fade: 0, advance: { mode: 'wait', time: 1 } }, { id: 'm2', name: '2', values: white(0.2), fade: 0, advance: { mode: 'wait', time: 1 } },
      { id: 'm1', name: '1', values: white(0.3), fade: 0, advance: { mode: 'wait', time: 1 } }, { id: 'mb', name: 'Burst', values: white(1), fade: 0, advance: { mode: 'wait', time: 2 } }] });
    a.show.settings.schedule = [{ id: 'look', at: '00:00', do: { do: 'goto', list: l.id, cue: l.cues[8].id } }, { id: 'mid', at: '00:00', sec: 30, do: { do: 'start', list: 'lmid' } }];
    a.markDirty(0);
  }, pars);
  const target = await app(page, (a) => a.liveList.cues[8].name);
  await page.clock.setSystemTime(at(23, 59, 56));
  await expect.poll(() => looksCue(page), { timeout: 10_000 }).toBe(target);
  expect(await app(page, (a) => a.autoHeld)).toBe(true);
  await expect(page.locator('.toast')).toContainText('Auto GO waits on it');
  // four bars at 120 BPM go by: still midnight's look
  await page.waitForTimeout(10_000);
  expect(await looksCue(page)).toBe(target);
  // B: the list at 00:00:30 gets the stage; the PAR's dimmer is the list's 10 %, not the Autopilot's full
  await page.clock.setSystemTime(at(23, 59, 59) + 30_500);
  await expect.poll(() => app(page, (a) => a.autoYield), { timeout: 10_000 }).toBe('lmid');
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 6000 }).toBeLessThan(90);     // (3, 2, 1: 26, 51, 77)
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 6000 }).toBe(255);             // the Burst
  // it ends (release): the Autopilot is back with a look of its own
  await expect.poll(() => app(page, (a) => a.autoYield), { timeout: 15_000 }).toBe('');
  await expect.poll(() => looksCue(page), { timeout: 5000 }).not.toBe('-');
});

test('R61-6: asleep over 23:59: a list plays where it would be by now or is skipped, a countdown is missed, said', async ({ page }) => {
  test.setTimeout(120_000);
  await buildParty(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    const white = (v: number) => Object.fromEntries(a.show.fixtures.map((f: any) => [f.id, { intensity: v }]));
    const cues: any[] = [{ id: 'mw', name: 'Wait', values: {}, fade: 0, advance: { mode: 'wait', time: 50 } }];
    for (let n = 10; n >= 1; n--) cues.push({ id: 'm' + n, name: String(n), values: white((11 - n) / 10), fade: 0, advance: { mode: 'wait', time: 1 } });
    cues.push({ id: 'mb', name: 'Burst', values: white(1), fade: 0, advance: { mode: 'wait', time: 8 } });
    a.show.cueLists.push({ id: 'lmid', name: 'Midnight', cues, end: 'release', priority: 'high' });
    a.show.cueLists.push({ id: 'lc', name: 'Confetti moment', cues: [{ id: 'c', name: 'Bang', values: white(1), fade: 0, advance: { mode: 'wait', time: 3 } }], end: 'release' });
    a.show.settings.schedule = [{ id: 'nye', at: '23:59', do: { do: 'start', list: 'lmid' } }];
    a.checkpoint();
  });
  // (the engines have the new lists with the next frame)
  await page.waitForTimeout(800);
  // (this tab holds the show's output, as the one playing at the party does)
  await page.evaluate(() => (window as any).__luxdmx.takeOutput());
  await expect.poll(() => app(page, (a) => !!a.outLock)).toBe(true);
  const cue = (id: string) => appArg(page, (a, x: string) => { const l = a.show.cueLists.find((y: any) => y.id === x), s = a.engine.status(x); return s.running && !s.releasing ? l.cues[s.index].name : '-'; }, id);
  const wake = (from: number[], to: number[]) => page.evaluate(([f, t]) => { const a = (window as any).__luxdmx; a.runSchedule(new Date(f[0], f[1], f[2], f[3], f[4], f[5])); a.runSchedule(new Date(t[0], t[1], t[2], t[3], t[4], t[5])); }, [from, to]);
  await wake([2026, 11, 31, 23, 58, 30], [2027, 0, 1, 0, 0, 5]);           // woke 65 s late: the Burst, not the Wait
  await expect.poll(() => cue('lmid')).toBe('Burst');
  await expect(page.locator('.toast')).toContainText('caught up');
  await page.evaluate(() => (window as any).__luxdmx.engine.stop('lmid'));
  await expect.poll(() => cue('lmid')).toBe('-');
  await wake([2027, 0, 2, 23, 58, 30], [2027, 0, 3, 0, 2, 30]);            // 150 s late: past its end
  await expect(page.locator('.toast')).toContainText('would have ended by now');
  await page.waitForTimeout(500);
  expect(await cue('lmid')).toBe('-');
  await page.evaluate(() => { (window as any).__luxdmx.show.settings.schedule = [{ id: 'bang', at: '00:00', count: true, do: { do: 'start', list: 'lc' } }]; });
  await wake([2027, 0, 3, 23, 58, 30], [2027, 0, 4, 0, 1, 10]);
  await page.waitForTimeout(500);
  expect(await cue('lc')).toBe('-');
  await expect(page.locator('.warn, .toast').filter({ hasText: 'missed: the laptop was asleep' }).first()).toBeVisible();
});

test('R61-3/R61-4: guest phones leave tempo, FX and haze alone; the host\'s own phone keeps Blackout; Put back', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await buildParty(page);
  const { dlg, code } = await remoteOn(page);
  await dlg.getByLabel(/A guest phone/).check();
  await expect(dlg.getByLabel('Tempo, FX and haze')).not.toBeChecked();
  const host = await phoneFor(browser, code), guest = await phoneFor(browser, code);
  await expect(guest.locator('#grid .tile.cue').first()).toBeVisible();
  await expect(host.locator('#grid .tile.cue').first()).toBeVisible();
  for (const name of ['Tempo', 'FX speed', 'FX size', 'Haze', 'Energy']) await expect(guest.locator('#grid .tile', { hasText: name })).toHaveCount(0);
  // raw presses for them (an old page still showing them): nothing changes
  const ws = new WebSocket(`ws://${FAKE}/ws`);
  await new Promise((r) => ws.once('open', r));
  const ids = await app(page, (a) => Object.fromEntries(a.pages.flatMap((p: any) => p.widgets).filter((w: any) => w.type === 'fader' || w.type === 'special').map((w: any) => [`${w.type}:${w.target ?? w.do}`, w.id])));
  relay(ws, { k: 'hello', code, rid: 'raw' });
  for (const k of ['fader:bpm', 'fader:fxSpeed', 'fader:fxSize', 'fader:haze']) if (ids[k]) relay(ws, { k: 'fader', code, rid: 'raw', w: ids[k], v: 1 });
  if (ids['special:haze']) relay(ws, { k: 'tap', code, rid: 'raw', w: ids['special:haze'] });
  relay(ws, { k: 'bpm', code, rid: 'raw', v: 200 });
  relay(ws, { k: 'bo', code, rid: 'raw', on: true });
  relay(ws, { k: 'alive', code, rid: 'raw', held: [] });
  await expect.poll(() => app(page, (a) => a.remote.list.some((p: any) => p.rid === 'raw'))).toBe(true);
  await page.waitForTimeout(500);
  expect(await app(page, (a) => [Math.round(a.show.settings.bpm), a.fxSpeed, a.fxSize, a.hazeOn, a.blackout])).toEqual([120, 1, 1, false, false]);
  expect((await channels(0, 90))[84] ?? 0).toBe(0);             // the hazer never hazed
  ws.close();
  // the host marks their own phone (the one that joined first)
  const rows = dlg.locator('.ph');
  await expect(rows).toHaveCount(3, { timeout: 10_000 });
  const hostRid = await app(page, (a) => a.remote.list[0].rid);
  await dlg.getByLabel(/This is mine/).first().check();
  expect(await app(page, (a) => [...a.remote.mine])).toEqual([hostRid]);
  const mine = (await app(page, (a) => a.remote.list[0].rid)) === hostRid ? host : guest;
  const other = mine === host ? guest : host;
  await expect(mine.locator('#grid .tile', { hasText: 'Tempo' }).or(mine.locator('#grid .fader', { hasText: /Tempo|FX speed/ })).first()).toBeVisible({ timeout: 15_000 });
  await expect(other.locator('#grid .fader', { hasText: /Tempo|FX speed/ })).toHaveCount(0);
  // the host's Blackout (held on the phone's own button): the wire goes dark
  const bo = mine.locator('#bo');
  await bo.dispatchEvent('pointerdown'); await mine.waitForTimeout(700); await bo.dispatchEvent('pointerup');
  await expect.poll(() => app(page, (a) => a.blackout), { timeout: 5000 }).toBe(true);
  await expect.poll(async () => (await channels(0, 60)).every((v, i) => v === 0 || i >= 42), { timeout: 5000 }).toBe(true);
  await page.evaluate(() => (window as any).__luxdmx.setBlackout(false));
  // the guest's own Blackout does nothing
  const gbo = other.locator('#bo');
  await gbo.dispatchEvent('pointerdown'); await other.waitForTimeout(700); await gbo.dispatchEvent('pointerup');
  await other.waitForTimeout(800);
  expect(await app(page, (a) => a.blackout)).toBe(false);
  // ticked: they may; what they changed is put back in one tap
  await dlg.getByLabel('Tempo, FX and haze').check();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.setLiveTempo(200); a.fxSpeed = 4; a.fxSize = 2; });
  const put = dlg.getByRole('button', { name: 'Put back what phones changed' });
  await expect(put).toBeVisible();
  await put.click();
  await expect(page.locator('.toast')).toContainText('Put back: Tempo 200 → 120 BPM');
  expect(await app(page, (a) => [Math.round(a.show.settings.bpm), a.fxSpeed, a.fxSize])).toEqual([120, 1, 1]);
  await host.context().close(); await guest.context().close();
});

test('R61-5: the shelf laptop\'s keyboard mashed: unlocked it waits with Put back; locked for a party no haze or effect stays on', async ({ page }) => {
  test.setTimeout(180_000);
  await buildParty(page);
  await liveTile(page, 'Autopilot').click();
  await page.waitForTimeout(1000);
  const st = () => app(page, (a) => ({ cues: a.liveList.cues.length, blackout: a.blackout, haze: a.hazeOn, fx: a.engine.liveEffects().length, auto: a.autopilot }));
  const before = await st();
  const KEYS = [...'abcdefghijklmnopqrstuvwxyz1234567890', ';', "'", ',', '.', '[', ']', '-', '='];
  // a palm on the keys: the whole row in one go (a key a few ms after the other), twice
  async function mash() {
    for (let round = 0; round < 2; round++) {
      await page.keyboard.type(KEYS.join(''), { delay: 15 });
      if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
    }
    for (const k of [' ', 'b', ';', "'"]) { await page.keyboard.down(k); await page.waitForTimeout(800); await page.keyboard.up(k); }
  }
  await mash();
  const warn = page.locator('.warn, .toast').filter({ hasText: 'Lots of keys at once' }).first();
  await expect(warn).toBeVisible();
  await warn.getByRole('button', { name: 'Put back what the keys did' }).click();
  await page.waitForTimeout(500);
  const after = await st();
  expect({ ...after, fx: after.fx <= before.fx }).toEqual({ ...before, fx: true });
  expect((await channels(0, 1))[0]).toBeGreaterThan(0);        // not dark
  // locked for a party (the phone remote on: it's the first item)
  const { dlg } = await remoteOn(page);
  await page.keyboard.press('Escape'); await expect(dlg).toBeHidden();
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: /Lock for a party/ }).click();
  const q = page.getByRole('dialog').last();
  await q.locator('input').first().fill('2027');
  await q.getByRole('button').filter({ hasText: /Lock|OK|Set/ }).first().click();
  await expect.poll(() => app(page, (a) => [a.locked, !!a.show.settings.lockTouch])).toEqual([true, true]);
  await page.locator('body').click({ position: { x: 700, y: 880 } }).catch(() => {});
  const t0 = Date.now();
  await mash();
  await page.waitForTimeout(1500);
  expect(await app(page, (a) => [a.hazeOn, a.engine.liveEffects().length, a.blackout, a.liveList.cues.length])).toEqual([false, 0, false, before.cues]);
  const haze = (await history(0, 85)).filter(([t]) => t >= t0).map(([, v]) => v);
  expect(haze.every((v) => v === 0)).toBe(true);
});
