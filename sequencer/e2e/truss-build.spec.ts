// Building with your own truss on the 3D stage: its length from the standard F34 lengths (its middle
// kept, lights past a new end spread out on it), its height (what hangs on it goes along), turning it
// round its middle in Turn (the lights go round and turn with it, 15° steps, free with Shift), lights
// spread on it from the selection's "Hang on truss…" (the list names each by where it is and lights
// it up under the pointer) and again with "Spread them out", and Delete
// on a truss with lights on it asking whether they come down too (both answers, each one Undo).
// The turn goes through the gizmo's own grab, turn and let go (__stage3d.turnRig): dragging the ring
// in a software-drawn canvas is too fiddly to aim.
import type { Page } from '@playwright/test';
import { openConnected, patch, record, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
test.describe.configure({ timeout: 150_000 });

const rigNow = (page: Page) => page.evaluate(() => (window as any).__stage3d.rig());
const lights = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => ({ id: f.id, p3: f.p3, rot: f.rot })));
const undo = (page: Page) => page.evaluate(() => (window as any).__luxdmx.undo());

// patched heads, the 3D stage open, a truss added (selected) and the venue panel closed again
async function withTruss(page: Page, heads: number) {
  await openConnected(page);
  await patch(page, 'gen-mover16', heads, 0, 'H');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 45_000 }).toBe(true);
  const s3 = page.locator('.s3');
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  await s3.getByRole('group', { name: 'Your own truss' }).getByRole('button', { name: 'Add truss' }).click();
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  const t = (await rigNow(page)).pieces[0];
  return { s3, t, panel: s3.getByRole('group', { name: 'The selected truss' }) };
}
// the heads hung under the truss at these x (upside down, turned 0)
const hangAt = (page: Page, t: any, xs: number[]) => page.evaluate(({ t, xs }) => {
  const app = (window as any).__luxdmx;
  app.show.fixtures.forEach((f: any, i: number) => { if (i < xs.length) { f.p3 = { x: xs[i], y: t.a.y - 0.35, z: t.a.z }; f.rot = { yaw: 0, pitch: 0, roll: 180 }; } });
  app.markDirty(0);
}, { t, xs });
// (where it is on screen is asked again for each try: on a busy machine the camera can still be
// settling when the first click goes in, and that click hit nothing; the full run's flake at :162)
async function clickTruss(page: Page) {
  await expect(async () => {
    const at = await page.evaluate(() => (window as any).__stage3d.screenOfPiece('truss1'));
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => rigNow(page).then((r) => r.sel), { timeout: 4000 }).toBe('truss1');
  }).toPass({ timeout: 30000 });
}

