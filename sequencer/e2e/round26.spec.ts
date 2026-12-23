// Round 26, batch A (review 26: a club DJ who runs the lights alone). The beat follower in real
// Chromium, with tracks made at test time (src/input/testTracks.ts) as the fake microphone: the
// tempo it reads at 98, 124, 128 and 174 (124 read 125, 174 read 170), a mix from 124 into 128, a
// breakdown with only an off-beat bass (the chases went onto the off-beat), the beat as it reaches
// the box through that breakdown, silence (♪ says so, the tempo held, sound looks at full), a busy
// page (it wandered 115-127 on a steady 128 and fell back to the show's 120), and Tap while it
// listens (it rewrote the saved tempo behind the DJ's back).
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserType, Page } from '@playwright/test';
import { TRACKS, wavBytes, type TrackName } from '../src/input/testTracks';
import { openConnected, resetFake, test, expect, history, patch, startWhereTestsDo } from './helpers';

const DIR = path.resolve('test-results/round26-audio');
function wav(name: TrackName) {
  const f = path.join(DIR, `${name}.wav`), bytes = wavBytes(TRACKS[name]().x);
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(f) || fs.statSync(f).size !== bytes.length) fs.writeFileSync(f, bytes);
  return f;
}
// A browser of its own for each track (Chromium takes the fake microphone's file at launch, and a
// launch option can't change within one spec's worker), with the checks every test has (helpers.ts):
// no uncaught error and no Svelte warning in the page.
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
const app = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return { bpm: a.bpm as number, music: a.music.bpm as number, src: a.tempoSource as string, saved: a.show.settings.bpm as number, where: a.listener.where as string, silent: a.music.silent as boolean, holding: a.music.holding as boolean, sound: a.engine.sound as number }; });
const chip = (page: Page) => page.locator('.top').getByRole('button', { name: 'Follow the music' });

async function listen(page: Page) {
  await openConnected(page);
  await page.locator('.top input[aria-label="BPM"]').fill('120');
  await chip(page).click();
  await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await app(page)).music, { timeout: 15000 }).toBeGreaterThan(0);
}
// app.bpm every `ms` for `s` seconds, in the page (one evaluate: no round trips in between)
const sampleBpm = (page: Page, s: number, ms = 250) => page.evaluate(([s, ms]) => new Promise<number[]>((res) => {
  const a = (window as any).__luxdmx, out: number[] = [], t0 = performance.now();
  const id = setInterval(() => { out.push(a.bpm); if (performance.now() - t0 > s * 1000) { clearInterval(id); res(out); } }, ms);
}), [s, ms] as const);

test.beforeEach(async () => { await resetFake(); });

for (const bpm of [98, 124, 128, 174]) {
  test.describe(`kick at ${bpm}`, () => {
    test(`the music reads ${bpm}.0, on the audio thread, and the show's own tempo stays`, async ({ playwright }) => withMic(playwright.chromium, `kick-${bpm}` as TrackName, async (page) => {
      test.setTimeout(60_000);
      await listen(page);
      await page.waitForTimeout(3000);
      const seen = await sampleBpm(page, 8);
      const worst = Math.max(...seen.map((b) => Math.abs(b - bpm)));
      console.log(`R26 tempo ${bpm}: worst ${worst.toFixed(2)} BPM over 8 s (${[...new Set(seen)].join(', ')})`);
      expect(worst).toBeLessThanOrEqual(0.15);
      const s = await app(page);
      expect(s).toMatchObject({ src: 'music', saved: 120, where: 'worklet' });
      await expect(chip(page).locator('b')).toHaveText(String(bpm));
      await expect(chip(page)).toHaveAttribute('data-state', 'following');
      await expect(page.locator('.top input[aria-label="BPM"]')).toHaveValue(String(bpm));
      await chip(page).click();
      expect((await app(page)).bpm).toBe(120);
    }));
  });
}

