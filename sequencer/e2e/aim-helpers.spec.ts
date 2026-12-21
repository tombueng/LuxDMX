// The aim helpers on the 3D stage (the rigging wish: "all the measuring so that in the end all
// fixtures point where we want them"): Aim with two heads selected and a click on the deck puts
// both beams on that spot (checked on the wire: the pan/tilt the fake box gets, back through the
// line-up's sums, lands within 10 cm of the click); Aim at mark; a head that can't get there is
// named and ringed instead of quietly staying put; the aim kept as a position preset; Footprints
// draws every lit beam's pool on the floor and goes away again, cheaply.
import type { Page } from '@playwright/test';
import { channels, openConnected, patch, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
// (the 3D stage draws in software in the test browser: slow when the machine is busy)
test.describe.configure({ timeout: 150_000 });

async function open3d(page: Page) {
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 45_000 });
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d), { timeout: 15000 }).toBe(true);
}
type V3 = { x: number; y: number; z: number };
// the two heads' pan and tilt as the box gets them (16 bit: coarse, fine), 0..1
async function wire(page: Page) {
  const at = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => ({ id: f.id, a: f.address })));
  const ch = await channels(0, 32);
  return at.map((f: { id: string; a: number }) => ({ id: f.id, pan: (ch[f.a - 1] * 256 + ch[f.a]) / 65535, tilt: (ch[f.a + 1] * 256 + ch[f.a + 2]) / 65535 }));
}
const far = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('Aim: two heads, a click on the deck, both beams land on it (on the wire); Aim at mark; who can\'t reach is named; kept as a preset', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 2, 0, 'Head');
  await open3d(page);
  await page.evaluate(() => (window as any).__luxdmx.selectAll());
  const s3 = page.locator('.s3');
  await s3.getByRole('button', { name: 'Aim', exact: true }).click();
  const bar = s3.getByRole('group', { name: 'Aim helpers' });
  await expect(bar).toBeVisible();
  // a spot on the deck, right of the middle and to the front: a real click there
  const spot = { x: 1.8, y: 1.2, z: 1.4 };
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.flying())).toBe(false);
  const xy = await page.evaluate((p) => (window as any).__stage3d.screenOfPoint(p), spot);
  await page.mouse.click(xy.x, xy.y);
  await expect(page.getByText(/2 moving heads pointed there/)).toBeVisible();
  // on the wire: where those numbers put each beam is the spot clicked (pan/tilt 0.5, as before
  // the click, point straight down from the head: nowhere near it)
  const landing = async () => Promise.all((await wire(page)).map((w: any) => page.evaluate(([id, v]) => (window as any).__stage3d.spotOfWire(id, v), [w.id, { pan: w.pan, tilt: w.tilt }] as const)));
  await expect.poll(async () => Math.max(...(await landing()).map((l: V3) => far(l, spot))), { timeout: 8000, message: 'both beams within 10 cm of the click' }).toBeLessThan(0.1);
  // nobody missed
  expect(await page.evaluate(() => (window as any).__stage3d.misses())).toEqual([]);
  await expect(bar.getByRole('status')).toHaveCount(0);

  // Head 2 with a short tilt (40°: 20° either way of straight down) can't get to a corner mark
  const ids = await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[1].tiltDeg = 40; return a.show.fixtures.map((f: any) => f.id); });
  const was2 = await page.evaluate((id) => ({ ...(window as any).__luxdmx.programmer[id] }), ids[1]);
  await bar.getByLabel('Aim at mark').selectOption({ label: 'Front left' });
  await expect(page.getByText(/1 moving head pointed at Front left/)).toBeVisible();
  await expect(page.getByText(/Head 2 can't reach it \(past its pan\/tilt range\)/)).toBeVisible();
  await expect(bar.getByRole('status')).toContainText("Head 2 can't reach it");
  expect(await page.evaluate(() => (window as any).__stage3d.misses())).toEqual([{ id: ids[1], name: 'Head 2', why: 'range' }]);
  // (Head 2 stays where it was; Head 1 is on the mark)
  const now2 = await page.evaluate((id) => ({ ...(window as any).__luxdmx.programmer[id] }), ids[1]);
  expect([now2.pan, now2.tilt]).toEqual([was2.pan, was2.tilt]);
  const mark = await page.evaluate(() => { const a = (window as any).__luxdmx; return (a.show.settings.marks ?? null); });
  expect(mark).toBeNull();                                 // (no marks of its own: the stage's corners)
  const fl = await page.evaluate(() => (window as any).__stage3d.venue().deck);
  await expect.poll(async () => {
    const w = (await wire(page))[0];
    const at = await page.evaluate(([id, v]) => (window as any).__stage3d.spotOfWire(id, v), [w.id, { pan: w.pan, tilt: w.tilt }] as const);
    return at.x < -0.4 * fl.x;                             // (front left: well left of the middle)
  }, { timeout: 8000 }).toBe(true);

  // kept as a position preset on the mark; the programmer holds the preset now
  await bar.getByRole('button', { name: 'Save as position preset' }).click();
  await expect(page.getByText('Position preset "Front left": 1 head')).toBeVisible();
  const pre = await page.evaluate(() => { const a = (window as any).__luxdmx; const p = a.show.presets.find((x: any) => x.name === 'Front left'); return p && { kind: p.kind, mark: p.mark, heads: Object.keys(p.perFixture ?? {}), prog: a.programmer[a.show.fixtures[0].id].pan }; });
  expect(pre).toMatchObject({ kind: 'position', mark: 'fl', heads: [ids[0]] });
  expect(pre!.prog).toHaveProperty('preset');
  // (another tool: the rings and the note go)
  await s3.getByRole('button', { name: 'Select', exact: true }).click();
  expect(await page.evaluate(() => (window as any).__stage3d.misses())).toEqual([]);
});

