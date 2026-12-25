// Round 26, batch B (review 26: a club DJ who runs the lights alone). Where the 1 is: the 1 button
// pressed on a beat (Auto GO's changes land every bar from it, on the box's wire), a MIDI clock's
// Start and Song Position + Continue; the music's energy on a built track as the fake microphone
// (src/input/testTracks.ts 'set-128': groove, breakdown, build, drop): a calm look in the breakdown,
// a big one on the drop's first kick, the drop taken as bar one; the DJ's own show from These are
// my lights (Looks for a DJ); the fog machine's share of the time set under Find anything and held
// to on the wire; the strobe blink on a bar with no strobe channel even on the wire.
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserType, Page } from '@playwright/test';
import { TRACKS, SET_128, wavBytes, type TrackName } from '../src/input/testTracks';
import { fresh, openConnected, resetFake, test, expect, channels, history, patch, startWhereTestsDo, selectFixtures, intensity, record, cues } from './helpers';

const DIR = path.resolve('test-results/round26-audio');
function wav(name: TrackName) {
  const f = path.join(DIR, `${name}.wav`), bytes = wavBytes(TRACKS[name]().x);
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(f) || fs.statSync(f).size !== bytes.length) fs.writeFileSync(f, bytes);
  return f;
}
// (as in round26.spec: a browser of its own with the track as its microphone)
async function withMic(browserType: BrowserType, name: TrackName, run: (page: Page) => Promise<void>) {
  const browser = await browserType.launch({
    executablePath: process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`,
    args: ['--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav(name)}`, '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const use = test.info().project.use;
    const context = await browser.newContext({ baseURL: use.baseURL, viewport: use.viewport ?? { width: 1400, height: 900 } });
    await context.grantPermissions(['microphone']);
    await startWhereTestsDo(context);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
    page.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
    page.on('console', (m) => { if (m.type() === 'warning' && m.text().includes('[svelte]')) errors.push(m.text()); });
    await run(page);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  } finally { await browser.close(); }
}
const tile = (page: Page, id: string) => page.locator(`.live [data-widget="${id}"]`);
const one = (page: Page, where = '.go-strip, .strip') => page.locator(where).getByRole('button', { name: 'This is the 1' }).first();
// a DJ's show as These are my lights makes it (4 PARs, 2 heads, 2 bars, a fog machine), on Live
async function djShow(page: Page) {
  await page.evaluate(async () => {
    const { startMyRig } = await import('/src/ui/myRigStart.ts' as string), { GENERIC } = await import('/src/model/library.ts' as string);
    const g = (id: string) => GENERIC.find((x: any) => x.id === id);
    await startMyRig([{ type: g('gen-drgbws'), count: 4, name: 'PAR', spot: 'front' }, { type: g('gen-mover8'), count: 2, name: 'Head', spot: 'back' },
      { type: g('gen-bar8'), count: 2, name: 'Bar', spot: 'floor' }, { type: g('gen-fog'), count: 1, name: 'Fog', spot: 'floor' }], { w: 6, d: 4, riser: true, trussY: 3.5, trusses: 2 }, 'Saturday', 'dj');
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live')).toBeVisible();
}

test.beforeEach(async () => { await resetFake(); });

test('These are my lights asks band, DJ or a play; a DJ\'s show: calm, medium and big looks that move, the strobe at half, the 1 on Live', async ({ page }) => {
  await fresh(page);
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  const what = d.getByRole('radiogroup', { name: 'What is it for' });
  await expect(what.getByRole('radio')).toHaveText([/Looks for a band/, /Looks for a DJ/, /A play/]);
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await what.getByRole('radio', { name: /Looks for a DJ/ }).click();
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toContainText('calm, medium and big ones', { timeout: 20000 });
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.name === 'Looks');
    return { act: a.show.settings.stage3d?.act, strobe: a.show.settings.strobeMax, energy: l.cues.map((c: any) => c.energy), beats: l.cues.map((c: any) => c.fadeBeats), fx: l.cues.map((c: any) => c.effects?.length ?? 0) }; });
  expect(s.act).toBe('dj');
  expect(s.strobe).toBe(0.5);
  expect(s.energy).toEqual(['calm', 'calm', 'calm', 'medium', 'medium', 'medium', 'medium', 'big', 'big', 'big']);
  expect(s.beats.every((b: number) => b >= 0)).toBe(true);
  expect(s.fx.every((n: number) => n > 0), 'every look moves something').toBe(true);
  // next time it remembers the DJ
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  await expect(page.getByRole('dialog', { name: 'These are my lights' }).getByRole('radio', { name: /Looks for a DJ/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(tile(page, 'one')).toContainText('The 1');
  await expect(one(page)).toHaveAttribute('data-one', 'none');
});

test('the 1 pressed on a beat: Auto GO changes every bar from it, on the wire', async ({ page }) => {
  test.setTimeout(60_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.evaluate(() => { const a = (window as any).__luxdmx, [x, y] = a.show.fixtures.map((f: any) => f.id);
    a.show.settings.bpm = 120;
    a.show.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'a', name: 'A', values: { [x]: { intensity: 1 }, [y]: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } }, { id: 'b', name: 'B', values: { [x]: { intensity: 0 }, [y]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] });
    a.goList = 'L'; a.markDirty(0); });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.strip').getByLabel('Auto GO').selectOption('1');
  await page.waitForTimeout(700);                     // (anywhere in a bar)
  const pressed = Date.now();
  await one(page, '.strip').dispatchEvent('pointerdown');
  await expect(one(page, '.strip')).toHaveAttribute('data-one', 'hand');
  await expect(page.locator('.toast', { hasText: 'That\'s the 1' })).toBeVisible();
  await resetFake();
  // every change of D 1 on the wire: a whole number of bars (2 s at 120) after the press (taken once
  // there are four, not after a fixed 9 s: a busy machine gets there a little later, not never)
  const changesNow = async () => { const h = await history(0, 1), c: number[] = []; for (let i = 1; i < h.length; i++) if ((h[i][1] > 127) !== (h[i - 1][1] > 127)) c.push(h[i][0] - pressed); return c; };
  await expect.poll(async () => (await changesNow()).length, { timeout: 20000 }).toBeGreaterThanOrEqual(4);
  const changes = await changesNow();
  const off = changes.map((t) => t - 2000 * Math.round(t / 2000));
  console.log(`R26b the 1: changes ${changes.map((t) => (t / 1000).toFixed(3)).join(', ')} s after the press`);
  expect(changes.length).toBeGreaterThanOrEqual(3);
  for (const o of off) expect(Math.abs(o)).toBeLessThan(90);
});

test.describe('a MIDI clock', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const input: any = { name: 'Fake DAW', onmidimessage: null };
      (window as any).__midiIn = input;
      (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', input]]), onstatechange: null });
    });
  });
  test('Start is bar one; Stop, Song Position, Continue: on from the DAW\'s place, its 1 still the 1', async ({ page }) => {
    test.setTimeout(60_000);
    await openConnected(page);
    await djShow(page);
    await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
    await page.getByRole('menuitem', { name: /Follow the MIDI clock/ }).click();
    // 120 BPM with exact times, Start first
    const run = (spp?: number) => page.evaluate((spp) => {
      const inp = (window as any).__midiIn, g = 60000 / 120 / 24, t0 = performance.now(); let i = 0;
      if (spp === undefined) inp.onmidimessage({ data: new Uint8Array([0xfa]), timeStamp: t0 });
      else { inp.onmidimessage({ data: new Uint8Array([0xf2, spp & 0x7f, spp >> 7]), timeStamp: t0 }); inp.onmidimessage({ data: new Uint8Array([0xfb]), timeStamp: t0 }); }
      (window as any).__t0 = t0;
      (window as any).__ticker = setInterval(() => { while (t0 + i * g <= performance.now()) inp.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t0 + i++ * g }); }, 5);
    }, spp);
    // the beat in the bar the page shows against the one the clock says (beats since t0, plus where it started)
    const check = (from: number) => page.evaluate((from) => new Promise<number>((res) => {
      const a = (window as any).__luxdmx; let bad = 0, n = 0;
      const id = setInterval(() => { const b = (performance.now() - (window as any).__t0) / 500 + from, frac = b - Math.floor(b);
        if (frac > 0.15 && frac < 0.85) { n++; if (a.barBeat !== ((Math.floor(b) % 4) + 4) % 4) bad++; }
        if (n >= 30) { clearInterval(id); res(bad); } }, 97);
    }), from);
    await run();
    await expect(one(page)).toHaveAttribute('data-one', 'clock', { timeout: 5000 });
    expect(await check(0), 'beats where the 1-2-3-4 was off the clock\'s').toBe(0);
    await page.evaluate(() => { clearInterval((window as any).__ticker); (window as any).__midiIn.onmidimessage({ data: new Uint8Array([0xfc]), timeStamp: performance.now() }); });
    // the DAW at bar 5, beat 2: 17 beats in = 68 sixteenths
    await run(68);
    await page.waitForTimeout(1500);
    expect(await check(17)).toBe(0);
    await expect(one(page)).toHaveAttribute('title', /MIDI clock/);
    await page.evaluate(() => clearInterval((window as any).__ticker));
  });
});

