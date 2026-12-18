// Set up lights: from "it's patched" to "they all do the same". Two moving heads that really hang
// somewhere else than the show thinks (made up here: moved, with offsets) go through every step on the
// fake box: the one asked about blinks, a head that turns the other way round is put right, steered
// onto two and three marks through Pan % and Tilt % (what a person does by eye), and the show then
// points them where the real ones point; a mark or a head put right later, and the presets follow.
import type { Page } from '@playwright/test';
import { openConnected, patch, channels, resetFake, tab, test, expect } from './helpers';
import { aimAt, beamDir, pivotOf, roomOf, type Optics, type Rot, type V3 } from '../src/stage3d/geometry';
import { calMarks, placeOf } from '../src/model/fixtureSetup';

test.beforeEach(async () => { await resetFake(); });

const show = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__luxdmx.show)));
const O: Optics = { panDeg: 540, tiltDeg: 270, panOffset: 0, tiltOffset: 0, invertPan: false, invertTilt: false };
interface Truth { p: V3; rot: Rot; panOffset: number; tiltOffset: number; panDeg?: number }
const room = roomOf(undefined), marks = calMarks(room);
const opt = (t: Truth): Optics => ({ ...O, panDeg: t.panDeg ?? 540, panOffset: t.panOffset, tiltOffset: t.tiltOffset });
const real = (t: Truth, m: V3) => aimAt(t.p, t.rot, m, opt(t))!;
// how far from a spot the real head's beam goes by with these values
function miss(t: Truth, v: { pan: number; tilt: number }, at: V3) {
  const d = beamDir(v.pan, v.tilt, t.rot, opt(t)), p = pivotOf(t.p, t.rot), to = { x: at.x - p.x, y: at.y - p.y, z: at.z - p.z }, k = to.x * d.x + to.y * d.y + to.z * d.z;
  return k < 0 ? 99 : Math.hypot(to.x - d.x * k, to.y - d.y * k, to.z - d.z * k);
}
async function open(page: Page, name: string, item: string) {
  await tab(page, 'Fixtures');
  await page.locator(`.fl li[data-fixture="${name}"]`).click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: item }).click();
}
const heads = async (page: Page, shift: (i: number) => Partial<Truth> = () => ({})) =>
  (await show(page)).fixtures.map((f: any, i: number): Truth => { const s = placeOf(f, 'mover', room);
    return { p: { x: s.p.x + (i ? -0.4 : 0.4), y: s.p.y - 0.35, z: s.p.z + 0.2 }, rot: { ...s.rot, pitch: s.rot.pitch + 1 }, panOffset: 9, tiltOffset: -2, ...shift(i) }; });
async function steer(page: Page, v: { pan: number; tilt: number }) {
  const dlg = page.getByRole('dialog', { name: /^Set up/ });
  for (const k of ['pan', 'tilt'] as const) { const el = dlg.getByLabel(k === 'pan' ? 'Pan %' : 'Tilt %'); await el.fill((v[k] * 100).toFixed(5)); await el.press('Tab'); }
}
const sent = async (i: number) => { const c = await channels(0, 22), a = i * 11; return { pan: (c[a] * 256 + c[a + 1]) / 65535, tilt: (c[a + 2] * 256 + c[a + 3]) / 65535, dim: c[a + 5] }; };

