// The 3D stage: it opens next to the 2D one, shows the lights as they are (beams for lit lights),
// a click selects a light, Hang / On the deck mount the selection, Aim points the selected moving
// heads at the spot clicked (measured on the wire), and the effect machines throw particles.
// The page offers a small hook in dev (window.__stage3d) for what can't be read off pixels.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, patch, selectAll, full, test, expect, demo, startTemplate, cues } from './helpers';
import { THEATRE } from '../src/stage3d/sceneSizes';

test.beforeEach(async () => { await resetFake(); });

const s3 = (page: Page) => page.evaluate(() => (window as any).__stage3d?.stats());
async function open3d(page: Page) {
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 30000 });
  await expect.poll(() => s3(page).then((s) => s?.fixtures ?? -1), { timeout: 30000 }).toBeGreaterThan(-1);
}

test('the 3D stage opens, draws the rig, and lit lights have beams', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 2, 0, 'Head');
  await patch(page, 'gen-drgb', 2, 0, 'PAR');
  await open3d(page);
  await expect.poll(() => s3(page).then((s) => s.fixtures)).toBe(4);
  expect((await s3(page)).beams).toBe(0);
  await selectAll(page); await full(page);
  await expect.poll(() => s3(page).then((s) => s.beams)).toBe(4);
  // back to 2D and in again: still there
  await page.locator('.stage-wrap').getByRole('button', { name: '2D' }).click();
  await expect(page.locator('.s3')).toHaveCount(0);
  await open3d(page);
});

test('a click selects a light; Hang and On the deck mount the selection', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await open3d(page);
  const xy = await page.evaluate(() => (window as any).__stage3d.screenOf((window as any).__luxdmx.show.fixtures[0].id));
  await page.mouse.click(xy.x, xy.y);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.selected.length)).toBe(1);
  await page.locator('.s3 .sel').getByRole('button', { name: 'On the deck' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].p3.y)).toBeCloseTo(1.2, 2);
  await page.locator('.s3 .sel').getByRole('button', { name: 'Hang' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].p3.y)).toBeGreaterThan(6);
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].p3?.y)).toBeCloseTo(1.2, 2);
});

// R54-2: a view button moves the camera between two frames; a click before the next frame lands on
// what's on the screen (the camera as last drawn), not on a camera half way to the new view
test('a click right after a view button, before the next frame, picks the light on screen', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await open3d(page);
  const id = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].id as string);
  const n0 = (await s3(page)).drawn;
  await expect.poll(() => s3(page).then((s) => s.drawn), { timeout: 20_000 }).toBeGreaterThan(n0 + 2);
  const got = await page.evaluate((lid) => {
    const h = (window as any).__stage3d, xy = h.screenOf(lid), cam0 = JSON.stringify(h.cam());
    const side = [...document.querySelectorAll<HTMLButtonElement>('.s3 [role=group][aria-label=Camera] button')].find((b) => b.textContent === 'Side')!;
    side.click();                                         // (the camera moves now, the frame comes later)
    const canvas = document.querySelector('.s3 canvas')!, at = { clientX: xy.x, clientY: xy.y, button: 0, bubbles: true, pointerId: 1 };
    canvas.dispatchEvent(new PointerEvent('pointerdown', at));
    canvas.dispatchEvent(new PointerEvent('pointerup', at));
    return { light: h.lastClick()?.light, moved: JSON.stringify(h.cam()) !== cam0 };
  }, id);
  expect(got.moved).toBe(true);
  expect(got.light).toBe(id);
  // and once the new view is drawn, the light is clicked where it shows now
  const n1 = (await s3(page)).drawn;
  await expect.poll(() => s3(page).then((s) => s.drawn)).toBeGreaterThan(n1 + 2);
  await page.evaluate(() => (window as any).__luxdmx.selectNone());
  const xy = await page.evaluate((lid) => (window as any).__stage3d.screenOf(lid), id);
  await page.mouse.click(xy.x, xy.y);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.selected)).toEqual([id]);
});