test('Footprints: every lit beam\'s pool on the floor, on and off, a few times a second and cheap', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 2, 0, 'Head');
  await open3d(page);
  // both heads on, pointing down-ish
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (const f of a.show.fixtures) a.programmer[f.id] = { intensity: 1, pan: 0.5, tilt: 0.62 }; });
  const s3 = page.locator('.s3');
  const btn = s3.getByRole('group', { name: 'Aim helpers' }).getByRole('button', { name: 'Footprints' });
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  const fp = () => page.evaluate(() => (window as any).__stage3d.footprints());
  expect((await fp()).shown).toBe(false);
  // how long a frame of the 3D takes without them, then with them (its smoothness comes first):
  // frames drawn in 3 s
  const frameMs = async () => {
    const d0 = await page.evaluate(() => [(window as any).__stage3d.stats().drawn, performance.now()]);
    await page.waitForTimeout(3000);
    const d1 = await page.evaluate(() => [(window as any).__stage3d.stats().drawn, performance.now()]);
    return (d1[1] - d0[1]) / Math.max(1, d1[0] - d0[0]);
  };
  const off = await frameMs();
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await fp()).count, { timeout: 10000 }).toBe(2);
  const on = await fp();
  expect(on.shown).toBe(true);
  for (const e of on.list) { expect(e.a).toBeGreaterThanOrEqual(e.b * 0.999); expect(e.b).toBeGreaterThan(0.2); expect(e.c.y).toBeGreaterThan(0); }
  const withFp = await frameMs();
  const after = await fp();
  // (a few times a second, not every frame; each time well under a millisecond's work for two lights)
  const runs = after.runs - on.runs, secs = 3.2;
  expect(runs).toBeLessThanOrEqual(Math.ceil(secs * 4) + 3);
  expect(after.ms).toBeLessThan(1);
  test.info().annotations.push({ type: 'frame time', description: `without ${off.toFixed(1)} ms, with ${withFp.toFixed(1)} ms; footprint update ${(after.ms * 1000).toFixed(0)} µs, ${runs} in ${secs.toFixed(1)} s` });
  console.log(`footprints frame time: without ${off.toFixed(1)} ms, with ${withFp.toFixed(1)} ms; update ${(after.ms * 1000).toFixed(0)} us, ${runs} runs in ${secs.toFixed(1)} s`);
  // a light going dark: its pool goes
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer[a.show.fixtures[0].id] = { ...a.programmer[a.show.fixtures[0].id], intensity: 0 }; });
  await expect.poll(async () => (await fp()).count, { timeout: 10000 }).toBe(1);
  // off again: gone
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  expect((await fp()).shown).toBe(false);
});