test('added, set up: the one asked about blinks, the marks, and the show points them where the real ones point', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 2, 0, 'Head');
  const truth = await heads(page);
  await page.getByRole('button', { name: 'Set them up' }).click();
  const dlg = page.getByRole('dialog', { name: 'Set up 2 lights' });
  await expect(dlg.getByRole('tab')).toHaveCount(6);

  // 1: only the one asked about blinks; what to do when it doesn't
  await dlg.getByRole('button', { name: 'Blink it on the stage' }).click();
  // (the 3D picture starts up meanwhile: seconds without a graphics card)
  await expect.poll(async () => (await sent(0)).dim, { timeout: 15000 }).toBe(255);
  const seen = { on: 0, off: 0, other: 0 };
  for (let i = 0; i < 100 && (seen.on < 5 || seen.off < 5); i++) { const a = await sent(0), b = await sent(1); if (a.dim > 200) seen.on++; else seen.off++; if (b.dim) seen.other++; await page.waitForTimeout(100); }
  expect(seen.on).toBeGreaterThan(3); expect(seen.off).toBeGreaterThan(3); expect(seen.other).toBe(0);
  await dlg.getByRole('button', { name: "No, it's dark" }).click();
  await expect(dlg).toContainText('Head 1 has to be set to 1');
  await dlg.getByRole('button', { name: 'Yes, next one' }).click();
  await expect(dlg.getByRole('heading', { name: 'Is Head 2 blinking?' })).toBeVisible();
  await dlg.getByRole('button', { name: 'Yes', exact: true }).click();

  // 2: how they hang, both at once
  await dlg.getByRole('button', { name: 'Standing' }).click();
  expect((await show(page)).fixtures.map((f: any) => f.rot.roll)).toEqual([0, 0]);
  await dlg.getByRole('button', { name: 'Hung', exact: true }).click();
  expect((await show(page)).fixtures.map((f: any) => Math.abs(f.rot.roll))).toEqual([180, 180]);
  for (const t of truth) t.rot = { yaw: 0, pitch: 1, roll: 180 };
  const now = (await show(page)).fixtures.map((f: any) => placeOf(f, 'mover', room).p);
  truth.forEach((t, i) => (t.p = { x: now[i].x + (i ? -0.4 : 0.4), y: now[i].y - 0.35, z: now[i].z + 0.2 }));

  // 3: they swing; nothing to put right here
  await dlg.getByRole('button', { name: 'Next: Which way they turn' }).click();
  await dlg.getByRole('button', { name: 'The same on all of them', exact: true }).click();
  const p0 = (await sent(0)).pan;
  await expect.poll(async () => Math.abs((await sent(0)).pan - p0), { timeout: 6000 }).toBeGreaterThan(0.05);
  // (an effect that runs doesn't move them meanwhile: checked on the marks)
  await dlg.getByRole('button', { name: 'The same on all of them, on to the marks' }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.effects.push({ id: 'fxc', name: 'Round', kind: 'circle', fixtures: a.show.fixtures.map((f: any) => f.id), params: {} }); a.engine.startEffect('fxc'); });

  // 4: a mark after the other, four each
  await dlg.getByText('Pan and tilt by number').click();
  for (const [n, mi] of [0, 3, 1, 2].entries()) {
    for (const i of [0, 1]) {
      const name = `Head ${i + 1}`;
      await expect(dlg.getByRole('heading', { name: `Push ${name}'s circle onto ${marks[mi].name}` })).toBeVisible();
      const v = real(truth[i], marks[mi].p);
      await steer(page, v);
      if (n === 0) {
        await expect.poll(async () => Math.abs((await sent(i)).pan - v.pan) * 65535, { timeout: 6000 }).toBeLessThan(2);
        expect((await sent(i)).dim).toBe(255);
        expect((await sent(1 - i)).dim).toBe(0);
        // (the circle runs and leaves it where it's steered)
        for (let k = 0; k < 5; k++) { await page.waitForTimeout(150); expect(Math.abs((await sent(i)).pan - v.pan) * 65535).toBeLessThan(2); }
      }
      await dlg.getByRole('button', { name: `It's on ${marks[mi].name}` }).click();
    }
    if (n === 0) await dlg.getByRole('button', { name: `4 ${marks[3].name}` }).click();
    if (n === 1) {
      const s = await show(page);
      for (const i of [0, 1]) expect(s.fixtures[i].lined.seen.fl).toBeTruthy();
      await dlg.getByRole('button', { name: `2 ${marks[1].name}` }).click();
    }
    if (n === 2) await dlg.getByRole('button', { name: `3 ${marks[2].name}` }).click();
  }
  await expect(dlg.getByRole('status').filter({ hasText: 'Done: all 2 hit any spot within' })).toBeVisible();

  // the marks as presets
  await dlg.getByRole('button', { name: 'Make position presets of the marks' }).click();
  let s = await show(page);
  const pre = (id: string) => s.presets.find((p: any) => p.mark === id);
  expect(marks.map((m) => pre(m.id)?.name)).toEqual(marks.map((m) => m.name));
  for (const i of [0, 1]) for (const m of marks) expect(miss(truth[i], pre(m.id).perFixture[s.fixtures[i].id], m.p), `Head ${i + 1} on ${m.name}`).toBeLessThan(0.15);

  // 6: together, on a spot nobody was steered to; on the wire both are there
  await dlg.getByRole('tab', { name: 'Try together' }).click();
  await dlg.getByRole('group', { name: 'All at a mark' }).getByRole('button', { name: marks[4].name }).click();
  for (const i of [0, 1]) await expect.poll(async () => miss(truth[i], await sent(i), marks[4].p), { timeout: 6000 }).toBeLessThan(0.15);
  // a click on the picture sends them there
  const svg = dlg.getByRole('img', { name: /The stage from above/ }), box = (await svg.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.33, box.y + box.height * 0.62);
  await expect.poll(async () => miss(truth[0], await sent(0), marks[4].p), { timeout: 6000 }).toBeGreaterThan(0.2);
  const was = (await sent(1)).pan;
  await dlg.getByRole('button', { name: 'Circle', exact: true }).click();
  await expect.poll(async () => Math.abs((await sent(1)).pan - was), { timeout: 6000 }).toBeGreaterThan(0.01);
  await page.evaluate(() => (window as any).__luxdmx.engine.stopEffect('fxc'));
  await dlg.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(async () => (await sent(0)).dim, { timeout: 6000 }).toBe(0);

  // one bumped in the afternoon: on one mark again it's right, and its presets follow
  truth[1] = { ...truth[1], panOffset: truth[1].panOffset + 12 };
  await page.locator('.fl li[data-fixture="Head 2"]').click();
  await open(page, 'Head 2', 'Set it up…');
  const one = page.getByRole('dialog', { name: 'Set up Head 2' });
  await one.getByRole('tab', { name: 'Point at marks' }).click();
  await one.getByRole('button', { name: 'Start Head 2 again' }).click();
  await one.getByText('Pan and tilt by number').click();
  for (const mi of [0, 3, 1, 2]) {
    await one.getByRole('group', { name: 'Mark' }).getByRole('button', { name: new RegExp(`^${mi + 1} `) }).click();
    await steer(page, real(truth[1], marks[mi].p));
    await one.getByRole('button', { name: `It's on ${marks[mi].name}` }).click();
  }
  s = await show(page);
  for (const m of marks) expect(miss(truth[1], pre(m.id).perFixture[s.fixtures[1].id], m.p)).toBeLessThan(0.15);
});