test('Aim: the selected moving heads point at the spot clicked, on the wire', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 2, 0, 'Head');
  await open3d(page);
  await selectAll(page);
  const before = await channels(0, 2);
  await page.locator('.s3').getByRole('button', { name: 'Aim' }).click();
  const xy = await page.evaluate(() => (window as any).__stage3d.screenOfPoint({ x: 3, y: 1.2, z: 1 }));
  await page.mouse.click(xy.x, xy.y);
  await expect(page.locator('.toast')).toContainText('pointed there');
  await expect.poll(() => channels(0, 2)).not.toEqual(before);
  // they were dark: said, and on at half on stage (full only while blind)
  const live = await page.evaluate(() => (window as any).__luxdmx.output === 'live');
  await expect(page.locator('.toast')).toContainText(`2 of them were dark: on at ${live ? 'half' : 'full'}`);
  expect(await page.evaluate(() => Object.values((window as any).__luxdmx.programmer).map((v: any) => v.intensity))).toEqual(live ? [0.5, 0.5] : [1, 1]);
  // the beam really goes there: the hook says where each head's beam meets the deck
  const miss = await page.evaluate(() => (window as any).__stage3d.aimError({ x: 3, y: 1.2, z: 1 }));
  expect(miss).toBeLessThan(0.15);
});

test('effect machines: a confetti cannon fires once per rise, sparks run while up', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-confetti', 1, 0, 'Confetti');
  await patch(page, 'gen-sparks', 1, 0, 'Sparks');
  await open3d(page);
  expect((await s3(page)).particles).toBe(0);
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (const f of a.show.fixtures) a.programmer[f.id] = f.name.startsWith('Confetti') ? { confetti: 1 } : { sparks: 1 }; });
  await expect.poll(() => s3(page).then((s) => s.particles), { timeout: 8000 }).toBeGreaterThan(500);
  // on the wire too: the cannon's channel and the sparks' height
  // the machines are safe until armed: 0 on the wire, the 3D stage shows them all the same
  await page.waitForTimeout(500);
  expect(await channels(0, 2)).toEqual([0, 0]);
  await page.evaluate(() => (window as any).__luxdmx.armMachines(true));
  // (they were on before arming: they wait until they have been off, then fire)
  await page.waitForTimeout(400);
  expect(await channels(0, 2)).toEqual([0, 0]);
  const set = (v: number) => page.evaluate((v) => { const a = (window as any).__luxdmx; for (const f of a.show.fixtures) a.programmer[f.id] = f.name.startsWith('Confetti') ? { confetti: v } : { sparks: v }; }, v);
  await set(0); await page.waitForTimeout(200); await set(1);
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
});

test('a fog machine blasts towards the band: thousands of puffs, travelling upstage from the nozzle', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-fog', 1, 0, 'Fog');
  // down at the front, right of centre (where the plan puts a machine): its own place in 3D faces the band
  await page.evaluate(() => { const f = (window as any).__luxdmx.show.fixtures[0]; f.x = 0.72; f.y = 0.96; delete f.p3; delete f.rot; });
  await open3d(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer[a.show.fixtures[0].id] = { fog: 1 }; });
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  // 390 puffs a second at full (by the clock: a slow software renderer gets as many),
  // and the cloud moves off the nozzle towards the drum riser
  await expect.poll(() => s3(page).then((s) => s.fog.count), { timeout: 15000 }).toBeGreaterThan(800);
  const fog = await page.evaluate(() => (window as any).__stage3d.stats().fog);
  expect(fog.z).toBeLessThan(3.2);                                       // the machine is at z 4.1, the band at -1.6
  expect(fog.x).toBeLessThan(2.6);                                       // and it heads in, towards the middle
});