test.describe('the music\'s energy (set-128 as the microphone)', () => {
  test('Auto GO by the energy: a calm look in the breakdown, a big one on the drop\'s first kick, the drop is the 1', async ({ playwright }) => withMic(playwright.chromium, 'set-128', async (page) => {
    test.setTimeout(150_000);
    await openConnected(page);
    await djShow(page);
    await page.locator('.strip').getByLabel('Auto GO').selectOption('2');
    const energy = page.locator('.strip').getByLabel('Energy', { exact: true });
    await energy.selectOption('music');
    await expect(energy).toHaveValue('music');
    await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.autoEnergy)).toBe(true);
    // the log, in the page: what the music does and which look is on, every 10 ms, for one loop of the track and a half
    const log = page.evaluate((secs) => new Promise<{ t: number; sec: string; e: string; one: string }[]>((res) => {
      const a = (window as any).__luxdmx, out: { t: number; sec: string; e: string; one: string }[] = [], t0 = performance.now();
      let last = '';
      const id = setInterval(() => {
        const l = a.liveList, st = a.engine.status(l.id), e = st.running ? l.cues[st.index]?.energy ?? '' : '', k = `${a.music.section}|${e}|${st.index}|${a.oneBy}`;
        if (k !== last) { last = k; out.push({ t: performance.now() - t0, sec: a.music.section, e, one: `${a.oneBy}:${a.oneWhy}` }); }
        if (performance.now() - t0 > secs * 1000) { clearInterval(id); res(out); }
      }, 10);
    }), SET_128.end * 1.6);
    await page.locator('.top').getByRole('button', { name: 'Follow the music' }).click();
    const rows = await log;
    console.log(`R26b energy: ${rows.map((r) => `${(r.t / 1000).toFixed(2)} ${r.sec}/${r.e}`).join(' | ')}`);
    const firstAt = (sec: string) => rows.find((r) => r.sec === sec);
    const bd = firstAt('breakdown'), dr = firstAt('drop');
    expect(bd, 'a breakdown heard').toBeTruthy();
    expect(firstAt('build'), 'a build heard').toBeTruthy();
    expect(dr, 'the drop heard').toBeTruthy();
    // a calm look within two bars of the breakdown being heard (the next bar from the 1)
    const calm = rows.find((r) => r.t > bd!.t && r.e === 'calm');
    expect(calm && calm.t - bd!.t).toBeLessThan(2 * 4 * 60000 / 128);
    // the drop: a big look within 150 ms of it being heard, and the 1 is the drop's
    const big = rows.find((r) => r.t >= dr!.t - 20 && r.e === 'big');
    console.log(`R26b energy: calm ${((calm!.t - bd!.t) / 1000).toFixed(2)} s after the breakdown was heard, big ${big ? (big.t - dr!.t).toFixed(0) : '-'} ms after the drop`);
    expect(big && big.t - dr!.t).toBeLessThan(150);
    expect(rows.some((r) => r.t >= dr!.t && r.one === 'music:drop')).toBe(true);
    await expect(one(page)).toHaveAttribute('title', /guessed from/);
  }));
});