test('length from the standard sizes, height, and turning it: the lights on it go along', async ({ page }) => {
  const { s3, t, panel } = await withTruss(page, 2);
  await hangAt(page, t, [-1, 1.2]);
  await clickTruss(page);
  await expect(panel).toContainText('2 lights on it');

  // 8 m: its middle stays, both heads are still on it and stay where they are
  const len = panel.getByLabel('Truss length');
  expect(await len.locator('option').allTextContents()).toEqual(['1 m', '1.5 m', '2 m', '2.5 m', '3 m', '4 m', '5 m', '6 m', '8 m', '10 m', '12 m']);
  await len.selectOption('8');
  await expect(panel).toContainText('Truss, 8.0 m');
  let p = (await rigNow(page)).pieces[0];
  expect([p.a.x, p.b.x, p.a.z]).toEqual([-4, 4, t.a.z]);
  expect((await lights(page)).map((l: any) => l.p3.x)).toEqual([-1, 1.2]);
  // 2 m: the head at 1.2 m would be past its end: both spread out on it, a quarter metre in
  await len.selectOption('2');
  await expect(panel).toContainText('Truss, 2.0 m');
  expect((await lights(page)).map((l: any) => l.p3.x)).toEqual([-0.75, 0.75]);
  await expect(panel).toContainText('2 lights on it');
  await len.selectOption('4');

  // Height: the bottom chord a metre higher, the heads go up with it
  const h = panel.getByLabel('Truss height (m)');
  await expect(h).toHaveValue(String(t.a.y));
  await h.fill(String(t.a.y + 1));
  await h.press('Tab');
  await expect.poll(() => rigNow(page).then((r) => r.pieces[0].a.y)).toBeCloseTo(t.a.y + 1, 2);
  for (const l of await lights(page)) expect(l.p3.y).toBeCloseTo(t.a.y + 1 - 0.35, 2);
  await expect(panel).toContainText('2 lights on it');

  // Turn: the gizmo is the one vertical ring on its middle
  await s3.getByRole('button', { name: 'Turn', exact: true }).click();
  await expect(panel).toContainText('Drag the ring to turn it');
  await expect.poll(() => page.evaluate(() => { const g = (window as any).__stage3d.internals.gizmo; return [g.mode, g.showX, g.showY, g.showZ, !!g.object]; })).toEqual(['rotate', false, true, false, true]);
  // 50° snaps to 45: the truss turns round its middle, the heads go round and turn as much
  expect(await page.evaluate(() => (window as any).__stage3d.turnRig('truss1', 50))).toBe(true);
  p = (await rigNow(page)).pieces[0];
  const ang = (q: any) => Math.atan2(-(q.b.z - q.a.z), q.b.x - q.a.x) * 180 / Math.PI;
  expect(ang(p)).toBeCloseTo(45, 0);
  expect((p.a.x + p.b.x) / 2).toBeCloseTo(0, 2); expect((p.a.z + p.b.z) / 2).toBeCloseTo(t.a.z, 2);
  expect(Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z)).toBeCloseTo(4, 1);
  let ls = await lights(page);
  expect(ls.map((l: any) => l.rot.yaw)).toEqual([45, 45]);
  expect(ls[1].p3.x).toBeCloseTo(0.75 * Math.SQRT1_2, 1); expect(ls[1].p3.z).toBeCloseTo(t.a.z - 0.75 * Math.SQRT1_2, 1);
  await expect(panel).toContainText('2 lights on it');
  // free (Shift held): 22.5° more, not snapped
  await page.evaluate(() => (window as any).__stage3d.turnRig('truss1', 22.5, true));
  expect(ang((await rigNow(page)).pieces[0])).toBeCloseTo(67.5, 0);
  expect((await lights(page)).map((l: any) => l.rot.yaw)).toEqual([67.5, 67.5]);
  // the heads' Stage and Audience positions were worked out again for where they are now (the toast);
  // Move with it takes that back (a step of its own: Undo brings them again), then one more Undo
  // takes the last turn back, aims and all
  await expect(page.getByText('Their beams stay on the same spots')).toBeVisible();
  await page.getByRole('button', { name: 'Move with it' }).click();
  expect(ang((await rigNow(page)).pieces[0])).toBeCloseTo(67.5, 0);
  await undo(page);
  expect(ang((await rigNow(page)).pieces[0])).toBeCloseTo(67.5, 0);
  await undo(page);
  await expect.poll(() => rigNow(page).then((r) => ang(r.pieces[0]))).toBeCloseTo(45, 0);
  ls = await lights(page);
  expect(ls.map((l: any) => l.rot.yaw)).toEqual([45, 45]);
});