test('the circle is pushed in metres: arrows, keys and a drag on the picture; from the stage it is the other way round', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'Head');
  await open(page, 'Head', 'Set it up…');
  const dlg = page.getByRole('dialog', { name: 'Set up Head' });
  await dlg.getByRole('tab', { name: 'Point at marks' }).click();
  const pool = async () => dlg.locator('[data-pool="Head"]').evaluate((el) => { const b = (el as SVGGraphicsElement).getBBox(); return { x: b.x + b.width / 2, z: b.y + b.height / 2 }; });
  // (right from the step's tab: the arrow keys push the circle)
  const z = await pool();
  await page.keyboard.press('ArrowRight');
  await expect(dlg.getByRole('tab', { name: 'Point at marks' })).toHaveAttribute('aria-selected', 'true');
  expect((await pool()).x - z.x).toBeGreaterThan(0.1);
  await page.keyboard.press('ArrowLeft');
  const a = await pool();
  expect(Math.abs(a.x - marks[0].p.x)).toBeLessThan(0.25);           // (it starts where the show thinks the mark is; an oval's middle is a bit off the beam's)
  await dlg.getByLabel('Step', { exact: true }).selectOption({ label: '1 m' });
  await dlg.getByRole('button', { name: 'Right', exact: true }).click();
  const b = await pool();
  expect(Math.abs(b.x - a.x - 1)).toBeLessThan(0.15); expect(Math.abs(b.z - a.z)).toBeLessThan(0.2);
  await page.keyboard.press('ArrowUp');
  expect((await pool()).z - b.z).toBeLessThan(-0.85);
  await dlg.getByLabel('Looking from').selectOption({ label: 'from the stage' });
  await dlg.getByRole('button', { name: 'Right', exact: true }).click();
  expect((await pool()).x).toBeCloseTo(a.x, 0);
  // dragged
  const svg = dlg.getByRole('img', { name: /The stage from above/ }), box = (await svg.boundingBox())!, c = await pool();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 }); await page.mouse.up();
  expect((await pool()).x).toBeGreaterThan(c.x + 0.4);
});

