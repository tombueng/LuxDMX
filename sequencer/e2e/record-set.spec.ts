// Recording a set (round 49). A busk recorded with no song of the show's own (Live's Record) runs on
// the app's clock and is a timeline like any other: played back twice from the top, the box gets the
// same frames at the same song times (the owner's rule: a replay of a take gives the same DMX). Rec
// presses changes nothing that goes out (R49-5); the chip says how long it has been recording and
// what Ctrl+Z and Del do (R49-10); Blinder and the grand master are in reach on a laptop page of 32
// looks, and ` with the number keys plays the 21st to the 40th (R49-8); another show switches Rec
// presses off and a reload keeps the take (R49-7).
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import { openConnected, resetFake, skipClock, wireLikePage, channels, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// 8 PARs (4 channels from 1), a group of them, a chase on them (by time, 6 s a round), a list of
// `looks` looks with `fade` s fades; no song on the timeline
async function buskShow(page: Page, looks = 4, fade = 1) {
  await page.evaluate(async ({ n, fade }) => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Busk');
    const ids = b.add('gen-drgb', 8, 'PAR', 0.5);
    const g = b.group('PARs', ids);
    b.effect('Chase', 'chase', g, { speed: 6 });
    const l = b.list('Looks');
    const colours = [{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }, { r: 0, g: 1, b: 0 }, { r: 1, g: 1, b: 1 }];
    for (let k = 0; k < n; k++) b.cue(l, `Look ${k + 1}`, [[ids, { intensity: 0.4 + (k % 4) * 0.2, color: colours[k % 4] }]], { fade });
    const s = b.done();
    s.timeline = { duration: 0, items: [] };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  }, { n: looks, fade });
}
const songAt = (page: Page) => page.evaluate(() => (window as any).__luxdmx.timeline.position as number);

