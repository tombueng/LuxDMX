// Round 24: move in black (review 22, R22-6), on the wire of the fake box. A play with two heads:
// switched on in the list's settings, the dark head moves while its dimmer stays at 0, the one
// fading out moves only once it's out, and both fade up already in place. The cards say which cue
// moves which heads; a head another list lights isn't moved, and its card says who lights it.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, history, patch, cues, go, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = (page: Page, f: (a: any) => unknown) => page.evaluate(`(${f.toString()})(window.__luxdmx)`);
// two 8-channel heads (pan 1, tilt 2, dimmer 3, red 4 ... and 9, 10, 11, 12) and a play:
// q1 Spot 1 dark at pan .2, Spot 2 up at .5 / q2 Spot 2 out over 2 s / q3 both up, Spot 1 at .8 in red, Spot 2 at .9
async function theatre(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-mover8', 2, 0, 'Spot');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, [s1, s2] = a.show.fixtures.map((f: any) => f.id);
    const l = a.newList('Act 1'); l.play = true;
    l.cues.push(
      { id: 'q1', name: 'Pre', values: { [s1]: { intensity: 0, pan: 0.2, tilt: 0.2 }, [s2]: { intensity: 1, pan: 0.5, tilt: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'q2', name: 'Out', values: { [s2]: { intensity: 0 } }, fade: 2, advance: { mode: 'manual' } },
      { id: 'q3', name: 'Both up', values: { [s1]: { intensity: 1, pan: 0.8, color: { r: 1, g: 0, b: 0 } }, [s2]: { intensity: 1, pan: 0.9 } }, fade: 3, advance: { mode: 'manual' } },
    );
    a.currentList = l.id; a.checkpoint();
  });
  await expect(cues(page)).toHaveCount(3);
}
// (the fake box's history: one entry per frame it got, the same frames for every channel)
// every change of a pan channel since t0 came in a frame with that head's dimmer at 0; how many
async function movedOnlyInBlack(pan: number, dim: number, t0: number) {
  const hp = await history(0, pan), hd = await history(0, dim);
  let moves = 0;
  for (let i = 1; i < hp.length; i++) {
    if (hp[i][0] < t0 || hp[i][1] === hp[i - 1][1]) continue;
    moves++;
    expect(hd[i][1], `pan ${pan} moved at ${hp[i][0]} with the dimmer up`).toBe(0);
  }
  return moves;
}
// the values a channel had since t0 (each once)
const since = async (ch: number, t0: number) => [...new Set((await history(0, ch)).filter(([t]) => t >= t0).map(([, v]) => v))];

