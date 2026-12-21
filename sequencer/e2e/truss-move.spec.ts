// Your own truss on the 3D stage: added from the Venue panel, clicked to select it, moved with a
// head hanging on it (the head goes along, its recorded look is worked out again so the beam stays
// on its spot; "Move with it" lets the beam go along; the move is one undo step, aims and all),
// and taken away with Delete (the head on it: it asks, and the head is left there). The move goes through the gizmo's own grab, move and let go
// (__stage3d.moveRig): dragging the arrows in a software-drawn canvas is too fiddly to aim.
import type { Page } from '@playwright/test';
import { openConnected, patch, record, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
test.describe.configure({ timeout: 150_000 });

const rigNow = (page: Page) => page.evaluate(() => (window as any).__stage3d.rig());
const head = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures[0], v = a.show.cueLists[0]?.cues[0]?.values[f.id]; return { p3: f.p3, pan: v?.pan, tilt: v?.tilt }; });

test('add a truss, hang a head on it, move it: the head goes along and its beam stays on the spot', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'H');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 45_000 });
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 30_000 }).toBe(true);
  const s3 = page.locator('.s3');

  // Venue → Add truss: a 4 m truss over the middle of the stage, selected
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  await s3.getByRole('group', { name: 'Your own truss' }).getByRole('button', { name: 'Add truss' }).click();
  const r0 = await rigNow(page);
  expect(r0.pieces).toHaveLength(1);
  expect(r0.sel).toBe('truss1');
  expect(r0.drawn).toBe(1);
  const t = r0.pieces[0];
  expect(Math.hypot(t.b.x - t.a.x, t.b.z - t.a.z)).toBeCloseTo(4, 3);
  const panel = s3.getByRole('group', { name: 'The selected truss' });
  await expect(panel).toContainText('Truss, 4.0 m');
  await expect(panel).toContainText('nothing on it');
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  expect(JSON.parse(await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.settings.stage3d.rig)))).toEqual(r0.pieces);

  // hang the head on it (1.4 m from its middle) and record a look pointing it somewhere
  await page.evaluate(({ a }) => {
    const app = (window as any).__luxdmx, f = app.show.fixtures[0];
    f.p3 = { x: 1.4, y: a.y - 0.35, z: a.z }; f.rot = { yaw: 0, pitch: 0, roll: 180 };
    app.select(f.id, false); app.programmer = { [f.id]: { intensity: 1, pan: 0.42, tilt: 0.3 } };
  }, { a: t.a });
  await record(page);
  await page.evaluate(() => { (window as any).__luxdmx.programmer = {}; });
  const before = await head(page);
  expect(before.pan).toBe(0.42);

  // a click on the truss selects it (and lets go of the head); it knows the head hangs on it
  const at = await page.evaluate(() => (window as any).__stage3d.screenOfPiece('truss1'));
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => rigNow(page).then((r) => r.sel)).toBe('truss1');
  expect(await page.evaluate(() => (window as any).__luxdmx.selected.length)).toBe(0);
  await expect(panel).toContainText('1 light on it');

  // move it 2 m across, 1.5 m towards the audience and half a metre up
  expect(await page.evaluate(() => (window as any).__stage3d.moveRig('truss1', { x: 2, y: 0.5, z: 1.5 }))).toBe(true);
  const moved = (await rigNow(page)).pieces[0];
  expect(moved.a.x).toBeCloseTo(t.a.x + 2, 2); expect(moved.a.y).toBeCloseTo(t.a.y + 0.5, 2); expect(moved.b.z).toBeCloseTo(t.b.z + 1.5, 2);
  const after = await head(page);
  expect(after.p3.x).toBeCloseTo(3.4, 2); expect(after.p3.y).toBeCloseTo(t.a.y + 0.15, 2); expect(after.p3.z).toBeCloseTo(t.a.z + 1.5, 2);
  // the beam stays on its spot: the look's pan and tilt were worked out again
  await expect(page.getByText('Its beam stays on the same spots')).toBeVisible();
  expect([after.pan, after.tilt]).not.toEqual([before.pan, before.tilt]);
  await expect(panel).toContainText('1 light on it');          // (it went along: still on it)

  // "Move with it": the look as it was, the truss and the head stay where they went
  await page.getByRole('button', { name: 'Move with it' }).click();
  await expect.poll(() => head(page).then((h) => [h.pan, h.tilt])).toEqual([before.pan, before.tilt]);
  expect((await head(page)).p3.x).toBeCloseTo(3.4, 2);
  // "Move with it" is a step of its own: one Undo brings the kept look back, the truss stays moved
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => head(page).then((h) => [h.pan, h.tilt])).toEqual([after.pan, after.tilt]);
  expect((await head(page)).p3.x).toBeCloseTo(3.4, 2);
  // and the move was one undo step: the next Undo and the truss, the head and its look are back
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => rigNow(page).then((r) => r.pieces[0]?.a.x)).toBeCloseTo(t.a.x, 2);
  expect((await head(page)).p3.x).toBeCloseTo(1.4, 2);
  expect([(await head(page)).pan, (await head(page)).tilt]).toEqual([before.pan, before.tilt]);

  // Delete takes the selected truss away
  const at2 = await page.evaluate(() => (window as any).__stage3d.screenOfPiece('truss1'));
  await page.mouse.click(at2.x, at2.y);
  await expect.poll(() => rigNow(page).then((r) => r.sel)).toBe('truss1');
  // (the head hangs on it: it asks first; left there, the head stays where it hung)
  await page.keyboard.press('Delete');
  await page.getByRole('dialog', { name: '1 light hangs on it' }).getByRole('button', { name: 'Leave it there' }).click();
  await expect.poll(() => rigNow(page).then((r) => r.pieces.length)).toBe(0);
  expect((await head(page)).p3.x).toBeCloseTo(1.4, 2);
  expect((await rigNow(page)).drawn).toBe(0);
  await expect(panel).toHaveCount(0);
});