// The busk: what's done and when (song seconds), as a busker would over two minutes
const BUSK: [number, string][] = [
  [0.5, 'go'], [8, 'flash-down'], [9.2, 'flash-up'], [12, 'gm-half'], [14.5, 'gm-full'], [20, 'look3'],
  [30, 'fx'], [38, 'fxspeed'], [45, 'fx'], [50, 'bo'], [52, 'bo'], [58, 'fx'], [66, 'stopfx'],
  [72, 'strobe-down'], [73, 'strobe-up'], [80, 'go'], [90, 'release'], [95, 'go'], [104, 'group-half'], [112, 'look1'],
];
async function doStep(page: Page, what: string) {
  await page.evaluate((what) => {
    const a = (window as any).__luxdmx, l = a.show.cueLists[0], g = a.show.groups[0], e = a.show.effects[0];
    const now = performance.now();
    const fl = { id: 'wg', type: 'group', group: g.id, level: 1 }, st = { id: 'ws', type: 'special', do: 'strobe' };
    switch (what) {
      case 'go': a.go(l.id); break;
      case 'look1': a.jump(l.id, 0); break;
      case 'look3': a.jump(l.id, 2); break;
      case 'flash-down': a.fireWidget(fl, true, false, now); break;
      case 'flash-up': a.fireWidget(fl, false, false, now); break;
      case 'strobe-down': a.fireWidget(st, true, false, now); break;
      case 'strobe-up': a.fireWidget(st, false, false, now); break;
      case 'gm-half': a.grandMaster = 0.5; break;
      case 'gm-full': a.grandMaster = 1; break;
      case 'group-half': a.groupMasters = { [g.id]: 0.5 }; break;
      case 'fx': a.toggleEffect(e.id); break;
      case 'fxspeed': a.fxSpeed = 2; break;
      case 'stopfx': a.stopAllEffects(); break;
      case 'bo': a.setBlackout(!a.blackout); break;
      case 'release': a.releaseAll(); break;
    }
  }, what);
}
// the stage from dark, the clock on so every fade is over
async function dark(page: Page) {
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.releaseAll(); a.setBlackout(false); a.grandMaster = 1; a.groupMasters = {}; a.fxSpeed = 1; });
  await skipClock(page, 5);
}
const STEP = 0.2;
// One step of the clock hook, then the box's first 32 channels and the song time they're for. The
// page plays what's due at its next frame (a moment it plays late is put where it would be by now,
// its fade that far on), so it's waited for: the song's place moved on by the step. Then the box's
// frame, once two reads of it agree (the output thread a frame behind the page), and read once more
// in a short span of song time. (In a fade they agree only now and then: a replay can go 2 s without
// a sample there, see offSamples. Not waiting for it at all was worse: reads before the thread had
// caught up, 2 runs in 4 red.)
// (the real clock goes on while the wire settles: the song time before and after the read, the frame
// is from somewhere in between)
type Sample = [number, number[], number];
// `blinking`: in the strobe's while, where the wire changes ten times a second and never settles:
// no clock step and no wait for two reads to agree, only the read with the song time round it, so a
// loaded machine still gets several samples in it (R55-F2b: one replay had a single sample there)
async function step(page: Page, blinking = false): Promise<Sample> {
  const was = await songAt(page);
  if (!blinking) {
    await skipClock(page, STEP);
    await expect.poll(() => songAt(page), { timeout: 10_000 }).toBeGreaterThan(was + STEP - 0.02);
  }
  // (the song's place is worked out from the clock when asked: two of the page's frames, so what's
  // due by now has been played)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  let last = '';
  if (!blinking) await expect.poll(async () => { const k = (await channels(0, 32)).join(','); const same = k === last; last = k; return same; }, { timeout: 10_000, intervals: [30] }).toBe(true);
  // (then one read of the wire with the song time round it, again when the machine stalled during
  // it: under load a span was 1.8 s once, a frame from anywhere in it, and a fade halfway in one
  // replay was the end of it in the other, R53-F2. The box's frame is up to a frame of the output
  // thread behind the song: LAG before the read counts too)
  let best: Sample | null = null;
  for (let k = 0; k < 10; k++) {
    const t0 = await songAt(page), ch = await channels(0, 32), t1 = await songAt(page);
    if (!best || t1 - t0 + LAG < best[2] - best[0]) best = [t0 - LAG, ch, t1];
    if (t1 - t0 <= 0.1) break;
  }
  return best!;
}
const LAG = 0.03;
// Played from the top: the box's first 32 channels at each step, with the song time they were at
// (in `blink`, the strobe's while, as often as the reads go: see step)
async function replay(page: Page, to: number, blink: [number, number] = [0, 0]): Promise<Sample[]> {
  await dark(page);
  await page.evaluate(async () => { const T = (window as any).__luxdmx.timeline; T.reset(); await T.play(true); });
  const out: Sample[] = [];
  for (;;) {
    const at = await songAt(page);
    const x = await step(page, at >= blink[0] - STEP && at <= blink[1]);
    if (x[0] > to) break;
    out.push(x);
  }
  await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
  return out;
}
// The review's measure: for each sample of B, the best sample of A within 0.05 s of song time; off
// when 5 or more channels differ by more than 40. Here a sample is a span of song time (the wire read
// takes a moment of real time), so "within 0.05 s" is spans that come within 0.05 s of each other,
// and the samples of A just before and just after a span of B count too (the steps are 0.2 s apart:
// a B span between two of A's, on a change, is the frame before it or the one after)
// While the strobe is held (`blink`, song seconds) the lights blink 10 times a second from the song's
// start; a span of real time in a sample is longer than a blink, so there only the frames with the
// lights on are compared, with those of A in that while (the same look, the same level)
const dim = (f: number[]) => f.every((v, c) => c % 4 !== 0 || v === 0);
function offSamples(a: Sample[], b: Sample[], W = 0.05, TH = 40, N = 5, blink: [number, number] = [0, 0]) {
  const bad: number[] = [];
  const inBlink = ([u0, , u1]: Sample) => u1 >= blink[0] && u0 <= blink[1];
  const lit = a.filter((x) => inBlink(x) && !dim(x[1]));
  for (const x of b) {
    const [t0, f, t1] = x;
    if (inBlink(x)) {
      if (!dim(f) && lit.length && Math.min(...lit.map(([, g]) => f.filter((v, c) => Math.abs(v - g[c]) > TH).length)) >= N) bad.push(t0);
      continue;
    }
    const before = a.filter(([u0]) => u0 <= t0).at(-1), after = a.find(([, , u1]) => u1 >= t1);
    const near = [...a.filter(([u0, , u1]) => u0 <= t1 + W && u1 >= t0 - W), ...(before ? [before] : []), ...(after ? [after] : [])];
    let best = Infinity;
    for (const [, g] of near) best = Math.min(best, f.filter((v, c) => Math.abs(v - g[c]) > TH).length);
    // none of A's within W, in a fade: A's frame for that moment, on the line between the one before
    // and the one after (in a fade A's settle wait can go 2 s without a sample; B's one in the middle
    // was off from both ends, R55-F2b: 180 between 255 and 0)
    if (best >= N && before && after && !a.some(([u0, , u1]) => u0 <= t1 + W && u1 >= t0 - W)) {
      const mb = (before[0] + before[2]) / 2, ma = (after[0] + after[2]) / 2, k = ma > mb ? Math.min(1, Math.max(0, ((t0 + t1) / 2 - mb) / (ma - mb))) : 0;
      best = Math.min(best, f.filter((v, c) => Math.abs(v - (before[1][c] + (after[1][c] - before[1][c]) * k)) > TH).length);
    }
    if (best !== Infinity && best >= N) bad.push(t0);
  }
  return bad;
}