test('fog rolls back out towards the audience, fills the room, and is gone about half a minute after the machine stops', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await patch(page, 'gen-fog', 1, 0, 'Fog');
  await page.evaluate(() => { const f = (window as any).__luxdmx.show.fixtures[0]; f.x = 0.72; f.y = 0.96; delete f.p3; delete f.rot; });
  await open3d(page);
  type Fog = { count: number; room: number; x: number; z: number };
  const fog = (): Promise<Fog> => page.evaluate(() => (window as any).__stage3d.stats().fog);
  const set = (v: number) => page.evaluate((v) => { const a = (window as any).__luxdmx; a.programmer[a.show.fixtures[0].id] = { fog: v }; }, v);
  // a 3 s burst
  await set(1);
  await expect.poll(() => fog().then((f) => f.count), { timeout: 15000 }).toBeGreaterThan(300);
  await page.waitForTimeout(3000);
  await set(0);
  const stopped = Date.now();
  // the jet has gone (it lasts a second or so): what's left is the cloud, carried up near the band
  await expect.poll(() => fog().then((f) => f.count), { timeout: 10000 }).toBeLessThan(400);
  await page.waitForTimeout(1500);
  const landed = await fog();
  expect(landed.z).toBeLessThan(1.5);
  // it spreads and drifts back out over the stage towards the audience, and the room gets foggy
  await expect.poll(() => fog().then((f) => f.z), { timeout: 40000 }).toBeGreaterThan(landed.z + 1.2);
  expect((await fog()).room).toBeGreaterThan(0.03);
  // and it's gone: nothing left, the room clear again, within 40 s of the stop (by the 3D stage's clock)
  await expect.poll(() => fog().then((f) => f.count), { timeout: 60000, intervals: [1000] }).toBe(0);
  expect((await fog()).room).toBe(0);
  expect(Date.now() - stopped).toBeGreaterThan(25000);                  // (not popped away early)
});

test('the picture stays finite while the big demo plays: no NaN, nothing past the half-float buffers', async ({ page }) => {
  // (a NaN or an overflow there is what the bloom smears into big black blocks)
  test.setTimeout(120_000);
  await openConnected(page);
  await demo(page);
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 30000 });
  // (the demo starts with its intro before the song: from the song's start here)
  await page.evaluate(() => (window as any).__luxdmx.timeline.seek(0));
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.position), { timeout: 15000 }).toBeGreaterThan(2);
  for (const v of ['front', 'foh', 'side', 'top', 'band', 'front']) {
    const h = await page.evaluate((v) => { const S = (window as any).__stage3d; S.internals.view(v); return S.hdr(200); }, v);
    expect(h, v).toMatchObject({ nan: 0, over: 0 });
    expect(h.max, `${v}: the picture was read (not all zeros)`).toBeGreaterThan(0.01);
    await page.waitForTimeout(700);
  }
});

test('Calibrate: the real head points at a spot, a click there sets its offsets, and the model agrees', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 1, 0, 'Head');
  await open3d(page);
  await selectAll(page);
  // "the real head" points somewhere the model doesn't expect (the pad set by hand)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer[a.show.fixtures[0].id] = { intensity: 1, pan: 0.42, tilt: 0.71 }; });
  await page.locator('.s3').getByRole('button', { name: 'Calibrate' }).click();
  const spot = { x: -1.5, y: 1.2, z: 1.2 };
  const xy = await page.evaluate((p) => (window as any).__stage3d.screenOfPoint(p), spot);
  await page.mouse.click(xy.x, xy.y);
  await expect(page.locator('.toast')).toContainText('calibrated');
  const f = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0]);
  expect(Math.abs(f.panOffset ?? 0) + Math.abs(f.tiltOffset ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate((p) => (window as any).__stage3d.aimError(p), spot)).toBeLessThan(0.25);
});

