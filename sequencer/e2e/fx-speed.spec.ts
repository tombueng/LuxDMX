// FX speed on the beat (R41-3, R41-8), on the wire: a 4-light tempo chase at 120 BPM, FX speed to x2
// for a build and back to x1: from the next bar line the steps reach the box where they did before
// (they were 88 ms early for good). The fader says x2 / x1 and, when free, off the beat.
import type { Page } from '@playwright/test';
import { openConnected, patch, history, test, expect } from './helpers';

// each light 1 beat in a 4-beat round, on by hand, 120 BPM
async function chase(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 4, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.setLiveTempo(120);
    a.show.effects.push({ id: 'ch', name: 'Chase', kind: 'chase', fixtures: a.show.fixtures.map((f: any) => f.id), params: { speed: 4, tempo: true, size: 1, spread: 1, level: 1 } });
    a.markDirty(0);
    a.toggleEffect('ch');
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
}
// the page's beat grid in the box's clock (Date.now): the wall time of beat 0 and ms a beat
const grid = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx, b = a.engine.beatCount, now = Date.now(); return { t0: now - b * 60000 / a.bpm, ms: 60000 / a.bpm }; });
// how far each step on the wire (channel ch rising over half) sits from the nearest beat, in ms, after `since`
async function stepOffsets(page: Page, since: number) {
  const g = await grid(page), out: number[] = [];
  for (let ch = 1; ch <= 4; ch++) {
    const h = (await history(0, ch)).filter(([t]) => t >= since);
    for (let k = 1; k < h.length; k++) if (h[k][1] > 127 && h[k - 1][1] <= 127) { const x = (h[k][0] - g.t0) / g.ms; out.push((x - Math.round(x)) * g.ms); }
  }
  return out;
}
const med = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
// the wire's steps since `from`, once there are at least n of them
async function waitSteps(page: Page, from: number, n: number) {
  await expect.poll(async () => (await stepOffsets(page, from)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(n);
  return stepOffsets(page, from);
}

test('R41-3: x2 for a build and back to x1: the chase is back on the beat from the next bar line', async ({ page }) => {
  await chase(page);
  const sp = page.locator('.live [data-widget="fx-speed"]');
  await expect(sp).toContainText('x1');
  const before = await waitSteps(page, Date.now() + 500, 6);
  // x2 for about a second (a build), then x1 again
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.setFader(a.pages[0].widgets.find((w: any) => w.id === 'fx-speed'), 0.75); });
  await expect(sp).toContainText('x2');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.beatCount), { timeout: 5000 }).toBeGreaterThan(await page.evaluate(() => (window as any).__luxdmx.engine.beatCount + 2));
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.setFader(a.pages[0].widgets.find((w: any) => w.id === 'fx-speed'), 0.5); });
  await expect(sp).toContainText('x1');
  // past the next bar line (at most 8 beats on), then the steps where they were
  const b0 = await page.evaluate(() => (window as any).__luxdmx.engine.beatCount);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.beatCount), { timeout: 10_000 }).toBeGreaterThan(b0 + 8);
  await expect(sp).not.toContainText('back on the beat');
  const after = await waitSteps(page, Date.now() + 100, 6);
  expect(Math.abs(med(after) - med(before))).toBeLessThan(25);
  expect(Math.max(...after.map((x) => Math.abs(x - med(before))))).toBeLessThan(45);
});

test('R41-8: the FX speed fader moves in doublings; one made free says off the beat', async ({ page }) => {
  await chase(page);
  const sp = page.locator('.live [data-widget="fx-speed"]');
  await sp.focus();
  await page.keyboard.press('End'); await expect(sp).toContainText('x4');
  await page.keyboard.press('Home'); await expect(sp).toContainText('quarter');
  // a fader set at 0.62 is x1 (it was 1.4x, the chases anywhere)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.setFader(a.pages[0].widgets.find((w: any) => w.id === 'fx-speed'), 0.62); });
  await expect(sp).toContainText('x1');
  // made free in its settings: 1.4, off the beat
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await sp.click();
  await page.getByRole('complementary', { name: 'Control settings' }).getByLabel('Any speed (off the beat)').check();
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.setFader(a.pages[0].widgets.find((w: any) => w.id === 'fx-speed'), 0.62); });
  await expect(sp).toContainText('x1.4');
  await expect(sp).toContainText('off the beat');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.setFader(a.pages[0].widgets.find((w: any) => w.id === 'fx-speed'), 0.5); });
  await expect(sp).toContainText('back on the beat at the bar');
  await expect(sp).not.toContainText('back on the beat', { timeout: 6000 });
});
