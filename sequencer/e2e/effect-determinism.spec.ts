// The same moment is the same frame on the page and on the wire (review 39: R39-1, R39-2, R39-9).
// The page and the output thread tick at their own moments; an effect counts from the moment it came
// on (a GO, a tempo change, a song's bar), never from the first frame that happened to see it. Here:
// a beat chase over 8 PARs (one PAR a beat, hard steps), so the page's own frame and what the box
// gets agree whenever neither is right on a step; one beat off would show all the way through.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, skipClock, wireLikePage, channels, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// 8 PARs (4 channels each from 1), a beat chase on them in a cue: speed 8 beats a round
async function chaseShow(page: Page, bpm: number, opts: { song?: boolean } = {}) {
  await page.evaluate(async ({ bpm, song }) => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Determinism');
    const ids = b.add('gen-drgb', 8, 'PAR', 0.5);
    const g = b.group('PARs', ids);
    const e = b.effect('Beat chase', 'chase', g, { tempo: true, speed: 8 });
    const l = b.list('L');
    b.cue(l, 'C', [[ids, { intensity: 0 }]], { fade: 0, effects: song ? [] : [e] });
    const s = b.done();
    s.settings.bpm = bpm;
    if (song) {
      // a song: the chase is a bar from 2 s to 30 s, its Speed from 8 down to 2 beats a round (R39-2)
      s.timeline = { duration: 40, bpm, offset: 0, items: [
        { id: 'bar', at: 2, len: 28, lane: 'fx', do: { do: 'effect', effect: e, on: true }, curves: [{ knob: 'speed', pts: [[0, 8], [1, 2]] }] },
      ] };
    }
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
    a.setLiveTempo(bpm);
  }, { bpm, song: !!opts.song });
}
// the page's own beat clock, now
const beatNow = (page: Page) => page.evaluate(() => { const e = (window as any).__luxdmx.engine; return e.beatAt(e.now()); });
const lit = async () => (await channels(0, 32)).filter((_, i) => i % 4 === 0 && _ > 200).length;

test('a GO a hair before the beat: the page and the box play the same step, beat after beat (R39-1)', async ({ page }) => {
  await openConnected(page);
  await chaseShow(page, 60);
  // GO 15 to 30 ms before a beat (aimed at it, a little early, as a hand does)
  const early = await page.evaluate(async () => {
    const a = (window as any).__luxdmx, e = a.engine;
    const until = performance.now() + 4000;
    for (;;) {
      const b = e.beatAt(e.now()), f = b - Math.floor(b);
      if (f > 0.97 && f < 0.985) { a.go(a.show.cueLists[0].id); return 1 - f; }
      if (performance.now() > until) return -1;
      await new Promise((r) => setTimeout(r, 1));
    }
  });
  expect(early).toBeGreaterThan(0);
  await expect.poll(lit, { timeout: 8000 }).toBe(1);
  // beat after beat (the clock moved on by one, the page's frame and the wire's the same)
  const steps: string[] = [];
  for (let k = 0; k < 4; k++) {
    await wireLikePage(page, 0, 0, 32);
    steps.push((await channels(0, 32)).filter((_, i) => i % 4 === 0).join(','));
    await skipClock(page, 1);
  }
  expect(new Set(steps).size, 'the chase moved on').toBeGreaterThan(1);
});

test('the tempo changed in the middle of the chase: still the same step on the page and the box (R39-9)', async ({ page }) => {
  await openConnected(page);
  await chaseShow(page, 120);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.go(a.show.cueLists[0].id); });
  await expect.poll(lit, { timeout: 8000 }).toBe(1);
  for (const bpm of [140, 96, 128]) {
    await page.evaluate((v) => (window as any).__luxdmx.setLiveTempo(v), bpm);
    for (let k = 0; k < 3; k++) {
      await skipClock(page, 0.61);
      await wireLikePage(page, 0, 0, 32);
    }
  }
  expect(Math.round(await beatNow(page))).toBeGreaterThan(0);
});

test('a song with a Speed curve on the chase: jumped into the bar, the box plays what the page does (R39-2)', async ({ page }) => {
  await openConnected(page);
  await chaseShow(page, 120, { song: true });
  for (const t of [6.3, 17.8, 25.1]) {
    await page.evaluate((x) => (window as any).__luxdmx.timeline.scrub(x), t);
    await expect.poll(lit, { timeout: 8000 }).toBe(1);
    await wireLikePage(page, 0, 0, 32);
  }
});
