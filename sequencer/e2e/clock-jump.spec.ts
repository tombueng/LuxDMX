// The laptop slept mid-song (R40-10). Headless Chrome can't be put to sleep (review 40: a frozen page
// kept its timers and workers going), so the clock hook does what a real OS sleep does to the clocks:
// the wall clock jumps on while the page's and the sound device's don't (`__luxdmxClock.sleep`,
// app/clock.ts). The song must then be where it would be by now, said, the wire on that part's cue,
// and nothing it slept over may happen. (Pyro slept over: pyro.spec.ts, on the fake fleet.)
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, history, test, expect } from './helpers';

const A = (page: Page) => page.evaluate.bind(page);
const ch1 = async () => (await channels(0, 1))[0];
const sleep = (page: Page, s: number) => A(page)((s) => (window as any).__luxdmxClock.sleep(s), s);

test.beforeEach(async () => { await resetFake(); });

// 120 s; cues at 0 / 10 / 20 / 30 / 40 put channel 1 at 10 / 20 / 30 / 40 / 50
async function song(page: Page) {
  await openConnected(page);
  await A(page)(async () => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Long one');
    const ids = b.add('gen-dimmer', 1, 'D', 0.5);
    const l = b.list('Song');
    for (const v of [10, 20, 30, 40, 50]) b.cue(l, `V${v}`, [[ids, { intensity: v / 255 }]], { fade: 0 });
    const s = b.done();
    s.timeline = { name: 'Long one', duration: 120, bpm: 120, offset: 0, items: [0, 10, 20, 30, 40].map((t, j) => ({ id: `g${j}`, at: t, lane: `list:${l.id}`, do: { do: 'goto', list: l.id, cue: l.cues[j].id } })) };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
}

test('asleep 25 s at 2 s: the song is at 27 s, the wire on that cue (30) without the 20 in between, said; it plays on from there', async ({ page }) => {
  await song(page);
  await A(page)(() => (window as any).__luxdmx.timeline.play(true));
  await expect.poll(ch1, { timeout: 5000 }).toBe(10);
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.timeline.clock), { timeout: 5000 }).toBeGreaterThan(2);
  const before = Date.now();
  await sleep(page, 25);
  await expect.poll(ch1, { timeout: 3000 }).toBe(30);
  const clock = await A(page)(() => (window as any).__luxdmx.timeline.clock);
  expect(clock).toBeGreaterThan(26.5);
  expect(clock).toBeLessThan(30);
  // a jump: the cue it slept over (20) never went out
  expect((await history(0, 1)).filter(([t]) => t >= before).some(([, v]) => v === 20)).toBe(false);
  await expect(page.getByText(/The computer slept 25 s: the song went on to where it is now/)).toBeVisible();
  await expect.poll(ch1, { timeout: 8000 }).toBe(40);               // on from there: the cue at 30 s
  await A(page)(() => (window as any).__luxdmx.timeline.pause());
});

test('asleep past the song\'s end: at its end, stopped; paused, a sleep moves nothing', async ({ page }) => {
  await song(page);
  await A(page)(async () => { const t = (window as any).__luxdmx.timeline; t.seek(100); await t.play(false); });
  await expect.poll(ch1, { timeout: 5000 }).toBe(50);
  await sleep(page, 60);
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.timeline.playing), { timeout: 3000 }).toBe(false);
  expect(await A(page)(() => (window as any).__luxdmx.timeline.position)).toBe(120);
  await expect(page.getByText(/would have ended by now/)).toBeVisible();
  await A(page)(() => (window as any).__luxdmx.timeline.seek(5));
  await expect.poll(ch1).toBe(10);
  await sleep(page, 30);
  await page.waitForTimeout(300);                                   // (a few frames: nothing may move)
  expect(await A(page)(() => (window as any).__luxdmx.timeline.position)).toBe(5);
  expect(await ch1()).toBe(10);
});