test('a head that turns the other way round is tapped once; a moved mark and a moved head are put right later', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'Head');
  const [t] = await heads(page, () => ({ panDeg: -540 }));
  await open(page, 'Head', 'Set it up…');
  const dlg = page.getByRole('dialog', { name: 'Set up Head' });
  await dlg.getByRole('tab', { name: 'Which way they turn' }).click();
  await dlg.getByRole('button', { name: 'The same on all of them', exact: true }).click();
  await dlg.getByRole('group', { name: 'These go the other way' }).getByRole('button', { name: 'Head' }).click();
  expect((await show(page)).fixtures[0].panReversed).toBe(true);
  await dlg.getByRole('tab', { name: 'Point at marks' }).click();
  // the third mark's tape is really half a metre further in than the table says
  const tape = marks.map((m) => ({ ...m, p: { ...m.p } })); tape[1].p.x -= 0.5;
  await dlg.getByText('Pan and tilt by number').click();
  for (const mi of [0, 3, 1, 2]) { await dlg.getByRole('group', { name: 'Mark' }).getByRole('button', { name: new RegExp(`^${mi + 1} `) }).click(); await steer(page, real(t, tape[mi].p)); await dlg.getByRole('button', { name: `It's on ${marks[mi].name}` }).click(); }
  const fit = async () => { const s = await show(page), f = s.fixtures[0], v = aimAt(f.p3, f.rot, marks[4].p, { ...O, panDeg: f.panReversed ? -540 : 540, panOffset: f.panOffset ?? 0, tiltOffset: f.tiltOffset ?? 0 })!; return miss(t, v, marks[4].p); };
  const before = await fit();
  await dlg.getByRole('button', { name: 'Where the marks are…' }).click();
  await dlg.getByLabel('Mark 2 across').fill(String(tape[1].p.x)); await dlg.getByLabel('Mark 2 across').press('Tab');
  await expect.poll(fit).toBeLessThan(Math.min(0.08, before));
  await expect(dlg).toContainText(/4 marks, comes within about \d+ cm/);
  await page.keyboard.press('Escape');
  // moved in the show: it asks whether the real one moved too
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[0].p3.x += 0.5; a.checkpoint(); });
  await open(page, 'Head', 'Line up on marks…');
  await expect(dlg).toContainText('Head was moved in the show since it was lined up');
  await dlg.getByRole('button', { name: 'No, keep its marks' }).click();
  await expect.poll(fit).toBeLessThan(0.1);
});