test('a selection in 3D: one height for all, − / + turns each by a step, "mixed" when they differ', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 3, 0, 'PAR');
  await open3d(page);
  await selectAll(page);
  const panel = page.locator('.s3 .sel');
  const height = panel.getByLabel('Height m', { exact: true });
  await height.fill('5'); await height.press('Enter');
  const fx = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => f.p3 && [f.p3.y, f.rot.yaw]));
  await expect.poll(async () => (await fx()).map((v: number[]) => v[0])).toEqual([5, 5, 5]);
  const yaw0 = (await fx()).map((v: number[]) => v[1]);
  await panel.getByRole('button', { name: 'Turn ° more' }).click();
  expect((await fx()).map((v: number[]) => v[1])).toEqual(yaw0.map((y: number) => Math.round((y + 5) * 10) / 10));
  // the X of three lights in a row differs: the field says so
  await expect(panel.getByLabel('X m', { exact: true })).toHaveValue('');
  await expect(panel.getByLabel('X m', { exact: true })).toHaveAttribute('placeholder', 'mixed');
  await page.keyboard.press('Control+z');
  expect((await fx()).map((v: number[]) => v[1])).toEqual(yaw0);
});

test('Aim turns fixed lights to face the spot (their beams go there)', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 2, 0, 'PAR');
  await open3d(page);
  await selectAll(page);
  await page.locator('.s3').getByRole('button', { name: 'Aim' }).click();
  const spot = { x: 2, y: 1.2, z: 0.5 };
  const xy = await page.evaluate((p) => (window as any).__stage3d.screenOfPoint(p), spot);
  await page.mouse.click(xy.x, xy.y);
  await expect(page.locator('.toast')).toContainText('turned to face it');
  // each PAR's up (its beam) points from where it hangs to the spot
  const miss = await page.evaluate((p) => (window as any).__luxdmx.show.fixtures.map((f: any) => {
    const R = Math.PI / 180, y = f.rot.yaw * R, pt = f.rot.pitch * R;
    const d = { x: Math.sin(pt) * Math.sin(y), y: Math.cos(pt), z: Math.sin(pt) * Math.cos(y) }, k = (p.y - f.p3.y) / d.y;
    return Math.hypot(f.p3.x + d.x * k - p.x, f.p3.z + d.z * k - p.z);
  }), spot);
  for (const m of miss) expect(m).toBeLessThan(0.1);
});

test('your own venue: a .glb loads into the 3D stage, the built-in stage can go', async ({ page }) => {
  await openConnected(page);
  await open3d(page);
  await page.locator('.s3').getByRole('button', { name: 'Venue' }).click();
  // a tiny but real glTF binary: one triangle, 2000 units across (millimetres: scaled down)
  const json = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [3000, 2500, 0] }] });
  const jb = Buffer.from(json + ' '.repeat((4 - (json.length % 4)) % 4)), bin = Buffer.from(new Float32Array([0, 0, 0, 3000, 0, 0, 0, 2500, 0]).buffer);
  const glb = Buffer.concat([Buffer.from(new Uint32Array([0x46546c67, 2, 12 + 8 + jb.length + 8 + bin.length]).buffer), Buffer.from(new Uint32Array([jb.length, 0x4e4f534a]).buffer), jb, Buffer.from(new Uint32Array([bin.length, 0x004e4942]).buffer), bin]);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.s3 .venue').getByRole('button', { name: /Load a 3D model/ }).click();
  await (await chooser).setFiles({ name: 'hall.glb', mimeType: 'model/gltf-binary', buffer: glb });
  await expect(page.locator('.toast')).toContainText('"hall.glb" is in the 3D stage (scaled 0.001');
  const m = await page.evaluate(() => (window as any).__luxdmx.show.settings.stage3d.model);
  expect(m).toMatchObject({ name: 'hall.glb', scale: 0.001, y: 0 });
  await page.locator('.s3 .venue').getByLabel('The built-in stage').uncheck();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.stage3d.hideVenue)).toBe(true);
  // read once, and the world keeps it: Live and Program again show the same one, nothing read again
  // (each view read and uploaded its own copy, never freed). Removed, it goes back to the graphics chip.
  const model = () => page.evaluate(() => (window as any).__stage3d?.model?.());
  await expect.poll(async () => (await model())?.inScene, { timeout: 10000 }).toBe(true);
  const first = await model();
  expect(first.reads).toBe(1);
  const tabs = page.locator('.top .modes');
  for (const tab of ['Live', 'Program']) {
    await tabs.getByRole('tab', { name: tab }).click();
    if (tab === 'Live') {
      const eye = page.locator('.live').getByRole('button', { name: 'Show the stage' });
      if ((await eye.getAttribute('aria-pressed')) !== 'true') await eye.click();
    }
    await expect.poll(async () => (await model())?.inScene, { timeout: 30000, message: tab }).toBe(true);
    await page.waitForTimeout(500);
    expect(await model(), tab).toMatchObject({ reads: 1, id: first.id, inScene: true });
  }
  const before = (await model()).geometries;
  const s3 = page.locator('.s3:visible');
  const venueBtn = s3.getByRole('button', { name: 'Venue', exact: true });
  if ((await venueBtn.getAttribute('aria-expanded')) !== 'true') await venueBtn.click();
  await s3.locator('.venue').getByRole('button', { name: 'Remove it' }).click();
  await expect.poll(async () => (await model()).inScene, { timeout: 5000 }).toBe(false);
  expect((await model()).geometries).toBeLessThan(before);
});

