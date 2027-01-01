// Round 35 (the weekly mobile DJ, busking from a phone), on the fake box. Dark means dark for a
// light on its own program and for a laser (R35-1), the phone's Tap obeys whoever has the tempo
// (R35-2), a MIDI clock with no Start lined up by The 1 (R35-3), live tempo makes no undo steps
// and a version kept by hand is pinned (R35-6), and the box's window in a process of its own (R35-7).
// Every fixture file is made in the test. Art-Net and sACN aren't separate here: the bridge sends
// the same frame, the box puts it out on both.
import type { Browser, Page } from '@playwright/test';
import { FAKE, openConnected, resetFake, channels, history, tab, openLibrary, patch, test, expect, startTemplate } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;

// a cheap DJ laser as OFL has them (category Laser): its Mode channel off / Auto / Sound / DMX
const LASER = { name: 'Party Laser', categories: ['Laser'], availableChannels: {
  Mode: { capabilities: [
    { dmxRange: [0, 49], type: 'NoFunction', comment: 'Laser off' },
    { dmxRange: [50, 99], type: 'Effect', effectName: 'Auto' },
    { dmxRange: [100, 149], type: 'Effect', effectName: 'Sound active', soundControlled: true },
    { dmxRange: [150, 255], type: 'Effect', effectName: 'DMX mode' }] },
  Pattern: { capabilities: [{ dmxRange: [0, 255], type: 'Effect', effectPreset: 'ColorJump', effectName: 'Patterns' }] },
  Color: { capabilities: [{ dmxRange: [0, 127], type: 'ColorPreset', comment: 'Red', colors: ['#ff0000'] }, { dmxRange: [128, 255], type: 'ColorPreset', comment: 'Green', colors: ['#00ff00'] }] },
}, modes: [{ name: '3-channel', channels: ['Mode', 'Pattern', 'Color'] }] };
// a derby on its own program (not a laser): "Sound active" stayed on through Blackout before
const DERBY = { name: 'Party Derby', categories: ['Effect', 'Color Changer'], availableChannels: {
  Mode: { capabilities: [
    { dmxRange: [0, 9], type: 'NoFunction', comment: 'Blackout' },
    { dmxRange: [10, 99], type: 'Effect', effectName: 'Auto' },
    { dmxRange: [100, 199], type: 'Effect', effectName: 'Sound active', soundControlled: true },
    { dmxRange: [200, 255], type: 'Effect', effectName: 'DMX' }] },
  Red: { capability: { type: 'ColorIntensity', color: 'Red' } },
}, modes: [{ name: '2ch', channels: ['Mode', 'Red'] }] };