test('a 2-minute busk recorded with no song, replayed twice: the same frames at the same times (R49-1, determinism)', async ({ page }) => {
  test.setTimeout(420_000);
  await openConnected(page);
  await buskShow(page);
  await dark(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.getByRole('button', { name: 'Record the set' }).click();   // (the small chip in Live's bar; a phone has it in the page's ⋯)
  const chip = page.getByRole('button', { name: 'Stop recording presses' });
  await expect(chip).toContainText('Recording presses');
  expect(await page.evaluate(() => (window as any).__luxdmx.timeline.appClock)).toBe(true);
  let k = 0;
  for (;;) {
    await skipClock(page, STEP);
    const t = await songAt(page);
    while (k < BUSK.length && BUSK[k][0] <= t) await doStep(page, BUSK[k++][1]);
    if (t > 121) break;
  }
  // past 4:00 the old song-less timeline stopped; this one is still growing (two minutes on)
  expect(await page.evaluate(() => (window as any).__luxdmx.show.timeline.duration)).toBeGreaterThan(121);
  await expect(chip).toContainText(/Recording presses \d+:\d\d/);
  await expect(chip).toHaveAttribute('title', /One Ctrl\+Z takes the whole take back.*Del removes just that one/);
  await chip.click();
  await expect(page.locator('.toast')).toContainText('Take kept');
  const tl = await page.evaluate(() => { const t = (window as any).__luxdmx.show.timeline; return { duration: t.duration, kinds: t.items.map((i: any) => i.do.do) }; });
  expect(tl.duration).toBeGreaterThanOrEqual(121); expect(tl.duration).toBeLessThan(130);
  for (const kind of ['goto', 'flash', 'fader', 'effect', 'blackout', 'off']) expect(tl.kinds, kind).toContain(kind);
  // (the strobe as the take has it: pressed and let go at the first step past 72 and 73, which on a
  // loaded machine is 73.9 and later, R53-F2; a blink a frame either side counts in)
  const STROBE = await page.evaluate(() => { const i = (window as any).__luxdmx.show.timeline.items.find((x: any) => x.do.do === 'flash' && x.do.lit); return [i.at - 0.1, i.at + i.do.seconds + 0.15] as [number, number]; });
  expect(STROBE[0]).toBeGreaterThan(71.8); expect(STROBE[1] - STROBE[0]).toBeLessThan(3);
  const a = await replay(page, 118, STROBE), b = await replay(page, 118, STROBE);
  expect(a.length).toBeGreaterThan(250);
  const bad = offSamples(a, b, 0.05, 40, 5, STROBE);
  if (bad.length) fs.writeFileSync(test.info().outputPath('replays.json'), JSON.stringify({ a, b }));
  expect(bad, `samples off between the two replays: ${bad.slice(0, 10).join(', ')}`).toEqual([]);
  // (the measure sees a difference: the same replay a second late is off)
  expect(offSamples(a, b.map(([t0, f, t1]) => [t0 + 1, f, t1 + 1] as Sample), 0.05, 40, 5, STROBE).length).toBeGreaterThan(5);
  // (the strobe blinked in both: lights on and off in that while)
  // (a loaded machine's steps are 0.4 s of song time, R53-F2: in the strobe's while it's read as often
  // as the reads go, without the clock steps, R55-F2b)
  for (const r of [a, b]) {
    const w = r.filter(([u0, , u1]) => u1 >= STROBE[0] && u0 <= STROBE[1]);
    console.log(`strobe samples: ${w.length} (${w.filter(([, f]) => !dim(f)).length} lit)`);
    expect(w.length).toBeGreaterThanOrEqual(2);
  }
  // (and the busk did something: the wire changed many times)
  expect(new Set(a.map(([, f]) => f.join(','))).size).toBeGreaterThan(10);
});

test('Rec presses armed changes nothing on the wire: a look from dark fades the same (R49-5)', async ({ page }) => {
  await openConnected(page);
  await buskShow(page, 4, 4);
  const runs: [number, number][][] = [];
  for (const rec of [false, true]) {
    await dark(page);
    await page.evaluate(async (rec) => { const a = (window as any).__luxdmx; a.timeline.reset(); a.show.timeline.duration = 60; a.setRecPresses(rec); await a.timeline.play(true); }, rec);
    await skipClock(page, 1);
    const at = await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.show.cueLists[0].id, 0); return a.engine.now() as number; });
    const out: [number, number][] = [];
    for (let i = 0; i < 6; i++) {
      await skipClock(page, 1);
      await wireLikePage(page, 0, 0, 4);
      const [v, t] = [(await channels(0, 4))[0], await page.evaluate(() => (window as any).__luxdmx.engine.now() as number)];
      out.push([t - at, v]);
    }
    runs.push(out);
    await page.evaluate(() => { const a = (window as any).__luxdmx; a.timeline.pause(); a.setRecPresses(false); });
  }
  // (a 4 s fade from dark to 40 %: the level where the fade has got to, both times, never there at once)
  for (const out of runs) {
    for (const [t, v] of out) if (t < 3.5) expect(v, `at ${t.toFixed(2)} s`).toBeLessThan(102 * Math.min(1, t / 4) + 20);
    expect(out.at(-1)![1]).toBe(102);
  }
});

