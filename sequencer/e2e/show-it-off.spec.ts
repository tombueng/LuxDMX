// R44-8: Show it off on an odd rig (two moving heads, a pixel bar, a PAR, no band): before, the stage
// changed twice in 64 s with the band's still looks and the heads never moved. Now: the DJ's looks,
// a change every 2 to 4 bars, heads moving, started just before the first drop (that it's the same
// every time is src/content/show-off-busy.test.ts).
import type { Page } from '@playwright/test';
import { test, expect, openConnected, patch, channels } from './helpers';

async function showOff(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-wash', 2, 0, 'Head');
  await patch(page, 'gen-bar12', 1, 0, 'Bar');
  await patch(page, 'gen-drgbw', 1, 0, 'PAR');
  await page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing), { timeout: 20_000 }).toBe(true);
  return page.evaluate(() => {
    const a = (window as any).__luxdmx, tl = a.show.timeline;
    return { at: a.timeline.position as number, items: tl.items.map((i: any) => ({ at: i.at, len: i.len ?? 0, lane: i.lane })) as { at: number; len: number; lane: string }[] };
  });
}

test('Show it off on two heads and a bar: busy from just before the drop, the heads move on the wire', async ({ page }) => {
  test.setTimeout(120_000);
  const s = await showOff(page);
  // (started a little before the first drop, not at the quiet intro)
  expect(s.at).toBeGreaterThan(20);
  const changes = s.items.filter((i) => i.lane.startsWith('list:') && i.at >= s.at - 1 && i.at < s.at + 64);
  expect(changes.length).toBeGreaterThanOrEqual(8);
  expect(s.items.some((i) => i.lane === 'fx' && i.at <= s.at + 10 && i.at + i.len > s.at + 10)).toBe(true);
  // the first head's pan (channel 1) takes many values while it plays
  const pans = new Set<number>();
  await expect.poll(async () => { pans.add((await channels(0, 1))[0]); return pans.size; }, { timeout: 30_000, intervals: [200] }).toBeGreaterThan(4);
});
