// The strobe limit as a promise on the wire (R41-2): measured on what the box gets, an hour into the
// night (skipped), with the tempo and FX speed moving the way they do while busking.
import type { Page } from '@playwright/test';
import { openConnected, patch, history, skipClock, test, expect } from './helpers';

// a Strobe effect on the one dimmer, on by hand, the limit as given
async function strobeOn(page: Page, max: number, speed: number) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(([m, sp]) => {
    const a = (window as any).__luxdmx;
    a.show.settings.strobeMax = m;
    a.setLiveTempo(120);
    a.show.effects.push({ id: 'st', name: 'Strobe', kind: 'strobe', fixtures: [a.show.fixtures[0].id], params: { speed: sp, tempo: true, level: 1, high: 1, low: 0, width: 0.2 } });
    a.markDirty(0);
    a.toggleEffect('st');
  }, [max, speed]);
}
// flash onsets on the wire (channel 1 rising over half) after `since` (ms, the box's clock)
async function wireOnsets(since: number) {
  const h = (await history(0, 1)).filter(([t]) => t >= since);
  const out: number[] = [];
  for (let k = 1; k < h.length; k++) if (h[k][1] > 127 && h[k - 1][1] <= 127) out.push(h[k][0]);
  return out;
}
const gaps = (o: number[]) => o.slice(1).map((t, i) => t - o[i]);
// the tempo ramped up in 0.1 steps (the follower's way) and the FX speed moved, for `ms`
async function busk(page: Page, ms: number) {
  await page.evaluate((dur) => new Promise<void>((done) => {
    const a = (window as any).__luxdmx, t0 = performance.now();
    const id = setInterval(() => {
      const k = (performance.now() - t0) / 1000;
      a.setLiveTempo(Math.round((120 + Math.min(6, k * 1.2)) * 10) / 10);
      a.fxSpeed = Math.floor(k * 2) % 2 ? 1.37 : 1;
      if (performance.now() - t0 > dur) { clearInterval(id); a.fxSpeed = 1; done(); }
    }, 50);
  }), ms);
}

test('R41-2: an hour in, tempo and FX speed moving: no two flashes closer than the limit (10 a second, a beat strobe under it)', async ({ page }) => {
  await strobeOn(page, 0.5, 0.25);                     // 1/4 beat at 120: 8 a second, under the 10 a second limit
  await skipClock(page, 3600);
  const t0 = Date.now() + 300;
  await busk(page, 6000);
  const o = await wireOnsets(t0);
  expect(o.length).toBeGreaterThan(30);                // it flashed the whole time
  // (a frame's trip to the box jitters by a few ms; before the fix the shortest gap was 50 ms)
  expect(Math.min(...gaps(o))).toBeGreaterThanOrEqual(100 - 30);
});

test('R41-2: the DJ default, 3 a second: a fast strobe flashes 3 times a second at most, evenly, whatever the tempo does', async ({ page }) => {
  await strobeOn(page, 0.15, 0.125);                   // 1/8 beat: 16 a second asked
  await skipClock(page, 3600);
  const t0 = Date.now() + 300;
  await busk(page, 6000);
  const o = await wireOnsets(t0);
  expect(o.length).toBeGreaterThan(10);
  expect(Math.min(...gaps(o))).toBeGreaterThanOrEqual(1000 / 3 - 30);
  expect(o.length / ((o[o.length - 1] - o[0]) / 1000)).toBeLessThanOrEqual(3.1);
});

test('R41-2: the limit is asked in flashes a second; faster than 3 asks once more and says why', async ({ page }) => {
  await openConnected(page);
  const open = async () => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('strobe limit');
    await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Strobe limit/ }).click();
  };
  await open();
  let s = page.getByRole('dialog', { name: 'Strobe at most' });
  await expect(s).toContainText('photosensitivity guidance');
  await s.getByLabel('Flashes a second (0 to 20)').fill('8');
  await s.getByRole('button', { name: 'Set the limit' }).click();
  const warn = page.getByRole('dialog', { name: 'Faster than 3 flashes a second?' });
  await expect(warn).toContainText('photosensitive epilepsy');
  await warn.getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBeUndefined();
  await open();
  s = page.getByRole('dialog', { name: 'Strobe at most' });
  await s.getByLabel('Flashes a second (0 to 20)').fill('8');
  await s.getByRole('button', { name: 'Set the limit' }).click();
  await page.getByRole('dialog', { name: 'Faster than 3 flashes a second?' }).getByRole('button', { name: 'Allow 8 a second' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBe(0.4);
  await expect(page.locator('.toast').last()).toContainText('Lights flash at most 8 a second');
  // 3 or less: no second question
  await open();
  s = page.getByRole('dialog', { name: 'Strobe at most' });
  await expect(s.getByLabel('Flashes a second (0 to 20)')).toHaveValue('8');
  await s.getByLabel('Flashes a second (0 to 20)').fill('3');
  await s.getByRole('button', { name: 'Set the limit' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBe(0.15);
});