test('what happens when it is not as it should be: turned round, hung already, the beam in the sky, undo, blackout', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 3, 0, 'Head');
  await page.getByRole('button', { name: 'Set up lights' }).click();
  const dlg = page.getByRole('dialog', { name: 'Set up 3 lights' });
  const before = await show(page);
  // hung already: pressing Hung changes nothing
  await dlg.getByRole('tab', { name: 'How they hang' }).click();
  await dlg.getByRole('button', { name: 'Hung', exact: true }).click();
  expect((await show(page)).fixtures).toEqual(before.fixtures);
  // some of them: the first two stand, the width of just them is asked for
  await dlg.getByRole('button', { name: 'First half' }).count().then((n) => expect(n).toBe(0));
  await dlg.getByRole('button', { name: 'Some of them…' }).click();
  await dlg.getByRole('button', { name: 'First half' }).click();
  await dlg.getByRole('button', { name: 'Standing' }).click();
  expect((await show(page)).fixtures.map((f: any) => f.rot?.roll ?? 180)).toEqual([0, 0, 180]);
  await expect(dlg.getByLabel('On', { exact: true })).toHaveValue('ground');
  // undone, and not further than where it was opened: the lights stay
  for (let i = 0; i < 6; i++) await page.keyboard.press('Control+z');
  await expect(page.getByText('That was everything changed in here')).toBeVisible();
  expect((await show(page)).fixtures.length).toBe(3);
  // one with its front to the back: two taps, a quarter each
  await dlg.getByRole('tab', { name: 'Which way they turn' }).click();
  const tap = dlg.getByRole('group', { name: 'Turn one by a quarter' }).getByRole('button', { name: /^Head 2/ });
  await tap.click(); await tap.click();
  await expect(tap).toContainText('to the back');
  // blackout is said, and ended from here
  await dlg.getByLabel('On the real lights').check();
  await page.evaluate(() => ((window as any).__luxdmx.blackout = true));
  await expect(dlg).toContainText('Blackout is on');
  await dlg.getByRole('button', { name: 'End it' }).click();
  await expect(dlg).not.toContainText('Blackout is on');
  // the beam up in the air isn't on a mark: asked once
  await dlg.getByRole('tab', { name: 'Point at marks' }).click();
  await dlg.getByText('Pan and tilt by number').click();
  await steer(page, { pan: 0.5, tilt: 0.99 });
  await dlg.getByRole('button', { name: `It's on ${marks[0].name}` }).click();
  await expect(dlg).toContainText("beam doesn't go down to");
  expect((await show(page)).fixtures.some((f: any) => f.lined)).toBe(false);
  // closed and opened again: where it was, the light that blinked ticked
  await dlg.getByRole('tab', { name: 'Light up' }).click();
  await dlg.getByRole('button', { name: 'Yes, next one' }).click();
  await dlg.getByRole('tab', { name: 'Beam size' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Set up lights' }).click();
  await expect(dlg.getByRole('tab', { name: 'Beam size' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  // with a light that wasn't in there: from the start, it's the new one's turn too
  await patch(page, 'gen-rgb', 1, 0, 'Par');
  await page.getByRole('button', { name: 'Set them up' }).or(page.getByRole('button', { name: 'Set it up' })).waitFor();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.map((f: any) => f.id); });
  await page.getByRole('button', { name: 'Set up lights' }).click();
  await expect(page.getByRole('dialog', { name: 'Set up 4 lights' }).getByRole('tab', { name: 'Light up' })).toHaveAttribute('aria-selected', 'true');
});

test('on a phone the picture stays in view while the circle is pushed, and every step opens at its top', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 4, 0, 'Head');
  await page.getByRole('button', { name: 'Set them up' }).click();
  await page.setViewportSize({ width: 375, height: 740 });
  const dlg = page.getByRole('dialog', { name: 'Set up 4 lights' });
  await dlg.getByRole('tab', { name: 'Point at marks' }).click();
  await dlg.getByRole('button', { name: "It's on Front left" }).scrollIntoViewIfNeeded();
  const b = (await dlg.getByRole('img', { name: /The stage from above/ }).boundingBox())!;
  expect(b.y).toBeGreaterThan(20); expect(b.y + b.height).toBeLessThan(400);
  // on its side: picture and steering pad next to each other, all of the pad to be seen
  await page.setViewportSize({ width: 740, height: 360 });
  const pad = dlg.getByRole('group', { name: 'Push the circle' });
  await pad.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const body = (await dlg.locator('.body').boundingBox())!, p = (await pad.boundingBox())!, pic = (await dlg.getByRole('img', { name: /The stage from above/ }).boundingBox())!;
  expect(p.y).toBeGreaterThanOrEqual(body.y); expect(p.y + p.height).toBeLessThanOrEqual(body.y + body.height);
  expect(p.x).toBeGreaterThanOrEqual(pic.x + pic.width); expect(pic.y).toBeGreaterThanOrEqual(body.y - 1);
  await page.setViewportSize({ width: 375, height: 740 });
  await dlg.getByRole('button', { name: /^Next/ }).click();
  expect(await dlg.locator('.body').evaluate((el) => el.scrollTop)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('the beam: both edges put on the cross, the circle in metres, by eye; for all of its type', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 2, 0, 'Head');
  await open(page, 'Head 1', 'Set up the 2 lights…');
  const dlg = page.getByRole('dialog', { name: 'Set up 2 lights' });
  await dlg.getByRole('tab', { name: 'Beam size' }).click();
  const deg = async () => (await show(page)).fixtures.map((f: any) => f.beamDeg?.[0]);
  await dlg.getByLabel('Step', { exact: true }).selectOption({ label: '20 cm' });
  for (let i = 0; i < 3; i++) await dlg.getByRole('button', { name: 'Left', exact: true }).click();
  await dlg.getByRole('button', { name: 'One edge is on it' }).click();
  for (let i = 0; i < 6; i++) await dlg.getByRole('button', { name: 'Right', exact: true }).click();
  await dlg.getByRole('button', { name: 'The other edge is on it' }).click();
  // (1.2 m across on the floor, from a truss: a handful of degrees, the same for both)
  const d = await deg();
  expect(d[0]).toBeGreaterThan(5); expect(d[0]).toBeLessThan(20); expect(d[1]).toBe(d[0]);
  await dlg.getByRole('radio', { name: 'How wide the circle is' }).click();
  await dlg.getByLabel('Circle in metres').fill('1'); await dlg.getByLabel('Distance in metres').fill('5'); await dlg.getByLabel('Distance in metres').press('Tab');
  await dlg.getByRole('button', { name: /That's 11\.4°/ }).click();
  expect(await deg()).toEqual([11.4, 11.4]);
  await dlg.getByRole('radio', { name: 'By eye' }).click();
  await dlg.getByLabel('Beam angle').fill('30');
  expect(await deg()).toEqual([30, 30]);
  await dlg.getByRole('button', { name: 'Back to its data sheet' }).click();
  expect(await deg()).toEqual([undefined, undefined]);
});

test('effects by the stage: a hung and a standing head go the same way; a show from before keeps its own', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 2, 0, 'Head');
  expect((await show(page)).settings.stageMoves).toBe(true);
  await open(page, 'Head 1', 'Set up the 2 lights…');
  const dlg = page.getByRole('dialog', { name: 'Set up 2 lights' });
  await dlg.getByRole('tab', { name: 'How they hang' }).click();
  await dlg.getByRole('button', { name: 'Only Head 1' }).click();
  await dlg.getByRole('button', { name: 'Standing' }).click();
  await dlg.getByRole('tab', { name: 'Try together' }).click();
  await dlg.getByLabel('On the real lights').check();
  await dlg.getByRole('button', { name: 'Side to side' }).click();
  const f = (await show(page)).fixtures, yaw = (i: number, v: { pan: number; tilt: number }) => { const d = beamDir(v.pan, v.tilt, placeOf(f[i], 'mover', room).rot, O); return Math.atan2(d.x, d.z) * 180 / Math.PI; };
  // (both frames of one look: the beams stay parallel all the way)
  const apart = async () => { let w = 0, span = 0; for (let k = 0; k < 20; k++) { const c = await channels(0, 22), g = (a: number) => ({ pan: (c[a] * 256 + c[a + 1]) / 65535, tilt: (c[a + 2] * 256 + c[a + 3]) / 65535 }); const a = yaw(0, g(0)), b = yaw(1, g(11)); w = Math.max(w, Math.abs(a - b)); span = Math.max(span, Math.abs(a)); await page.waitForTimeout(120); } return { w, span }; };
  await expect.poll(async () => (await channels(0, 22))[16], { timeout: 6000 }).toBe(255);
  const on = await apart();
  expect(on.span).toBeGreaterThan(8); expect(on.w).toBeLessThan(2);
  await dlg.getByRole('button', { name: 'Side to side' }).click();
  await dlg.getByLabel('Effects move every head the same way').uncheck();
  await dlg.getByRole('button', { name: 'Side to side' }).click();
  expect((await apart()).w).toBeGreaterThan(10);
});

