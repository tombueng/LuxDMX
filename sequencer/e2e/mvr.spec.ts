// The rig to CAD and back: Ctrl+K "Export MVR" downloads a .mvr (a zip with the scene
// description: a Fixture per light, its address and place, the trusses); opened again through
// Shows, "Open a show file", it comes back as a new show with the same lights in the same places
// (within a millimetre), turned the same way, on the same addresses, and your truss with them;
// Ctrl+K "Import MVR" opens it too. "Plan as DXF" downloads the plan with a circle per light.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { test, expect, fresh, patch } from './helpers';

test.use({ locale: 'en-US' });

async function palette(page: Page, q: string) {
  await page.locator('body').press('Control+k');
  await page.getByRole('combobox', { name: 'Find anything' }).fill(q);
  await page.keyboard.press('Enter');
}
type L = { name: string; universe: number; address: number; num?: number; typeId: string; p3?: { x: number; y: number; z: number }; rot?: { yaw: number; pitch: number; roll: number } };
const lights = (page: Page): Promise<L[]> => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: L) => ({ name: f.name, universe: f.universe, address: f.address, num: f.num, typeId: f.typeId, p3: f.p3, rot: f.rot })));
// a light's beam and front in the world (its turn may come back as other angles that are the same turn)
function dirs(r: { yaw: number; pitch: number; roll: number }) {
  const R = Math.PI / 180, rx = (v: number[], a: number) => [v[0], v[1] * Math.cos(a * R) - v[2] * Math.sin(a * R), v[1] * Math.sin(a * R) + v[2] * Math.cos(a * R)];
  const ry = (v: number[], a: number) => [v[0] * Math.cos(a * R) + v[2] * Math.sin(a * R), v[1], -v[0] * Math.sin(a * R) + v[2] * Math.cos(a * R)];
  const rz = (v: number[], a: number) => [v[0] * Math.cos(a * R) - v[1] * Math.sin(a * R), v[0] * Math.sin(a * R) + v[1] * Math.cos(a * R), v[2]];
  const w = (v: number[]) => ry(rx(rz(v, r.roll), r.pitch), r.yaw);
  return [...w([0, 1, 0]), ...w([0, 0, 1])];
}