test('the fog machine\'s share of the time (Find anything): over it a press is cut short, then held back, on the wire', async ({ page }) => {
  test.setTimeout(60_000);
  await openConnected(page);
  await patch(page, 'gen-fog', 1, 0, 'Fog');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Fog limit');
  await page.getByRole('option', { name: /Fog limit: 30 s in 5 min/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Fog at most' });
  await dlg.getByLabel('Seconds / in minutes').fill('3 / 1');
  await dlg.getByRole('button', { name: 'Set the limit' }).click();
  await expect(page.locator('.toast', { hasText: 'Fog: at most 3 s in 1 min' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.fogDuty)).toEqual({ on: 3, per: 60 });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const fog = tile(page, 'fog');
  const box = (await fog.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await resetFake();
  const t0 = Date.now();
  await page.mouse.down();
  await expect(page.locator('.toast', { hasText: 'Fog for 3.0 s only: 3 s in 1 min is its limit' })).toBeVisible();
  await page.waitForTimeout(5000); await page.mouse.up();
  await page.mouse.down(); await page.waitForTimeout(1500);
  await expect(page.locator('.toast', { hasText: 'Fog holds back: 3 s in 1 min is its limit' })).toBeVisible();
  await expect(fog).toContainText(/rests \d+ s/i);
  await page.mouse.up();
  const h = await history(0, 1), on = h.filter(([, v]) => v > 0);
  const secs = on.length ? (on[on.length - 1][0] - on[0][0]) / 1000 : 0;
  console.log(`R26b fog: on the wire for ${secs.toFixed(2)} s of the 6.5 s pressed`);
  expect(on[0][0] - t0).toBeLessThan(400);
  expect(secs).toBeGreaterThan(2.7); expect(secs).toBeLessThan(3.3);
});

test('a bar with no strobe channel on a Drop: as many frames on as off, every flash alike, on the wire', async ({ page }) => {
  test.setTimeout(60_000);
  await openConnected(page);
  await patch(page, 'gen-bar8', 2, 0, 'Bar');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const drop = tile(page, 'drop');
  const box = (await drop.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await resetFake();
  await page.mouse.down(); await page.waitForTimeout(3000); await page.mouse.up();
  const all = await history(0, 1), lit = all.find(([, v]) => v > 0), runs: number[] = [];
  expect(lit, 'the bar came on').toBeTruthy();
  const h = all.filter(([t]) => t > lit![0] + 300);
  for (let i = 1, start = h[0]?.[0] ?? 0; i < h.length; i++) if ((h[i][1] > 0) !== (h[i - 1][1] > 0)) { runs.push(h[i][0] - start); start = h[i][0]; }
  const flashes = runs.slice(1, -1), mean = flashes.reduce((a, b) => a + b, 0) / Math.max(1, flashes.length);
  console.log(`R26b strobe: ${flashes.length} runs on the wire, ${mean.toFixed(1)} ms each, ${Math.min(...flashes)} to ${Math.max(...flashes)} ms`);
  expect(flashes.length).toBeGreaterThan(30);
  expect(Math.abs(mean - 50)).toBeLessThan(6);                       // 2 frames on, 2 off at 40 a second
  expect(flashes.filter((r) => Math.abs(r - 50) > 20).length, 'a run of 1 or 3 frames').toBeLessThanOrEqual(1);
});

test('a fade in beats: 4 beats is a bar at the tempo, on the wire, and the card says 4 b', async ({ page }) => {
  test.setTimeout(60_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await selectFixtures(page, ['D 1']); await intensity(page, 0); await record(page);
  await selectFixtures(page, ['D 1']); await intensity(page, 1); await record(page);
  await page.evaluate(() => { (window as any).__luxdmx.show.settings.bpm = 96; });
  await cues(page).nth(1).click();
  const insp = page.locator('.insp');
  await insp.getByLabel('Fade unit').selectOption('beats');
  await insp.getByLabel('Fade', { exact: true }).fill('4');
  await insp.getByLabel('Fade', { exact: true }).blur();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[1].fadeBeats)).toBe(4);
  await expect(cues(page).nth(1)).toContainText('4 b');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.show.cueLists[0].id, 0); });
  await expect.poll(() => channels(0, 1)).toEqual([0]);
  await resetFake();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.go(a.show.cueLists[0].id); });
  // (the fade's own 2.5 s on the wire, from its first step to full: read once it's at full)
  await expect.poll(async () => (await history(0, 1)).some(([, v]) => v === 255), { timeout: 10000 }).toBe(true);
  const h = await history(0, 1), first = h.find(([, v]) => v > 0)!, full = h.find(([, v]) => v === 255)!;
  const secs = (full[0] - first[0]) / 1000;
  console.log(`R26b fade in beats: 4 beats at 96 took ${secs.toFixed(2)} s on the wire (2.50 s)`);
  expect(Math.abs(secs - 2.5)).toBeLessThan(0.15);
});