async function importOfl(page: Page, name: string, j: object, at: number) {
  await tab(page, 'Fixtures');
  await openLibrary(page);
  const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
  await dlg.locator('input[type=file]').setInputFiles({ name: `${name}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(j)) });
  // (the file is read first, its maker looked up in the library index since round 60: fill the
  // count once the light it made is the one picked, or the pick puts its own count back)
  await expect(dlg.getByRole('button', { name: new RegExp(`^Add \\d+ × ${(j as { name: string }).name}$`) })).toBeVisible();
  await dlg.getByLabel('How many').fill('1');
  await dlg.getByLabel('Universe', { exact: true }).fill('0');
  const addr = dlg.getByLabel('Address', { exact: true });
  if (await addr.isVisible()) await addr.fill(String(at));
  await dlg.getByRole('button', { name: /^Add \d+ × / }).click();
  await expect(dlg).toBeHidden();
}
async function holdArm(page: Page) {
  const arm = page.locator('.top .arm');
  const box = (await arm.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.waitForTimeout(1400); await page.mouse.up();
  await expect(arm).toHaveAttribute('aria-pressed', 'true');
}
// every value channel `ch` took on the wire from `t0` on (the fake box's clock is Date.now())
const since = async (ch: number, t0: number) => (await history(0, ch)).filter(([at]) => at >= t0).map(([, v]) => v);

test('R35-1 dark means dark: Blackout, the grand master at 0 and Release all put a laser and a derby on their own programs to off at once, on the wire', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await importOfl(page, 'party-laser', LASER, 1);
  await importOfl(page, 'party-derby', DERBY, 4);
  const ids = await app(page, (a) => a.show.fixtures.map((f: any) => ({ id: f.id, address: f.address })));
  expect(ids.map((f: any) => f.address)).toEqual([1, 4]);
  const [laser, derby] = ids.map((f: any) => f.id);
  // the laser is a laser: These are my lights' kind, ⚠ in the list, waits for Arm
  expect(await app(page, (a) => { const t = a.show.fixtureTypes.find((x: any) => x.manufacturer && x.model === 'Party Laser'); return !!t?.modes.every((m: any) => m.laser); })).toBe(true);
  // the derby on Sound active (150) with its red at 200, the laser on Sound active by its Mode's list
  await page.evaluate(([l, d]) => {
    const a = (window as any).__luxdmx;
    a.show.cueLists.push({ id: 'LD', name: 'Derby', end: 'stop', cues: [{ id: 'd1', name: 'Party', values: { [d]: { raw: { 0: 150, 1: 200 } } }, fade: 0, advance: { mode: 'manual' } }] });
    a.show.cueLists.push({ id: 'LL', name: 'Laser', end: 'stop', releaseTime: 0, cues: [{ id: 'l1', name: 'Laser on', values: { [l]: { effectMacro: 2 / 3, raw: { 1: 80 } } }, fade: 0, advance: { mode: 'manual' } }] });
    a.markDirty(0);
  }, [laser, derby]);
  await page.waitForTimeout(200);
  await app(page, (a) => a.go('LD'));
  await expect.poll(() => channels(0, 5)).toEqual([0, 0, 0, 150, 200]);
  // the laser's list on before arming: nothing (a machine waits for Arm)
  await app(page, (a) => a.go('LL'));
  await page.waitForTimeout(500);
  expect((await channels(0, 3))[0]).toBe(0);
  await holdArm(page);
  await app(page, (a) => a.engine.stop('LL'));
  await page.waitForTimeout(200);
  await app(page, (a) => a.go('LL'));
  await expect.poll(async () => { const v = (await channels(0, 3))[0]; return v >= 100 && v <= 149; }).toBe(true);
  const sound = (await channels(0, 1))[0];

  // Blackout on the top bar: both modes to their off in the first frames, nothing in between
  let t0 = Date.now();
  await page.locator('.top').getByRole('button', { name: 'Blackout' }).click();
  await expect.poll(() => channels(0, 5), { timeout: 2000 }).toEqual([0, 0, 0, 0, 0]);
  const tB = Date.now() - t0;
  expect((await since(1, t0)).every((v) => v === sound || v === 0)).toBe(true);
  expect((await since(4, t0)).every((v) => v === 150 || v === 0)).toBe(true);
  await page.waitForTimeout(700);                                   // (past the double-press guard)
  await page.locator('.top').getByRole('button', { name: 'Blackout' }).click();
  await expect(page.locator('.top .bo')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await channels(0, 5)).slice(3)).toEqual([150, 200]);

  // the grand master at 0 (the top bar's slider): the same; at half the derby's mode stays, its red halves
  t0 = Date.now();
  await page.locator('.top').getByLabel('Grand master').fill('0');
  await expect.poll(() => channels(0, 5), { timeout: 2000 }).toEqual([0, 0, 0, 0, 0]);
  const tG = Date.now() - t0;
  expect((await since(4, t0)).every((v) => v === 150 || v === 0)).toBe(true);
  expect((await since(1, t0)).every((v) => v === sound || v === 0)).toBe(true);
  await page.locator('.top').getByLabel('Grand master').fill('0.5');
  await expect.poll(async () => (await channels(0, 5)).slice(3)).toEqual([150, 100]);
  await page.locator('.top').getByLabel('Grand master').fill('1');
  await expect.poll(async () => (await channels(0, 5)).slice(3)).toEqual([150, 200]);

  // Release all: the derby's mode jumps to off as its look lets go, never through Auto (10..99)
  t0 = Date.now();
  await app(page, (a) => a.releaseAll());
  await expect.poll(async () => (await channels(0, 5))[3], { timeout: 15000 }).toBe(0);
  const rel = await since(4, t0);
  expect(rel.every((v) => v === 150 || v === 0), rel.join(',')).toBe(true);

  // the laser again, then disarmed: off at once
  await app(page, (a) => a.go('LL'));
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(sound);
  await page.locator('.top .arm').click();
  await expect.poll(() => channels(0, 1), { timeout: 2000 }).toEqual([0]);
  console.log(`R35-1 wire: laser Sound ${sound}; Blackout to all 0 in ${tB} ms, grand master 0 in ${tG} ms; Release all: derby mode ${[...new Set(rel)].join(' then ')}`);
});

// ---- the tempo
async function laptopWithRemote(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  const code = (await dlg.locator('.code').textContent())!.trim();
  await dlg.getByRole('button', { name: 'Close' }).first().click().catch(() => page.keyboard.press('Escape'));
  return code;
}
async function phoneFor(browser: Browser, code: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote#k=${code}`);
  await expect(phone.locator('#grid .tile', { hasText: 'Tap' }).first()).toBeVisible();
  return phone;
}
async function phoneTaps(phone: Page, ms: number, n = 5) {
  const t = phone.locator('#grid .tile', { hasText: 'Tap' }).first();
  // (on a fixed beat: a wait after each click let a loaded machine's slow clicks drag the tempo down)
  await t.hover();
  const t0 = Date.now();
  for (let i = 0; i < n; i++) { await phone.waitForTimeout(Math.max(0, t0 + i * ms - Date.now())); await t.click(); }
  await phone.waitForTimeout(ms);
}
const midiIn = (page: Page) => page.addInitScript(() => {
  const input: any = { name: 'DJ software', onmidimessage: null };
  (window as any).__midiIn = input;
  (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', input]]), onstatechange: null });
});
async function followClock(page: Page) {
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: /Follow the MIDI clock/ }).click();
  await page.keyboard.press('Escape');
}
// the clock at `bpm` from now: with `start` a Start first; the DJ's own beat `lead` ticks into the run
const runClock = (page: Page, bpm: number, start: boolean, lead = 0) => page.evaluate(([bpm, start, lead]) => {
  const inp = (window as any).__midiIn, g = 60000 / bpm / 24, t0 = performance.now(); let i = 0;
  if (start) inp.onmidimessage({ data: new Uint8Array([0xfa]), timeStamp: t0 });
  (window as any).__beat0 = t0 + (lead as number) * g; (window as any).__period = g * 24;
  (window as any).__ticker = setInterval(() => { while (t0 + i * g <= performance.now()) inp.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t0 + i++ * g }); }, 5);
}, [bpm, start, lead] as const);
const stopClock = (page: Page) => page.evaluate(() => clearInterval((window as any).__ticker));
// how far the page's beat sits off the DJ's (-0.5..0.5 of a beat), the mean of a few looks
const beatOff = (page: Page) => page.evaluate(() => new Promise<number>((res) => {
  const a = (window as any).__luxdmx, w = window as any, offs: number[] = [];
  const id = setInterval(() => {
    const e = a.engine.beatTarget - (performance.now() - w.__beat0) / w.__period;
    offs.push((((e % 1) + 1.5) % 1) - 0.5);
    if (offs.length >= 8) { clearInterval(id); offs.sort((x, y) => x - y); res(offs[4]); }
  }, 61);
}));