test('Export MVR, open it again as a show: lights, places, turns, addresses and the truss come back; DXF has every light', async ({ page }) => {
  test.setTimeout(150_000);
  await fresh(page);
  await patch(page, 'gen-spotgobo', 2, 0, 'Spot');
  await patch(page, 'gen-drgbw', 3, 1, 'PAR');
  // placed and turned in 3D (a head hung on your own truss, one turned in, a PAR left where its kind puts it)
  await page.evaluate(() => {
    const app = (window as any).__luxdmx, f = app.show.fixtures;
    f[0].p3 = { x: -2, y: 4.65, z: 1.25 }; f[0].rot = { yaw: 0, pitch: 0, roll: 180 };
    f[1].p3 = { x: 2, y: 4.65, z: 1.25 }; f[1].rot = { yaw: 30, pitch: -15, roll: 170 };
    f[2].p3 = { x: -1.5, y: 1.2, z: 3.8 }; f[2].rot = { yaw: 0, pitch: 40, roll: 0 };
    f[3].p3 = { x: 0.333, y: 1.2, z: 3.8 }; f[3].rot = { yaw: -10, pitch: 40, roll: 0 };
    f[4].p3 = { x: 1.5, y: 1.2, z: 3.8 }; f[4].rot = { yaw: 10, pitch: 40, roll: 0 };
    app.show.settings.stage3d = { ...app.show.settings.stage3d, rig: [{ id: 'truss1', kind: 'truss', a: { x: -3, y: 5, z: 1.25 }, b: { x: 3, y: 5, z: 1.25 } }] };
    app.markDirty(0);
  });
  const before = await lights(page);
  expect(before).toHaveLength(5);

  // ---- Ctrl+K: Export MVR
  const [dl] = await Promise.all([page.waitForEvent('download'), palette(page, 'export mvr')]);
  expect(dl.suggestedFilename()).toMatch(/\.mvr$/);
  const bytes = fs.readFileSync((await dl.path())!);
  const files = unzipSync(new Uint8Array(bytes));
  const xml = strFromU8(files['GeneralSceneDescription.xml']);
  expect(xml).toContain('<GeneralSceneDescription verMajor="1" verMinor="6"');
  expect(xml.match(/<Fixture /g)).toHaveLength(5);
  expect(xml).toContain('<Address break="0">513</Address>');            // the first PAR: universe 1, address 1
  expect(xml).toContain('<Truss name="Truss 6 m"');
  // the hung head's origin is its clamp on the truss (5 m), not its body 0.35 m under it; a PAR
  // standing on the deck has its base where it stands; no light without an id
  expect(xml).toContain('<Matrix>{1,0,0}{0,1,0}{0,0,1}{-2000,-1250,5000}</Matrix>');
  expect(xml).toMatch(/\{-1500,-3800,1200\}<\/Matrix>/);
  expect(xml).not.toContain('<FixtureID></FixtureID>');
  expect(xml.match(/<FixtureIDNumeric>\d+<\/FixtureIDNumeric>/g)).toHaveLength(5);

  // ---- opened again: Shows, Open a show file
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: dl.suggestedFilename(), mimeType: 'application/octet-stream', buffer: bytes });
  await expect(shows).toBeHidden();
  await expect(page.locator('.toast')).toContainText('MVR: 5 lights, 1 truss');
  await expect.poll(async () => (await lights(page)).map((f) => f.name)).toEqual(before.map((f) => f.name));
  const after = await lights(page);
  after.forEach((f, i) => {
    const b = before[i];
    expect([f.universe, f.address, f.num, f.typeId]).toEqual([b.universe, b.address, b.num, b.typeId]);
    for (const k of ['x', 'y', 'z'] as const) expect(Math.abs(f.p3![k] - b.p3![k])).toBeLessThanOrEqual(0.001);
    dirs(f.rot!).forEach((v, j) => expect(Math.abs(v - dirs(b.rot!)[j])).toBeLessThan(1e-3));
  });
  const rig = await page.evaluate(() => (window as any).__luxdmx.show.settings.stage3d.rig);
  expect(rig).toEqual([{ id: 'truss1', kind: 'truss', a: { x: -3, y: 5, z: 1.25 }, b: { x: 3, y: 5, z: 1.25 } }]);
  // (a show of its own, next to the one it came from)
  await page.locator('.top .show').click();
  await expect(shows.locator('.card')).toHaveCount(2);
  await page.keyboard.press('Escape');

  // ---- Ctrl+K: Import MVR opens it as well
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), palette(page, 'import mvr')]);
  await chooser.setFiles({ name: 'Again.mvr', mimeType: 'application/octet-stream', buffer: bytes });
  await expect(page.locator('.top .show .name')).toContainText('Again');
  expect((await lights(page)).map((f) => f.address)).toEqual(before.map((f) => f.address));

  // ---- the plan as DXF, from Shows: a circle per light on LIGHTS, each labelled with its address
  await page.locator('.top .show').click();
  const [dx] = await Promise.all([page.waitForEvent('download'), shows.getByRole('button', { name: 'Plan as DXF' }).click()]);
  expect(dx.suggestedFilename()).toMatch(/-plan\.dxf$/);
  const lines = fs.readFileSync((await dx.path())!, 'utf8').split('\r\n');
  const count = (type: string, layer: string) => lines.filter((l, i) => l === type && lines[i - 1] === '0' && lines[i + 2] === layer).length;
  expect(count('CIRCLE', 'LIGHTS')).toBe(5);
  expect(count('TEXT', 'LIGHT_LABELS')).toBe(5);
  expect(count('LINE', 'TRUSS')).toBeGreaterThanOrEqual(4);
  expect(lines.some((l) => /PAR 1\s+2\.001$/.test(l))).toBe(true);
});