test.describe('Tap and half while it listens (174)', () => {
  // (every Tap, the GO bar's, a Live tile, N, a MIDI pad, goes through the same app.tap(): round26.app.test.ts)
  test('half from the ♪ menu sticks; four taps correct the music, said on the ♪, and never touch the saved tempo', async ({ playwright }) => withMic(playwright.chromium, 'kick-174', async (page) => {
    test.setTimeout(60_000);
    await listen(page);
    await expect.poll(async () => (await app(page)).bpm, { timeout: 10000 }).toBe(174);
    await chip(page).click({ button: 'right' });
    await page.locator('.ctx').getByRole('menuitem', { name: /Half of it \(87\)/ }).click();
    await expect.poll(async () => (await app(page)).bpm).toBe(87);
    await expect(chip(page).locator('.mstate')).toHaveText('tap');
    await page.waitForTimeout(5000);
    expect((await app(page)).bpm, 'the music did not put it back to 174').toBe(87);
    // the top bar's Tap is on while ♪ listens; four taps at about 100
    const tapBtn = page.locator('.top .bpm').getByRole('button', { name: 'Tap' });
    await expect(tapBtn).toBeEnabled();
    for (let i = 0; i < 4; i++) { await tapBtn.dispatchEvent('pointerdown'); await page.waitForTimeout(600); }
    const s = await app(page);
    expect(s.saved).toBe(120);
    expect(s.bpm).toBeGreaterThan(90); expect(s.bpm).toBeLessThan(105);
    await expect(page.getByText(/Tapped \d+ BPM: the music goes on from there/)).toBeVisible();
  }));
});

test.describe('a mix from 124 into 128', () => {
  test('followed within a few seconds, then steady at 128.0', async ({ playwright }) => withMic(playwright.chromium, 'mix-124-128', async (page) => {
    test.setTimeout(90_000);
    await listen(page);
    const seen = await sampleBpm(page, 44);
    const t124 = seen.findIndex((b) => b === 124);
    const t128 = seen.findIndex((b, i) => i > t124 && b === 128);
    const last124 = seen.slice(0, t128).lastIndexOf(124);
    console.log(`R26 mix: 124 from ${t124 / 4} s, 128 after ${(t128 - last124) / 4} s of change`);
    expect(t124).toBeGreaterThanOrEqual(0);
    expect(t128).toBeGreaterThan(t124);
    expect((t128 - last124) / 4).toBeLessThan(6);
    const after = seen.slice(t128 + 8, t128 + 48);
    expect(Math.max(...after.map((b) => Math.abs(b - 128)))).toBeLessThanOrEqual(0.15);
  }));
});

test.describe('a breakdown at 124: only an off-beat bass for 16 beats', () => {
  test('the beat stays where the kicks were, on the page and on the wire', async ({ playwright }) => withMic(playwright.chromium, 'breakdown-124', async (page) => {
    test.setTimeout(120_000);
    await openConnected(page);
    await patch(page, 'gen-dimmer', 2, 0, 'D');
    // a chase over the two: each light one beat, so every beat is a step on the wire
    await page.evaluate(() => { const a = (window as any).__luxdmx; a.addEffect('chase', { fixtures: a.show.fixtures.map((f: any) => f.id) }, { params: { speed: 2, tempo: true } }); });
    await page.locator('.top input[aria-label="BPM"]').fill('120');
    await chip(page).click();
    await expect.poll(async () => (await app(page)).bpm, { timeout: 15000 }).toBe(124);
    await resetFake();
    const rows = await page.evaluate(() => new Promise<[number, number, number][]>((res) => {
      const a = (window as any).__luxdmx, out: [number, number, number][] = [], t0 = Date.now();
      const id = setInterval(() => { out.push([Date.now(), a.engine.beatCount, a.music.holding ? 1 : 0]); if (Date.now() - t0 > 40000) { clearInterval(id); res(out); } }, 50);
    }));
    // The breakdown: the first stretch it said holding (no beat heard), from 2 s before it to 3 s
    // after the kick is back. Measured against a fixed 124 grid, relative to where the beat sat in the
    // 2 s before it (not to the start: the fake microphone's file loop, and a starved audio thread,
    // put the kicks themselves a few ms later now and then, and the beat rightly goes along).
    const circ = (d: number) => ((d % 1) + 1.5) % 1 - 0.5;
    const cmean = (ps: number[]) => Math.atan2(ps.reduce((x, p) => x + Math.sin(2 * Math.PI * p), 0), ps.reduce((x, p) => x + Math.cos(2 * Math.PI * p), 0)) / (2 * Math.PI);
    const i0 = rows.findIndex((r) => r[2]), i1 = rows.findIndex((r, i) => i > i0 && !r[2]);
    expect(i0, 'the breakdown was heard as one (holding)').toBeGreaterThan(0);
    expect(i1).toBeGreaterThan(i0 + 40);
    const from = rows[i0][0] - 2000, to = rows[i1][0] + 3000, start = rows[i0][0];
    const ref = rows[0], phase = (r: [number, number, number]) => circ(r[1] - ref[1] - (r[0] - ref[0]) * 124 / 60000);
    const before = cmean(rows.filter((r) => r[0] >= from && r[0] < start).map(phase));
    const pageWorst = Math.max(...rows.filter((r) => r[0] >= start && r[0] <= to).map((r) => Math.abs(circ(phase(r) - before))));
    // the wire: every step of the chase (either light coming on), the same way
    const steps: number[] = [];
    for (const ch of [1, 2]) { const h = await history(0, ch); for (let i = 1; i < h.length; i++) if (h[i][1] > 127 && h[i - 1][1] <= 127) steps.push(h[i][0]); }
    steps.sort((x, y) => x - y);
    const wphase = (t: number) => circ((t - steps[0]) * 124 / 60000);
    const wBefore = cmean(steps.filter((t) => t >= from && t < start).map(wphase));
    const inBreakdown = steps.filter((t) => t >= start && t <= to);
    const wireWorst = Math.max(...inBreakdown.map((t) => Math.abs(circ(wphase(t) - wBefore))));
    console.log(`R26 breakdown: page beat off the beat before it by ${pageWorst.toFixed(3)} beat at worst (${i1 - i0} samples holding), wire ${wireWorst.toFixed(3)} beat over ${inBreakdown.length} steps in it`);
    expect(pageWorst).toBeLessThan(0.05);                  // it went half a beat off
    expect(inBreakdown.length).toBeGreaterThan(15);
    expect(wireWorst).toBeLessThan(0.1);
    await expect(chip(page)).toHaveAttribute('data-state', /following|holding/);
  }));
});