test('32 looks on a laptop: Blinder, Drop and the grand master in a bar in sight, ` with the numbers for the 21st on (R49-8)', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await openConnected(page);
  await buskShow(page, 32);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const bar = page.getByRole('group', { name: 'Hits' });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('slider', { name: /Grand master/ }).or(bar.getByLabel(/Grand master/)).first()).toBeInViewport();
  await expect(bar.getByRole('button', { name: /^Blinder/ })).toBeInViewport();
  await expect(bar.getByRole('button', { name: /^Drop/ })).toBeInViewport();
  // (Blackout is on the GO strip, always in sight)
  await expect(page.getByRole('button', { name: /^Blackout/ }).first()).toBeInViewport();
  // (moved, not twice)
  expect(await page.locator('.live .cell').getByLabel(/Grand master/).count()).toBe(0);
  const list = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].id);
  await page.locator('body').click({ position: { x: 5, y: 300 } }).catch(() => {});
  await page.keyboard.down('Backquote'); await page.keyboard.press('Digit1'); await page.keyboard.up('Backquote');
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.status[id]?.cue, list)).toBe(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[20].id));
  await page.keyboard.down('Backquote'); await page.keyboard.press('Shift+Digit2'); await page.keyboard.up('Backquote');
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.status[id]?.cue, list)).toBe(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[31].id));
});

test('another show switches Rec presses off; a reload mid-take keeps the presses, said (R49-7)', async ({ page }) => {
  await openConnected(page);
  await buskShow(page);
  await page.evaluate(() => (window as any).__luxdmx.recordSet());
  await skipClock(page, 2);
  await doStep(page, 'go'); await skipClock(page, 1); await doStep(page, 'bo');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.takes.count)).toBeGreaterThanOrEqual(2);
  await page.reload();
  await expect(page.locator('.toast')).toContainText('Rec presses stopped with the reload');
  const after = await page.evaluate(() => { const a = (window as any).__luxdmx; return { rec: a.recPresses, kinds: a.show.timeline.items.map((i: any) => i.do.do) }; });
  expect(after.rec).toBe(false);
  expect(after.kinds).toEqual(expect.arrayContaining(['goto', 'blackout']));
  // armed again, then another show: off there, the take kept in this one
  await page.evaluate(() => (window as any).__luxdmx.recordSet());
  await skipClock(page, 1);
  await doStep(page, 'look3');
  const id = await page.evaluate(() => (window as any).__luxdmx.showId);
  await buskShow(page);
  expect(await page.evaluate(() => (window as any).__luxdmx.recPresses)).toBe(false);
  await expect(page.getByRole('button', { name: 'Stop recording presses' })).toHaveCount(0);
  const kept = await page.evaluate(async (id) => { const { readShow } = await import(/* @vite-ignore */ `${location.origin}/src/store/shows.ts`); return JSON.parse(await readShow(id)).timeline.items.length; }, id);
  expect(kept).toBeGreaterThanOrEqual(3);
});