test('R35-2 the phone\'s Tap: sets the show\'s tempo with no undo step; while a MIDI clock has the tempo it changes nothing and the laptop says why', async ({ page, browser }) => {
  test.setTimeout(90_000);
  await midiIn(page);
  const code = await laptopWithRemote(page);
  const phone = await phoneFor(browser, code);
  await app(page, (a) => { a.show.settings.bpm = 90; a.checkpoint(); });
  const steps = await app(page, (a) => a.history.undoDepth);
  await phoneTaps(phone, 500);
  await expect.poll(() => app(page, (a) => a.show.settings.bpm)).toBeGreaterThan(110);
  expect(await app(page, (a) => a.show.settings.bpm)).toBeLessThan(135);
  await page.waitForTimeout(800);                                   // (the live tempo's save)
  expect(await app(page, (a) => a.history.undoDepth)).toBe(steps);
  expect(await app(page, (a) => JSON.parse(a.lastSnap).settings.bpm)).toBe(await app(page, (a) => a.show.settings.bpm));
  // a DAW's clock with a Start at 100: the phone's taps at 150 change nothing
  await followClock(page);
  await runClock(page, 100, true);
  await expect.poll(() => app(page, (a) => a.tempoSource)).toBe('clock');
  const saved = await app(page, (a) => a.show.settings.bpm);
  await phoneTaps(phone, 400);
  await expect(page.locator('.toast', { hasText: 'The tempo comes from the MIDI clock now' }).first()).toBeVisible();
  expect(await app(page, (a) => a.show.settings.bpm)).toBe(saved);
  expect(Math.round(await app(page, (a) => a.bpm))).toBe(100);
  await stopClock(page);
  await phone.context().close();
});