test('move in black on the wire: the dark head moves with its dimmer at 0, the other once it is out, both fade up in place', async ({ page }) => {
  await theatre(page);
  await cues(page).nth(0).dblclick();
  await expect.poll(() => channels(0, 16)).toEqual([51, 51, 0, 255, 255, 255, 0, 0, 128, 128, 255, 255, 255, 255, 0, 0]);
  // off by default: nothing on the cards
  await expect(page.locator('.deck .card .chip.mark')).toHaveCount(0);
  // the list's settings: Move in black
  const t0 = Date.now();
  await page.locator('.deck').getByRole('button', { name: 'List settings' }).click();
  await page.locator('.deck .settings').getByLabel('Move in black').check();
  await expect(page.getByRole('status').filter({ hasText: 'moves its heads in black now' })).toBeVisible();
  expect(await app(page, (a) => a.list.markMoves)).toBe(true);
  // Spot 1 is dark in q1: it goes to q3's place and colour now, its dimmer stays at 0
  await expect.poll(async () => (await channels(0, 4))).toEqual([204, 51, 0, 255]);
  expect((await channels(0, 6)).slice(4, 6)).toEqual([0, 0]);                         // red, no green or blue
  expect(await movedOnlyInBlack(1, 3, t0)).toBeGreaterThan(0);
  // the cards: q1 moves Spot 1 for cue 3, q2 both
  await expect(cues(page).nth(0).locator('.chip.mark')).toHaveAttribute('title', /Moves Spot 1 in black for cue 3/);
  await expect(cues(page).nth(1).locator('.chip.mark')).toHaveAttribute('title', /Moves 2 lights \(Spot 1, 2\) in black for cue 3/);
  await expect(cues(page).nth(2).locator('.chip.mark')).toHaveCount(0);
  // GO into q2: Spot 2 fades out over 2 s still at pan 0.5, then (1 s later) moves in the dark
  const t1 = Date.now();
  await go(page);
  await page.waitForTimeout(1000);
  const mid = await channels(0, 11);
  expect(mid[8]).toBe(128); expect(mid[10]).toBeGreaterThan(0); expect(mid[10]).toBeLessThan(255);
  await expect.poll(async () => (await channels(0, 11))[8], { timeout: 8000 }).toBe(230);
  expect((await channels(0, 11))[10]).toBe(0);
  expect(await movedOnlyInBlack(9, 11, t1)).toBeGreaterThan(0);
  const outAt = (await history(0, 11)).find(([t, v]) => t >= t1 && v === 0)![0], movedAt = (await history(0, 9)).find(([t, v]) => t >= t1 && v !== 128)![0];
  expect(movedAt - outAt).toBeGreaterThan(700);                                         // the mark delay, a second after it's out
  // GO into q3: both come up where they already are, no pan, tilt or colour change on the way up
  const t2 = Date.now();
  await page.waitForTimeout(400);
  await go(page);
  await expect.poll(async () => { const c = await channels(0, 11); return [c[2], c[10]]; }, { timeout: 8000 }).toEqual([255, 255]);
  const after = await channels(0, 12);
  expect([after[0], after[1], after[3], after[8], after[9]]).toEqual([204, 51, 255, 230, 128]);
  for (const [ch, v] of [[1, 204], [2, 51], [4, 255], [5, 0], [9, 230], [10, 128]]) expect(await since(ch, t2), `channel ${ch} changed while fading up`).toEqual([v]);
});

test('a head another list lights is not moved; the card says who lights it; the cue sheet says what moves', async ({ page }) => {
  await theatre(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, [s1] = a.show.fixtures.map((f: any) => f.id);
    a.list.markMoves = true;
    const h = a.newList('House lights');
    h.cues.push({ id: 'h1', name: 'Up', values: { [s1]: { intensity: 0.5, pan: 0.2, tilt: 0.2 } }, fade: 0, advance: { mode: 'manual' } });
    a.currentList = a.show.cueLists[0].id; a.checkpoint();
    a.engine.start(h.id);
  });
  await expect.poll(async () => (await channels(0, 3))).toEqual([51, 51, 128]);
  await cues(page).nth(0).dblclick();
  await page.waitForTimeout(1500);
  expect((await channels(0, 3))).toEqual([51, 51, 128]);                                // lit by the house lights: stays
  const chip = cues(page).nth(0).locator('.chip.mark');
  await expect(chip).toHaveAttribute('title', /Not now: lit by House lights at the GO/);
  await expect(chip).toHaveClass(/held/);
  // the cue sheet
  const html = await app(page, async (a) => (await import('/src/export/cuesheet.ts')).cueSheetHtml(a.show, a.show.cueLists[0].id)) as string;
  expect(html).toContain('moves Spot 1 in black for 3');
  expect(html).toContain('moves Spot 1, 2 in black for 3');
});

test('a reload while the head waits in the dark: it is still there, the dimmer still 0, then GO brings it up in place', async ({ page }) => {
  await theatre(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.list.markMoves = true; a.checkpoint(); });
  await cues(page).nth(0).dblclick();
  await go(page);
  await expect.poll(async () => (await channels(0, 11))[8], { timeout: 8000 }).toBe(230);
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Picked up where it was');
  const t0 = Date.now();
  await page.waitForTimeout(1500);
  const c = await channels(0, 12);
  expect([c[0], c[2], c[3], c[8], c[10]]).toEqual([204, 0, 255, 230, 0]);
  expect(await since(1, t0)).toEqual([204]);
  expect(await since(9, t0)).toEqual([230]);
  expect(await since(3, t0)).toEqual([0]);
  await page.waitForTimeout(400);
  await go(page);
  await expect.poll(async () => { const x = await channels(0, 11); return [x[0], x[2], x[8], x[10]]; }, { timeout: 8000 }).toEqual([204, 255, 230, 255]);
});