test.describe('the input goes silent', () => {
  test('♪ says silent, the tempo is held, the sound effects go back to full; sound again: following', async ({ playwright }) => withMic(playwright.chromium, 'kick-then-silence', async (page) => {
    test.setTimeout(90_000);
    await listen(page);
    await expect(chip(page)).toHaveAttribute('data-state', 'silent', { timeout: 25000 });
    await expect(chip(page).locator('.mstate')).toHaveText('silent');
    await expect(chip(page)).toHaveAttribute('title', /Hearing nothing on the input/);
    const s = await app(page);
    expect(s).toMatchObject({ bpm: 128, src: 'music', silent: true });
    await expect.poll(async () => (await app(page)).sound, { timeout: 4000 }).toBeGreaterThan(0.9);
    // the file loops: the kicks are back
    await expect(chip(page)).toHaveAttribute('data-state', 'following', { timeout: 12000 });
    expect((await app(page)).bpm).toBe(128);
  }));
});

test.describe('a busy page', () => {
  test('the main thread three quarters busy for 20 s: the tempo stays 128.0, never the show\'s 120', async ({ playwright }) => withMic(playwright.chromium, 'kick-128', async (page) => {
    test.setTimeout(90_000);
    await listen(page);
    await expect.poll(async () => (await app(page)).bpm, { timeout: 10000 }).toBe(128);
    // 60 ms of busy work every 80 ms, and the beat clock sampled meanwhile (on the same busy thread)
    const r = await page.evaluate(() => new Promise<{ bpm: number[]; beats: [number, number][] }>((res) => {
      const a = (window as any).__luxdmx, bpm: number[] = [], beats: [number, number][] = [], t0 = performance.now();
      const id = setInterval(() => {
        const t = performance.now(); while (performance.now() - t < 60) { /* busy */ }
        bpm.push(a.bpm); beats.push([performance.now(), a.engine.beatTarget]);     // (where the clock is now, not as of the last, late, frame)
        if (performance.now() - t0 > 20000) { clearInterval(id); res({ bpm, beats }); }
      }, 80);
    }));
    const worst = Math.max(...r.bpm.map((b) => Math.abs(b - 128)));
    // (around its own middle: the file's loop moves the kicks a few ms once in 22 s, and the beat goes along)
    const circ = (d: number) => ((d % 1) + 1.5) % 1 - 0.5, ref = r.beats[0];
    const ph = r.beats.map(([t, b]) => circ(b - ref[1] - (t - ref[0]) * 128 / 60000));
    const mid = Math.atan2(ph.reduce((x, p) => x + Math.sin(2 * Math.PI * p), 0), ph.reduce((x, p) => x + Math.cos(2 * Math.PI * p), 0)) / (2 * Math.PI);
    const wobble = Math.max(...ph.map((p) => Math.abs(circ(p - mid))));
    console.log(`R26 busy page: tempo worst ${worst.toFixed(2)} BPM (${[...new Set(r.bpm)].join(', ')}), beat phase worst ${wobble.toFixed(3)} beat`);
    expect(worst).toBeLessThanOrEqual(0.15);
    expect(r.bpm).not.toContain(120);
    expect(wobble).toBeLessThan(0.08);
  }));
});