test('R35-3 a MIDI clock with no Start (DJ software): the beat sits off; The 1 pressed on the DJ\'s 1 puts it on the clock\'s beat', async ({ page }) => {
  test.setTimeout(90_000);
  await midiIn(page);
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await followClock(page);
  // 128 BPM, the DJ's beat 9 ticks into the run (the clock started mid-beat)
  await runClock(page, 128, false, 9);
  await expect.poll(() => app(page, (a) => a.tempoSource)).toBe('clock');
  await page.waitForTimeout(3000);
  const before = await beatOff(page);
  expect(Math.abs(before)).toBeGreaterThan(0.25);
  // The 1, pressed 4 ms after one of the DJ's beats (timed in the page: Playwright's own click lands anywhere)
  await page.evaluate(() => new Promise<void>((res) => {
    const w = window as any, next = w.__beat0 + Math.ceil((performance.now() - w.__beat0) / w.__period + 1) * w.__period + 4;
    setTimeout(() => { document.querySelector<HTMLElement>('button[aria-label="This is the 1"]')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); res(); }, next - performance.now());
  }));
  await page.waitForTimeout(2500);
  const after = await beatOff(page);
  expect(Math.abs(after)).toBeLessThan(0.05);
  expect(await app(page, (a) => a.oneBy)).toBe('hand');
  console.log(`R35-3 no Start: the beat ${before.toFixed(3)} of a beat off the DJ's, after The 1 ${after.toFixed(3)}`);
  await stopClock(page);
});

test('R35-6 taps all evening make no undo steps; a version kept by hand is pinned', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.waitForTimeout(500);
  await app(page, (a) => a.checkpoint());
  const steps = await app(page, (a) => a.history.undoDepth);
  const tap = page.locator('.top').getByRole('button', { name: 'Tap' }).first();
  // two songs' worth of taps, slow then quick (a click from here takes a little longer than asked)
  const bpms: number[] = [];
  for (const ms of [650, 380]) {
    for (let i = 0; i < 5; i++) { await tap.click(); await page.waitForTimeout(ms); }
    await page.waitForTimeout(2200);                               // (a new count)
    bpms.push(await app(page, (a) => a.show.settings.bpm));
  }
  expect(bpms[1] - bpms[0], bpms.join(' then ')).toBeGreaterThan(15);
  await page.waitForTimeout(800);
  expect(await app(page, (a) => a.history.undoDepth)).toBe(steps);
  // Keep a version now: pinned
  await page.locator('.top').getByRole('button', { name: /Your shows/ }).or(page.locator('.top button.show')).first().click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: 'Versions of this show…' }).click();
  const d = page.getByRole('dialog', { name: /^Versions of/ });
  await d.getByRole('button', { name: 'Keep a version now' }).click();
  const hand = d.getByRole('list', { name: 'Versions' }).locator('li').filter({ hasText: 'Kept by hand' });
  await expect(hand.locator('.pin')).toBeVisible();
  await expect(hand.getByRole('button', { name: 'Unpin' })).toBeVisible();
});

test('R35-7 the box\'s window has a process of its own: with the 3D stage open a fade still reaches the wire nearly every frame', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 30000 });
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.push({ id: 'F', name: 'Fade', end: 'stop', cues: [{ id: 'f1', name: 'Up', values: Object.fromEntries(ids.map((id: string) => [id, { intensity: 1 }])), fade: 8, advance: { mode: 'manual' } }] });
    a.markDirty(0);
  });
  await page.waitForTimeout(300);
  await app(page, (a) => a.go('F'));
  await page.waitForTimeout(2000);
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  const h = (await history(0, 1)).filter(([at]) => at >= t0 && at < t0 + 3000);
  const fps = h.length / 3;
  console.log(`R35-7 wire with 3D open: ${fps.toFixed(1)} changes a second on D 1 (40 at most)`);
  expect(fps).toBeGreaterThan(25);
});