test('a reload keeps the 3D view where it was, and the song playing on from where it would be', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await demo(page);
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 30000 });
  // (the demo starts with its intro before the song: from the song's start here)
  await page.evaluate(() => (window as any).__luxdmx.timeline.seek(0));
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.position), { timeout: 15000 }).toBeGreaterThan(2);
  // somewhere unusual: from the side, low down
  await page.evaluate(() => { const { camera, controls } = (window as any).__stage3d.internals; camera.position.set(-9, 2.5, 6); controls.target.set(1, 2, -1); controls.update(); controls.dispatchEvent({ type: 'change' }); });
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => (window as any).__luxdmx.timeline.position);
  await page.reload();
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 30000 });
  await expect.poll(() => page.evaluate(() => { const p = (window as any).__stage3d?.internals.camera.position; return p ? Math.hypot(p.x + 9, p.y - 2.5, p.z - 6) : 99; }), { timeout: 15000 }).toBeLessThan(0.3);
  // still playing, further on than before the reload (not back at 0:00)
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing), { timeout: 8000 }).toBe(true);
  expect(await page.evaluate(() => (window as any).__luxdmx.timeline.position)).toBeGreaterThan(before);
});

test('Aim at the theatre\'s cyc: the spot points there (not at the floor behind it), from the front and from FOH; Measure says "the cyc"', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await startTemplate(page, 'Theatre');
  await open3d(page);
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.venue().room), { timeout: 45000 }).toBe('theatre');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures.find((f: any) => f.name === 'Spot 2').id]; });
  const s3 = page.locator('.s3'), cam = s3.getByRole('group', { name: 'Camera' });
  for (const view of ['Front', 'FOH']) {
    await cam.getByRole('button', { name: view, exact: true }).click();
    await page.waitForTimeout(1500);
    await s3.getByRole('button', { name: 'Aim', exact: true }).click();
    const spot = { x: 1.5, y: 6, z: THEATRE.cycZ + 0.01 };                     // (on the cyc, a little off centre)
    const xy = await page.evaluate((p) => (window as any).__stage3d.screenOfPoint(p), spot);
    await page.mouse.click(xy.x, xy.y);
    await expect.poll(() => page.evaluate((p) => (window as any).__stage3d.aimError(p), spot), { timeout: 5000, message: view }).toBeLessThan(0.15);
    await page.evaluate(() => { const a = (window as any).__luxdmx, id = a.selected[0]; a.programmer[id] = { ...a.programmer[id], pan: 0.5, tilt: 0.5 }; });
  }
  // Measure: a point on the cyc is "the cyc"
  await s3.getByRole('button', { name: 'Select', exact: true }).click();
  const inRow = s3.locator('.tools').getByRole('button', { name: 'Measure', exact: true });
  if (await inRow.count()) await inRow.click();
  else { await s3.getByRole('button', { name: 'More', exact: true }).click(); await s3.getByRole('group', { name: 'More for the 3D stage' }).getByRole('button', { name: 'Measure', exact: true }).click(); }
  const c = await page.evaluate((z) => (window as any).__stage3d.screenOfPoint({ x: -3, y: 7, z }), THEATRE.cycZ + 0.01);
  await page.mouse.click(c.x, c.y);
  expect(await page.evaluate(() => (window as any).__stage3d.measure()?.a?.what)).toBe('the cyc');
});

