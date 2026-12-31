// Recording a set (round 49). A busk recorded with no song of the show's own (Live's Record) runs on
// the app's clock and is a timeline like any other: played back twice from the top, the output thread
// works out the same frames at the same song times, as its tap says, and the box gets what the tap
// says (the owner's rule: a replay of a take gives the same DMX; R58-F1). Rec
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
// R58-F1: the replays are compared by what the app says it sent, not by reads of the wire timed by
// the test. The output thread's tap (window.__luxdmx.thread.tapStart, dev build only) keeps every
// frame it works out with the song time it was worked out for. Rounds 53 to 58 patched the test's
// sampling four times; the two replays themselves differed (a take's flash, grand master and group
// master went out when the page's late frame got to them, up to 0.7 s on a loaded machine, a cue's
// first 0.1 s waited for the page): DESIGN.md "A replay is a function of the song's time".
type Tap = { at: number; song: number | null; hash: number; ch: Record<number, number[]>; sent: boolean; gate: number };
type Frame = { song: number; ch: number[]; gate: number; hash: number };
// Played from the top at the real clock's pace (as a set is replayed), up to `to` s of song time:
// every frame the output thread worked out meanwhile
async function replay(page: Page, to: number): Promise<Frame[]> {
  await dark(page);
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.thread.tapStart({ n: 32, unis: [0] }); await a.thread.tapTake(); const T = a.timeline; T.reset(); await T.play(true); });
  await expect.poll(() => songAt(page), { timeout: 240_000, intervals: [1000] }).toBeGreaterThan(to);
  const tap: Tap[] = await page.evaluate(async () => { const a = (window as any).__luxdmx; a.timeline.pause(); const f = await a.thread.tapTake(); a.thread.tapStop(); return f; });
  return tap.filter((f) => f.song !== null && f.song >= 0 && f.song <= to).map((f) => ({ song: f.song!, ch: f.ch[0] ?? [], gate: f.gate, hash: f.hash }));
}
// Each of B's frames against A's frames around it, within `w` s of song time either side (the two
// replays' frames fall at other moments, 25 ms apart each): channel by channel inside what A has
// there, give or take a count and how far A's fastest fade moves between its two frames round it (a
// chase stepping on while a fade runs puts a channel on another curve between two of A's frames: B
// on that curve between them isn't off). A step that came late, a look that's another one, a master
// or a flash a frame or more off, is off. A frame where the strobe limit's backstop held a light
// back, on either side, isn't compared (it remembers what went out, by design: engine/flashLimit.ts),
// only counted. Where B is off, and how many were compared.
function near(a: Frame[], b: Frame[], w = 0.04) {
  const A = [...a].sort((x, y) => x.song - y.song);
  let n = 0, j = 0, gated = 0;
  const off: string[] = [];
  for (const f of b) {
    const t = f.song;
    while (j < A.length && A[j].song < t - w) j++;
    const win: Frame[] = [];
    for (let k = j; k < A.length && A[k].song <= t + w; k++) win.push(A[k]);
    const before = win.filter((x) => x.song <= t), after = win.filter((x) => x.song >= t);
    if (!before.length || !after.length || !f.ch.length) continue;
    if (f.gate || win.some((x) => x.gate)) { gated++; continue; }
    n++;
    // (A's fastest fade there, counts a ms: changes up to 0.6 a ms, a full fade in 0.4 s; a step is faster)
    let rate = 0;
    for (let k = 1; k < win.length; k++) {
      const dt = Math.max(1, (win[k].song - win[k - 1].song) * 1000);
      for (let c = 0; c < f.ch.length; c++) { const r = Math.abs(win[k].ch[c] - win[k - 1].ch[c]) / dt; if (r <= 0.6) rate = Math.max(rate, r); }
    }
    const e = 1 + rate * (after[0].song - before.at(-1)!.song) * 1000;
    const bad = f.ch.findIndex((v, c) => { let lo = Infinity, hi = -Infinity; for (const x of win) { lo = Math.min(lo, x.ch[c]); hi = Math.max(hi, x.ch[c]); } return v < lo - e || v > hi + e; });
    if (bad >= 0) off.push(`${t.toFixed(3)} ch ${bad + 1}: ${f.ch[bad]} (A there ${win.map((x) => x.ch[bad]).join(' ')})`);
  }
  return { n, off, gated };
}
const dim = (f: number[]) => f.every((v, c) => c % 4 !== 0 || v === 0);

test('a 2-minute busk recorded with no song, replayed twice: the same frames at the same times (R49-1, determinism)', async ({ page }) => {
  test.setTimeout(720_000);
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
  // (the strobe as the take has it: pressed and let go at the first step past 72 and 73)
  const STROBE = await page.evaluate(() => { const i = (window as any).__luxdmx.show.timeline.items.find((x: any) => x.do.do === 'flash' && x.do.lit); return [i.at, i.at + i.do.seconds] as [number, number]; });
  expect(STROBE[0]).toBeGreaterThan(71.8); expect(STROBE[1] - STROBE[0]).toBeLessThan(3);
  const a = await replay(page, 118);
  // (and what the tap says went out is what the box has: the wire's last frame is the tap's last)
  await expect.poll(async () => (await channels(0, 32)).join(), { timeout: 10_000 }).toBe(a.at(-1)!.ch.join());
  const b = await replay(page, 118);
  for (const r of [a, b]) expect(r.length).toBeGreaterThan(2500);
  const c = near(a, b);
  console.log(`frames ${a.length} / ${b.length}, compared ${c.n}, strobe limit holding ${c.gated}`);
  if (c.off.length) fs.writeFileSync(test.info().outputPath('replays.json'), JSON.stringify({ a, b }));
  expect(c.n).toBeGreaterThan(2000);
  expect(c.gated).toBeLessThan(c.n / 20);
  expect(c.off, `frames off between the two replays: ${c.off.slice(0, 10).join(', ')}`).toEqual([]);
  // (the measure sees a difference: the same replay a second late is off)
  expect(near(a, b.map((f) => ({ ...f, song: f.song + 1 }))).off.length).toBeGreaterThan(5);
  // (the strobe blinked in both: lights on and off in its while)
  for (const r of [a, b]) {
    const w = r.filter((f) => f.song >= STROBE[0] && f.song <= STROBE[1]);
    expect(w.filter((f) => dim(f.ch)).length).toBeGreaterThan(2);
    expect(w.filter((f) => !dim(f.ch)).length).toBeGreaterThan(2);
  }
  // (and the busk did something: the wire changed many times)
  expect(new Set(a.map((f) => f.hash)).size).toBeGreaterThan(10);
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