test('a light whose profile has no pan and tilt (plain channels): find them, then it lines up like any head', async ({ page }) => {
  await openConnected(page);
  // a light the library doesn't know, as RDM patches it: "Channel 1" to "Channel 6", nothing named
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.addType({ id: 'rdm-1234-9', manufacturer: 'Maker 1234', model: 'Model 9', source: 'user', modes: [{ name: '6 channel', channels: [1, 2, 3, 4, 5, 6].map((i) => ({ name: `Channel ${i}`, attr: 'raw' })) }] });
    a.show.fixtures.push({ id: 'mx', name: 'Mystery', typeId: 'rdm-1234-9', mode: '6 channel', universe: 0, address: 1, x: 0.5, y: 0.3 });
    a.checkpoint();
  });
  await tab(page, 'Fixtures');
  await page.locator('.fl li[data-fixture="Mystery"]').click({ button: 'right' });
  await expect(page.locator('.ctx').getByRole('menuitem', { name: 'Line up on marks…' })).toHaveCount(0);
  await page.locator('.ctx').getByRole('menuitem', { name: 'Find pan and tilt…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Find pan and tilt: Mystery' });
  // trying a slider reaches the real light
  await dlg.getByLabel('Try channel 3').fill('200');
  await expect.poll(async () => (await channels(0, 6))[2]).toBe(200);
  const rows = dlg.getByRole('table', { name: 'Its channels' }).locator('tbody tr');
  await rows.nth(0).getByRole('button', { name: 'Pan' }).click();
  await rows.nth(2).getByRole('button', { name: 'Tilt' }).click();
  await dlg.getByLabel('Pan fine channel').selectOption('1');      // (channel 2)
  await rows.nth(3).getByRole('button', { name: 'Dimmer' }).click();
  await dlg.getByLabel('Pan range in degrees').fill('630');
  await dlg.getByRole('button', { name: 'Save and line it up on marks…' }).click();
  // it's a head now: Set up lights opens for it at the marks, and its type says so
  const su = page.getByRole('dialog', { name: 'Set up Mystery' });
  await expect(su.getByRole('tab', { name: 'Point at marks' })).toHaveAttribute('aria-selected', 'true');
  const t = await page.evaluate(() => { const a = (window as any).__luxdmx; const f = a.show.fixtures.find((x: any) => x.id === 'mx'); return JSON.parse(JSON.stringify(a.show.fixtureTypes.find((x: any) => x.id === f.typeId))); });
  expect(t.modes[0].channels.slice(0, 4).map((c: any) => [c.name, c.attr, !!c.fine])).toEqual([['Pan', 'pan', false], ['Pan fine', 'pan', true], ['Tilt', 'tilt', false], ['Dimmer', 'intensity', false]]);
  expect(t.physical).toEqual({ panDeg: 630, tiltDeg: 270 });
  // the try values were let go: home (128) on pan and tilt, from the light's own defaults
  await expect.poll(async () => { const c = await channels(0, 3); return [c[0], c[2]]; }).toEqual([128, 128]);
});

