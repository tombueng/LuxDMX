// The wire stays steady while a big show is edited (R46-5): on the 4.9 MB rig of review 46 (made
// in the page, e2e/bigRig.ts) the output thread got the whole show as text after every edit and
// read it between two frames: every edit held every universe for about 60 ms (gaps of 86 to 88 ms
// on the wire where 25 is the beat). Now it gets the pieces that changed, read between frames.
import { test, expect, openConnected, frames, history, resetFake } from './helpers';
import { buildRig } from './bigRig';
import type { Page } from '@playwright/test';

const gaps = (h: [number, number][]) => { const g: number[] = []; for (let i = 1; i < h.length; i++) g.push(h[i][0] - h[i - 1][0]); g.sort((a, b) => a - b); return { n: g.length, p50: g[g.length >> 1], max: g[g.length - 1] }; };
// (the next frames on the wire: a dozen after the one there now)
async function frameOn(page: Page, n = 12) {
  const c = (await frames())[0]?.count ?? 0;
  await expect.poll(async () => (await frames())[0]?.count ?? 0, { timeout: 10_000 }).toBeGreaterThan(c + n);
}

test('edits on a 5 MB show: no frame on the wire waits for them (R46-5)', async ({ page }) => {
  test.setTimeout(180_000);
  await openConnected(page);
  const r = await buildRig(page);
  expect(r.bytes).toBeGreaterThan(4_000_000);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx; (window as any).__ui.stage3d = false;
    // (the spots on universe 0 turning: a frame every 25 ms on the wire)
    a.addEffect('circle', { group: 'gAllspots' });
    a.checkpoint(); a.go(a.show.cueLists[0].id);
  });
  await frameOn(page, 40);
  await resetFake();
  await frameOn(page, 40);
  const quiet = gaps(await history(0, 1));
  await resetFake();
  // edits, as someone tidying up does: renames, a cue's fade, a light moved on the plan, a preset's colour
  const edits = [
    (i: number) => `a.show.fixtures[${i}].name = 'Renamed ${i}'`,
    (i: number) => `a.show.cueLists[1].cues[${i}].fade = 2`,
    (i: number) => `a.show.fixtures[${40 + i}].x = 0.${i + 1}`,
    (i: number) => `a.show.presets.find((p) => p.id === 'pcRed').values.color.g = 0.0${i}`,
  ];
  for (let i = 0; i < 8; i++) {
    await page.evaluate(`(() => { const a = window.__luxdmx; a.checkpoint(); ${edits[i % edits.length](i)}; a.checkpoint(); })()`);
    await frameOn(page);
  }
  const during = gaps(await history(0, 1));
  console.log('wire gaps (ms) quiet', JSON.stringify(quiet), 'editing', JSON.stringify(during));
  expect(during.n).toBeGreaterThan(80);
  expect(during.p50).toBeLessThan(30);
  // (it was 86 to 88: generous, so a busy machine doesn't make it red)
  expect(during.max).toBeLessThan(70);
  // (and the edits are in the show)
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].name)).toBe('Renamed 0');
});