test('lights spread on your truss from the selection, and spread out again from the truss', async ({ page }) => {
  const { s3, t, panel } = await withTruss(page, 3);
  // three heads standing on the floor in a row, one with a look recorded
  await page.evaluate(() => {
    const app = (window as any).__luxdmx;
    app.show.fixtures.forEach((f: any, i: number) => { f.p3 = { x: [-3, 0.5, 4][i], y: 0, z: 6 }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; });
    const f = app.show.fixtures[0];
    app.select(f.id, false); app.programmer = { [f.id]: { intensity: 1, pan: 0.42, tilt: 0.3 } };
  });
  await record(page);
  const look = () => page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures[0], v = a.show.cueLists[0]?.cues[0]?.values[f.id]; return [v?.pan, v?.tilt]; });
  const was = await look();
  await page.evaluate(() => { const app = (window as any).__luxdmx; app.programmer = {}; app.selectNone(); for (const f of app.show.fixtures) app.select(f.id, true); });
  const sel = s3.getByRole('group', { name: 'The selected lights' });
  // the list names each truss by where it is; the entry under the pointer lights its truss up in 3D
  await sel.getByRole('button', { name: 'Hang on truss…' }).click();
  const hang = sel.getByRole('group', { name: 'Hang on truss' });
  const front = await page.evaluate(() => (window as any).__stage3d.venue().deck.z1);
  await expect(hang.getByRole('button')).toHaveText([`Truss 1, 4 m, ${(front - t.a.z).toFixed(1)} m behind the front, ${t.a.y.toFixed(1)} m up`]);
  await hang.getByRole('button').first().hover();
  await expect.poll(() => rigNow(page).then((r) => r.lit)).toBe('truss1');
  await page.mouse.move(5, 5);
  await expect.poll(() => rigNow(page).then((r) => r.lit)).toBe(null);
  await hang.getByRole('button').first().click();
  // evenly along it, in their order, a quarter metre in from the ends, upside down under it
  await expect.poll(() => lights(page).then((l) => l.map((x: any) => x.p3.x))).toEqual([-1.75, 0, 1.75]);
  for (const l of await lights(page)) { expect(l.p3.y).toBeCloseTo(t.a.y - 0.35, 2); expect(l.p3.z).toBeCloseTo(t.a.z, 2); expect(l.rot.roll).toBe(180); }
  await expect(hang).toHaveCount(0);
  // the recorded look was worked out again (its beam on the same spot); Move with it puts it back,
  // Undo brings it again (still hung), one more Undo puts them back where they stood, look and all
  await expect(page.getByText('Their beams stay on the same spots')).toBeVisible();
  const kept = await look();
  expect(kept).not.toEqual(was);
  await page.getByRole('button', { name: 'Move with it' }).click();
  await expect.poll(look).toEqual(was);
  await undo(page);
  await expect.poll(look).toEqual(kept);
  expect((await lights(page)).map((x: any) => x.p3.x)).toEqual([-1.75, 0, 1.75]);
  await undo(page);
  await expect.poll(() => lights(page).then((l) => l.map((x: any) => x.p3.x))).toEqual([-3, 0.5, 4]);
  expect(await look()).toEqual(was);

  // two of them hung on it unevenly, the truss selected: Spread them out
  await page.evaluate(() => (window as any).__luxdmx.selectNone());
  await page.evaluate(({ t }) => {
    const app = (window as any).__luxdmx;
    app.show.fixtures.slice(0, 2).forEach((f: any, i: number) => { f.p3 = { x: [-0.6, 1.1][i], y: t.a.y - 0.35, z: t.a.z }; f.rot = { yaw: 0, pitch: 0, roll: 180 }; });
  }, { t });
  await clickTruss(page);
  await expect(panel).toContainText('2 lights on it');
  await panel.getByRole('button', { name: 'Spread them out' }).click();
  await expect.poll(() => lights(page).then((l) => l.slice(0, 2).map((x: any) => x.p3.x))).toEqual([-1.75, 1.75]);
  expect((await lights(page))[2].p3.x).toBe(4);
});

test('deleting a truss with lights on it asks: leave them there, or take them down too', async ({ page }) => {
  const { t, panel } = await withTruss(page, 3);
  await hangAt(page, t, [-1, 1]);
  // the two on it in a group and a cue, the third on the floor
  await page.evaluate(() => {
    const app = (window as any).__luxdmx, [a, b, c] = app.show.fixtures;
    c.p3 = { x: 0, y: 0, z: 6 };
    app.select(a.id, false); app.select(b.id, true); app.groupFromSelection('On the truss');
    app.programmer = { [a.id]: { intensity: 1 }, [b.id]: { intensity: 1 } };
  });
  await record(page);
  await page.evaluate(() => { const app = (window as any).__luxdmx; app.programmer = {}; app.selectNone(); });
  const ids = (await lights(page)).map((l: any) => l.id);
  const state = () => page.evaluate(() => { const app = (window as any).__luxdmx; return { fixtures: app.show.fixtures.length, groups: app.show.groups.map((g: any) => g.name), rig: (app.show.settings.stage3d?.rig ?? []).length, cue: Object.keys(app.show.cueLists[0]?.cues[0]?.values ?? {}).length }; });
  const before = await state();
  expect(before).toEqual({ fixtures: 3, groups: ['On the truss'], rig: 1, cue: 2 });

  // leave them: the truss goes, the lights stay where they hung
  await clickTruss(page);
  await expect(panel).toContainText('2 lights on it');
  await page.keyboard.press('Delete');
  let dlg = page.getByRole('dialog', { name: '2 lights hang on it' });
  await expect(dlg).toContainText('Take them down too, or leave them where they are?');
  await dlg.getByRole('button', { name: 'Leave them there' }).click();
  await expect.poll(state).toEqual({ ...before, rig: 0 });
  expect((await lights(page)).slice(0, 2).map((l: any) => l.p3.x)).toEqual([-1, 1]);
  await undo(page);
  await expect.poll(state).toEqual(before);

  // Cancel: nothing happens
  await clickTruss(page);
  await panel.getByRole('button', { name: 'Delete' }).click();
  dlg = page.getByRole('dialog', { name: '2 lights hang on it' });
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(dlg).toHaveCount(0);
  expect(await state()).toEqual(before);

  // take them down: the truss and the two lights go (out of the cue; their group, now empty, too)
  await page.keyboard.press('Delete');
  await page.getByRole('dialog', { name: '2 lights hang on it' }).getByRole('button', { name: 'Take them down' }).click();
  await expect.poll(state).toEqual({ fixtures: 1, groups: [], rig: 0, cue: 0 });
  expect((await lights(page)).map((l: any) => l.id)).toEqual([ids[2]]);
  await expect(page.getByText('Took the truss down with 2 lights')).toBeVisible();
  // one Undo brings it all back
  await undo(page);
  await expect.poll(state).toEqual(before);
  expect((await lights(page)).map((l: any) => l.id)).toEqual(ids);
});