test('a light let go near your truss hangs on it; a tower goes under the truss\'s end', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'H');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 45_000 }).toBe(true);
  const s3 = page.locator('.s3');
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  const own = s3.getByRole('group', { name: 'Your own truss' });
  await own.getByRole('button', { name: 'Add truss' }).click();
  await s3.getByRole('group', { name: 'The selected truss' }).getByRole('button', { name: 'Tower under it' }).click();
  const r = await rigNow(page);
  expect(r.pieces.map((p: any) => p.kind)).toEqual(['truss', 'tower']);
  const t = r.pieces[0], w = r.pieces[1];
  expect([w.at.x, w.at.z]).toEqual([t.a.x, t.a.z]);
  expect(w.h).toBeCloseTo(t.a.y + 0.3, 2);
  await expect(own).toContainText('2 pieces');
  // the head, moved with the light gizmo to just under the truss and let go: it hangs on it
  // (Move, then the gizmo's drag as the arrows do it: dragging-changed on, the proxy moved, off)
  await page.evaluate(({ a }) => {
    const app = (window as any).__luxdmx, f = app.show.fixtures[0];
    f.p3 = { x: 0.8, y: a.y - 0.6, z: a.z + 0.2 }; f.rot = { yaw: 0, pitch: 0, roll: 0 };
  }, { a: t.a });
  await s3.getByRole('button', { name: 'Move', exact: true }).click();
  await page.evaluate(() => (window as any).__luxdmx.select((window as any).__luxdmx.show.fixtures[0].id, false));
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = (window as any).__stage3d, g = s.internals.gizmo;
    g.dragging = true; g.dispatchEvent({ type: 'dragging-changed', value: true });
    g.object.position.y += 0.1; g.dispatchEvent({ type: 'objectChange' });
    g.dragging = false; g.dispatchEvent({ type: 'dragging-changed', value: false });
  });
  const p = await page.evaluate(() => { const f = (window as any).__luxdmx.show.fixtures[0]; return { p3: f.p3, roll: f.rot.roll }; });
  expect(p.p3.y).toBeCloseTo(t.a.y - 0.35, 2);
  expect(p.p3.z).toBeCloseTo(t.a.z, 2);
  expect(p.roll).toBe(180);                                     // (a head on a truss hangs)
});

// R20-10: a PAR on the truss has no pan and tilt: moving the truss turns the PAR itself so its beam
// lands where it did; "Move with it" puts its turn back, one Undo the move and the turn together
test('a PAR on your truss: the truss moved, the PAR turns to keep its spot; Move with it and Undo put the turn back', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'P');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 45_000 }).toBe(true);
  const s3 = page.locator('.s3');
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  await s3.getByRole('group', { name: 'Your own truss' }).getByRole('button', { name: 'Add truss' }).click();
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  const t = (await rigNow(page)).pieces[0];
  // hung on it, pointing down and a bit forward at the deck
  await page.evaluate(({ a }) => {
    const app = (window as any).__luxdmx, f = app.show.fixtures[0];
    f.p3 = { x: 1, y: a.y - 0.35, z: a.z }; f.rot = { yaw: 0, pitch: 150, roll: 0 };
    app.checkpoint();
  }, { a: t.a });
  const par = () => page.evaluate(async () => {
    const app = (window as any).__luxdmx, f = app.show.fixtures[0], g = await import('/src/stage3d/geometry.ts'), k = await import('/src/model/keepAim.ts');
    // (where its beam comes down on the deck or the floor)
    const s3 = app.show.settings.stage3d, spot = k.landing(f.p3, g.toWorld({ x: 0, y: 1, z: 0 }, f.rot), { room: g.roomFor(s3), pieces: s3?.rig });
    return { p3: f.p3, rot: f.rot, kind: app.kinds[f.id], spot };
  });
  const before = await par();
  expect(before.kind).toBe('par');
  expect(await page.evaluate(() => (window as any).__stage3d.moveRig('truss1', { x: 2, y: 0, z: 1 }))).toBe(true);
  await expect(page.getByText('1 PAR turned to keep its spot')).toBeVisible();
  const after = await par();
  expect(after.p3.x).toBeCloseTo(3, 2);
  expect(after.rot).not.toEqual(before.rot);
  // (the beam's spot on the deck: where it was)
  expect(before.spot).toBeTruthy();
  expect(Math.hypot(after.spot.x - before.spot.x, after.spot.y - before.spot.y, after.spot.z - before.spot.z)).toBeLessThan(0.03);
  // "Move with it": its turn as it was, the PAR stays where the truss took it
  await page.getByRole('button', { name: 'Move with it' }).click();
  await expect.poll(() => par().then((p) => p.rot)).toEqual(before.rot);
  expect((await par()).p3.x).toBeCloseTo(3, 2);
  // Undo: "Move with it" taken back (turned again, still moved); again: the move back
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => par().then((p) => p.rot)).toEqual(after.rot);
  expect((await par()).p3.x).toBeCloseTo(3, 2);
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => par().then((p) => p.p3.x)).toBeCloseTo(1, 2);
  expect((await par()).rot).toEqual(before.rot);
  // again, and Ctrl+Z this time: the move and the turn back in one step
  expect(await page.evaluate(() => (window as any).__stage3d.moveRig('truss1', { x: 2, y: 0, z: 1 }))).toBe(true);
  await expect.poll(() => par().then((p) => JSON.stringify(p.rot))).not.toBe(JSON.stringify(before.rot));
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => par().then((p) => p.p3.x)).toBeCloseTo(1, 2);
  expect((await par()).rot).toEqual(before.rot);
});