test('a head set up the other way round: the looks aimed by the app follow it, one aimed by hand stays', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'Head');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, id = a.show.fixtures[0].id, l = a.newList('Looks'), at = a.aimsNow()[id][1];
    const cue = (n: string, v: object) => ({ id: n, name: n, values: { [id]: { intensity: 1, ...v } }, fade: 0, advance: { mode: 'manual' } });
    l.cues.push(cue('ours', at), cue('theirs', { pan: 0.111, tilt: 0.222 })); a.checkpoint();
  });
  const now = () => page.evaluate(() => { const a = (window as any).__luxdmx, id = a.show.fixtures[0].id, c = a.show.cueLists.at(-1).cues; const p = (v: any) => [v.pan, v.tilt]; return { ours: p(c[0].values[id]), aim: p(a.aimsNow()[id][1]), theirs: p(c[1].values[id]) }; });
  const before = await now();
  await open(page, 'Head', 'Set it up…');
  const dlg = page.getByRole('dialog', { name: 'Set up Head' });
  await dlg.getByRole('tab', { name: 'Which way they turn' }).click();
  await dlg.getByRole('group', { name: 'Turn one by a quarter' }).getByRole('button').click();
  await expect.poll(async () => (await now()).ours).not.toEqual(before.ours);
  const after = await now();
  expect(after.ours).toEqual(after.aim); expect(after.theirs).toEqual([0.111, 0.222]);
});