// review 20: Hang / On the deck went for the hall's trusses and deck in any room: in your own stage
// without a riser or trusses of its own (what an MVR import makes) the lights went into mid-air.
// Now they go on your own pieces; with nothing to go on they stay, and a toast says why.
test('Hang in your own stage with no room truss: onto your own truss; none there, it says so', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 2, 0, 'H');
  await page.evaluate(() => {
    const app = (window as any).__luxdmx;
    app.show.settings.stage3d = { room: 'custom', size: { w: 8, d: 5, riser: false, trusses: 0 } };
    app.show.fixtures.forEach((f: any, i: number) => { f.p3 = { x: [-1, 1.5][i], y: 0, z: [0.5, 0][i] }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; });
    app.markDirty(0);
  });
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 45_000 }).toBe(true);
  const s3 = page.locator('.s3'), sel = s3.getByRole('group', { name: 'The selected lights' });
  const selectAll = () => page.evaluate(() => { const app = (window as any).__luxdmx; app.selectNone(); for (const f of app.show.fixtures) app.select(f.id, true); });
  await selectAll();
  // nothing to hang on, no deck: they stay, and it says why
  const was = await lights(page);
  await sel.getByRole('button', { name: 'Hang', exact: true }).click();
  await expect(page.getByText('No truss within 6 m to hang them on')).toBeVisible();
  expect(await lights(page)).toEqual(was);
  await sel.getByRole('button', { name: 'On the deck', exact: true }).click();
  await expect(page.getByText('No deck within 6 m to stand them on')).toBeVisible();
  expect(await lights(page)).toEqual(was);
  // your own truss: Hang puts them under it, where they are across the stage, upside down
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  await s3.getByRole('group', { name: 'Your own truss' }).getByRole('button', { name: 'Add truss' }).click();
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  const t = (await rigNow(page)).pieces[0];
  await selectAll();
  await sel.getByRole('button', { name: 'Hang', exact: true }).click();
  await expect.poll(() => lights(page).then((l) => l.map((x: any) => x.p3.x))).toEqual([-1, 1.5]);
  for (const l of await lights(page)) { expect(l.p3.y).toBeCloseTo(t.a.y - 0.35, 2); expect(l.p3.z).toBeCloseTo(t.a.z, 2); expect(l.rot.roll).toBe(180); }
  // In front: on the floor just past the front of the stage's area (no deck: the plan's front)
  const front = await page.evaluate(() => { const s = (window as any).__luxdmx.show.settings.stage3d.size; return s.d / 2; });
  await sel.getByRole('button', { name: 'In front', exact: true }).click();
  await expect.poll(() => lights(page).then((l) => l.map((x: any) => x.p3.y))).toEqual([0, 0]);
  for (const l of await lights(page)) expect(l.p3.z).toBeGreaterThan(front);
  // the truss has nothing under it: the panel says so (and the costs count hoists for it)
  await clickTruss(page);
  await expect(s3.getByRole('group', { name: 'The selected truss' })).toContainText('nothing holds it up');
});