test('Ctrl+Z in a light\'s Height field undoes the move (the light goes back), Ctrl+Shift+Z redoes it; while typing it\'s the field\'s own undo', async ({ page }) => {
  // (the 3D view in software drawing: under load every step took seconds, Select all 20 s, and the
  // whole test up to 2.5 minutes, R60-F1)
  test.setTimeout(240_000);
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await open3d(page);
  await selectAll(page);
  const h = page.locator('.s3 .sel').getByLabel('Height m', { exact: true });
  const y = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].p3?.y);
  const before = await y();
  await h.fill('5'); await h.press('Enter');
  await expect.poll(y).toBe(5);
  await h.press('Control+z');
  await expect.poll(y).toBe(before);
  await expect(h).not.toHaveValue('5');
  await h.press('Control+Shift+z');
  await expect.poll(y).toBe(5);
  await expect(h).toHaveValue('5');
  // (typing, not sent yet: the field's own undo, the show untouched)
  await h.fill('6');
  await h.press('Control+z');
  await expect(h).toHaveValue('5');
  expect(await y()).toBe(5);
  // (Ctrl+Z before the page had a moment after the commit: a busy page takes a key before a timer.
  // The field's committed number was only noted by a timer, so the key took it for one still being
  // typed and the show kept it, R60-F1)
  await page.evaluate(() => {
    const el = document.querySelector<HTMLInputElement>('.s3 .sel input[aria-label="Height m"]')!;
    el.value = '4';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
  });
  await expect.poll(y).toBe(5);
});

// a cue played into, as GO does (a jump by hand leaves the winches where they are)
const playInto = (page: Page, name: string) => page.evaluate((n) => { const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.cues.some((c: any) => c.name === n)); a.engine.jumpTo(l.id, l.cues.findIndex((c: any) => c.name === n)); }, name);
test('the theatre\'s machinery: on its own universe it moves with the show, live too; given to a box, live and safe it holds; in Blind it follows the show again', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await startTemplate(page, 'Theatre');
  await open3d(page);
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.venue()?.room), { timeout: 45000 }).toBe('theatre');
  const mach = () => page.evaluate(() => Object.fromEntries((window as any).__stage3d.machinery().map((m: any) => [m.name, +(m.at / m.travel).toFixed(2)])));
  await cues(page).filter({ hasText: 'Preset' }).first().dblclick();
  await expect.poll(async () => (await mach())['House curtain'], { timeout: 20000 }).toBe(0);
  // live: the template's machinery is on a universe of its own no box plays, nothing goes out to a
  // real motor, so the 3D stage shows the show: the curtain opens, the forest drop flies in
  expect(await page.evaluate(() => (window as any).__luxdmx.output)).toBe('live');
  // (played into, not jumped to: a jump by hand leaves the winches where they are)
  await playInto(page, 'Scene 1');
  // (the motors take their time: the curtain is part way a moment later, open in the end)
  await expect.poll(async () => (await mach())['House curtain'], { timeout: 4000 }).toBeGreaterThan(0.05);
  await expect.poll(async () => { const m = await mach(); return [m['House curtain'], m['Fly 1']]; }, { timeout: 25000 }).toEqual([1, 1]);
  // the curtain on a universe the box plays (a real motor on it): live and safe it holds where it is
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, f = a.show.fixtures.find((x: any) => x.name === 'House curtain');
    const end = Math.max(...a.show.fixtures.filter((x: any) => x.universe === 1).map((x: any) => x.address + a.modeOf(x.id).channels.length));
    a.checkpoint(); f.universe = 1; f.address = end; a.checkpoint();
  });
  await playInto(page, 'Preset');
  await page.waitForTimeout(2500);
  expect((await mach())['House curtain']).toBe(1);
  // Blind (working on the show without the room): the 3D stage shows what the show does again
  await page.locator('.top').getByRole('button', { name: 'On stage', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.output)).not.toBe('live');
  await expect.poll(async () => (await mach())['House curtain'], { timeout: 25000 }).toBe(0);
  await playInto(page, 'Night');
  await expect.poll(async () => { const m = await mach(); return [m['Fly 1'], m['Fly 3']]; }, { timeout: 25000 }).toEqual([0, 1]);
  const pics = await page.evaluate(() => (window as any).__stage3d.machinery().filter((m: any) => m.look === 'flybar').map((m: any) => m.picture));
  expect(pics).toEqual(['forest', 'castle', 'stars', 'city']);
});

// A show with nobody on stage (the Theatre, Church and Cinema templates): the world goes on from
// view to view as it is. Each view's stage used to think the band was still there: it built the
// room again on its first visit (half a second or more, the page stalled) and put the camera at
// the front. (Review 5, R5-B1)
test('nobody on stage: the next view takes the room as it is, the camera where it was', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await startTemplate(page, 'Theatre');
  await open3d(page);
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d?.venue?.()?.room), { timeout: 45000 }).toBe('theatre');
  await page.locator('.s3').getByRole('group', { name: 'Camera' }).getByRole('button', { name: 'FOH', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.flying()), { timeout: 10000 }).toBe(false);
  await page.waitForTimeout(800);
  const now = () => page.evaluate(() => { const s = (window as any).__stage3d; return s?.internals ? { group: s.venue().group, cam: s.internals.camera.position.toArray() as number[] } : null; });
  const before = (await now())!;
  for (const tab of ['Live', 'Timeline']) {
    await page.locator('.top .modes').getByRole('tab', { name: tab }).click();
    await expect.poll(async () => (await now())?.group, { timeout: 30000, message: tab }).toBeTruthy();
    await page.waitForTimeout(1500);
    const after = (await now())!;
    expect(after.group, tab).toBe(before.group);
    expect(Math.hypot(...after.cam.map((v, i) => v - before.cam[i])), tab).toBeLessThan(0.05);
  }
});

// R37-13: whether the graphics are drawn in software (fewer people in the crowd then) is read from
// the 3D stage's own WebGL context. A throwaway context only to ask took about a second on the main
// thread on exactly those machines (SwiftShader here, llvmpipe on an old laptop).
test('no WebGL context but the renderers\' own, and the stage still knows it draws in software', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext, w = window as any;
    w.__glOther = 0;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      // (three.js's WebGLRenderer, the 3D stage's and the fixture picture's, is the only one that should ask)
      if ((kind === 'webgl' || kind === 'webgl2') && !/WebGLRenderer/.test(new Error().stack ?? '')) w.__glOther++;
      return (real as any).call(this, kind, ...rest);
    } as typeof real;
  });
  await openConnected(page);
  await open3d(page);                           // (an empty show: the room and its crowd are built all the same)
  // (the headless shell draws with SwiftShader: software, said by the stage's own context)
  expect(await page.evaluate(async () => (await import('/src/perf/gpu.ts' as string)).softwareGL())).toBe(true);
  expect(await page.evaluate(() => (window as any).__glOther)).toBe(0);
});
