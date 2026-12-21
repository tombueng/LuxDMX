// The stage kit on the 3D stage: a square frame from Add truss and three clicks on "Add truss at its
// end" (four box corners, drawn), a joint pulled apart and pushed back near (it snaps on again), two
// stage decks from Venue, Add deck (the second butted on), one pulled away and let go near (its edge
// snaps back), a PAR standing on the floor dragged onto a deck (it stands on its top, goes up with
// its legs), the deck's Size, Height and Turn 90°, and the costs dialog listing the corners, the
// decks, their legs and clamps. Review 20: a square frame on towers ("Towers under both ends") with
// a head on it, selected whole (double-click, Shift+click a tower off and on again) and moved and turned as
// one, its look kept on its spot; a truss moved by numbers (X, Z, Turn °, the distance from the
// front), a tower's height; "Pick lights to hang…" from the truss. Piece moves go through the
// gizmo's own grab, move and let go (__stage3d.moveRig, moveSel, turnSel): dragging arrows in a
// software-drawn canvas is too fiddly to aim.
import type { Page } from '@playwright/test';
import { openConnected, patch, record, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
test.describe.configure({ timeout: 150_000 });
test.use({ locale: 'en-US' });

const rigNow = (page: Page) => page.evaluate(() => (window as any).__stage3d.rig());
const piece = (page: Page, id: string) => rigNow(page).then((r) => r.pieces.find((p: any) => p.id === id));
const move = (page: Page, id: string, d: { x: number; y: number; z: number }) => page.evaluate(({ id, d }) => (window as any).__stage3d.moveRig(id, d), { id, d });

async function open3d(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-drgbw', 1, 0, 'P');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 45_000 }).toBe(true);
  return page.locator('.s3');
}

test('a square frame in four clicks: four box corners; a joint pulled apart and let go near snaps on again', async ({ page }) => {
  const s3 = await open3d(page);
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  await s3.getByRole('group', { name: 'Your own truss' }).getByRole('button', { name: 'Add truss' }).click();
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  const panel = s3.getByRole('group', { name: 'The selected truss' });
  const at = panel.getByRole('group', { name: 'Add truss at its end' });
  await expect(at.getByRole('button')).toHaveText(['↰ Left', '↑ Straight', '↱ Right']);
  for (let i = 0; i < 3; i++) await at.getByRole('button', { name: 'Add truss at its end, to the left' }).click();
  let r = await rigNow(page);
  expect(r.pieces.map((p: any) => p.id)).toEqual(['truss1', 'truss2', 'truss3', 'truss4']);
  expect(r.sel).toBe('truss4');
  const t1 = r.pieces[0];
  // all four 4 m, the last one ending where the first began: closed, four corners drawn
  for (const p of r.pieces) expect(Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z)).toBeCloseTo(4, 2);
  expect(r.pieces[3].b).toEqual(t1.a);
  expect(r.corners).toHaveLength(4);
  expect(r.cornersDrawn).toBe(4);
  // (no free end left on the selected one: nothing to go on from)
  await expect(at).toHaveCount(0);

  // truss4 pulled a metre away: its two corners go
  expect(await move(page, 'truss4', { x: -1, y: 0, z: 0 })).toBe(true);
  await expect.poll(() => rigNow(page).then((x) => x.corners.length)).toBe(2);
  expect((await rigNow(page)).cornersDrawn).toBe(2);
  // let go 20 cm short of where it was: its ends snap onto the others', the corners are back
  await move(page, 'truss4', { x: 0.8, y: 0.1, z: 0 });
  await expect.poll(() => rigNow(page).then((x) => x.corners.length)).toBe(4);
  r = await rigNow(page);
  expect(r.pieces[3].b).toEqual(t1.a);
  expect(r.cornersDrawn).toBe(4);
  // one Undo: pulled apart again (the snap was part of that move)
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => rigNow(page).then((x) => x.corners.length)).toBe(2);
});

test('stage decks: the second butts on, a deck let go near snaps back, a floor light dragged onto one stands on it; the costs count it all', async ({ page }) => {
  const s3 = await open3d(page);
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  const own = s3.getByRole('group', { name: 'Your own truss' });
  // a square frame too (for the costs)
  await own.getByRole('button', { name: 'Add truss' }).click();
  for (let i = 0; i < 3; i++) await page.evaluate((id) => (window as any).__stage3d.continueTruss(id, 'left'), `truss${i + 1}`);
  await own.getByRole('button', { name: 'Add deck' }).click();
  await own.getByRole('button', { name: 'Add deck' }).click();
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  let d1 = await piece(page, 'deck1'), d2 = await piece(page, 'deck2');
  expect([d1.w, d1.d, d1.h]).toEqual([2, 1, 0.4]);
  // butted: deck2's left edge on deck1's right, the same front
  expect(d2.at.x).toBeCloseTo(d1.at.x + 2, 2); expect(d2.at.z).toBeCloseTo(d1.at.z, 2);

  // pulled a metre away it stays there; let go 15 cm off deck1's edge it snaps back against it
  await move(page, 'deck2', { x: 1, y: 0, z: 0 });
  expect((await piece(page, 'deck2')).at.x).toBeCloseTo(d1.at.x + 3, 2);
  await move(page, 'deck2', { x: -0.85, y: 0, z: 0.12 });
  d2 = await piece(page, 'deck2');
  expect(d2.at.x).toBeCloseTo(d1.at.x + 2, 2); expect(d2.at.z).toBeCloseTo(d1.at.z, 2);

  // a click on it selects it: its panel
  const sp = await page.evaluate(() => (window as any).__stage3d.screenOfPiece('deck2'));
  await page.mouse.click(sp.x, sp.y);
  await expect.poll(() => rigNow(page).then((r) => r.sel)).toBe('deck2');
  const panel = s3.getByRole('group', { name: 'The selected deck' });
  await expect(panel).toContainText('Deck, 2 x 1 m, 0.4 m high');
  await expect(panel).toContainText('nothing on it');

  // the PAR on the floor beside it, moved with the light gizmo over it and let go: on its top
  await page.evaluate(({ d }) => {
    const app = (window as any).__luxdmx, f = app.show.fixtures[0];
    f.p3 = { x: d.at.x + 0.5, y: 0, z: d.at.z + 2.5 }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; app.markDirty(0);
  }, { d: d2 });
  await s3.getByRole('button', { name: 'Move', exact: true }).click();
  await page.evaluate(() => (window as any).__luxdmx.select((window as any).__luxdmx.show.fixtures[0].id, false));
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const s = (window as any).__stage3d, g = s.internals.gizmo;
    g.dragging = true; g.dispatchEvent({ type: 'dragging-changed', value: true });
    g.object.position.z -= 2.5; g.dispatchEvent({ type: 'objectChange' });
    g.dragging = false; g.dispatchEvent({ type: 'dragging-changed', value: false });
  });
  const par = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].p3);
  let p = await par();
  expect(p.y).toBeCloseTo(0.4, 3); expect(p.z).toBeCloseTo(d2.at.z, 2); expect(p.x).toBeCloseTo(d2.at.x + 0.5, 2);

  // the deck selected again: the light on it; its legs to 0.8 m, the PAR goes up with it
  await page.evaluate(() => (window as any).__luxdmx.selectNone());
  await page.mouse.click(sp.x, sp.y);
  await expect.poll(() => rigNow(page).then((r) => r.sel)).toBe('deck2');
  await expect(panel).toContainText('1 light on it');
  const h = panel.getByLabel('Deck height');
  expect(await h.locator('option').allTextContents()).toEqual(['0.2 m', '0.4 m', '0.6 m', '0.8 m', '1 m']);
  await h.selectOption('0.8');
  await expect(panel).toContainText('Deck, 2 x 1 m, 0.8 m high');
  expect((await par()).y).toBeCloseTo(0.8, 3);
  await h.selectOption('0.4');
  expect((await par()).y).toBeCloseTo(0.4, 3);
  // Size: the plates there are; a quarter turn swaps it round (the PAR goes round its middle)
  const size = panel.getByLabel('Deck size');
  expect(await size.locator('option').allTextContents()).toEqual(['2 x 1 m', '1 x 1 m', '2 x 0.5 m']);
  await size.selectOption('2 x 0.5 m');
  expect((await piece(page, 'deck2')).d).toBe(0.5);
  await size.selectOption('2 x 1 m');
  await panel.getByRole('button', { name: 'Turn 90°' }).click();
  expect(await piece(page, 'deck2').then((x) => [x.w, x.d])).toEqual([1, 2]);
  p = await par();
  expect(p.x).toBeCloseTo(d2.at.x, 2); expect(p.z).toBeCloseTo(d2.at.z - 0.5, 2);
  await panel.getByRole('button', { name: 'Turn 90°' }).click();
  expect(await piece(page, 'deck2').then((x) => [x.w, x.d])).toEqual([2, 1]);

  // the costs: four box corners, two 2 x 1 m decks, two sets of 0.4 m legs, two clamps on the butted edge
  await page.evaluate(() => (window as any).__luxdmx.selectNone());
  await page.keyboard.press('Escape');
  await page.locator('body').press('Control+k');
  await page.getByRole('combobox', { name: 'Find anything' }).fill('parts list');
  await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog', { name: 'Rig costs and parts list' });
  await expect(dlg).toBeVisible();
  const qty = (key: string) => dlg.locator(`tr[data-key="${key}"] td`).nth(1);
  await expect(dlg.locator('tr[data-key="truss.corner"]')).toContainText('F34 box corner');
  await expect(qty('truss.corner')).toHaveText('4');
  await expect(dlg.locator('tr[data-key="deck.2x1"]')).toContainText('Stage deck 2 x 1 m');
  await expect(qty('deck.2x1')).toHaveText('2');
  await expect(dlg.locator('tr[data-key="deck.leg.40"]')).toContainText('Deck legs 0.4 m');
  await expect(qty('deck.leg.40')).toHaveText('2');
  await expect(dlg.locator('tr[data-key="deck.clamp"]')).toContainText('Deck connector clamp');
  await expect(qty('deck.clamp')).toHaveText('2');
});

// ---- review 20: whole structures, pieces by numbers, building from the truss's panel
const hook = (page: Page) => page.locator('.s3');
async function openHeads(page: Page, heads: number) {
  await openConnected(page);
  await patch(page, 'gen-mover16', heads, 0, 'H');
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.rig), { timeout: 45_000 }).toBe(true);
  const s3 = hook(page);
  await s3.getByRole('button', { name: 'Venue', exact: true }).click();
  await s3.getByRole('group', { name: 'Your own truss' }).getByRole('button', { name: 'Add truss' }).click();
  await s3.getByRole('button', { name: 'Close the venue panel' }).click();
  return s3;
}
const heads = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => ({ id: f.id, p3: f.p3, rot: f.rot })));
const ang = (q: any) => Math.atan2(-(q.b.z - q.a.z), q.b.x - q.a.x) * 180 / Math.PI;
const near = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// (before a click aimed off __stage3d's screen points: the camera and the canvas at rest, a few frames drawn, so
// what's on screen, and what the clicks' rays hit, is where the lights and pieces are now)
async function settled(page: Page) {
  const cam = () => page.evaluate(() => JSON.stringify([(window as any).__stage3d.cam(), document.querySelector('.s3 canvas')!.getBoundingClientRect()]));
  await expect.poll(async () => { const a = await cam(); await page.waitForTimeout(250); return a === await cam(); }).toBe(true);
  const d0 = await page.evaluate(() => (window as any).__stage3d.stats().drawn);
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.stats().drawn)).toBeGreaterThan(d0 + 3);
}
// (and nothing over that point: a toast or the panel would take the click)
const clear = (page: Page, p: { x: number; y: number }) => expect.poll(() => page.evaluate((p) => { const e = document.elementFromPoint(p.x, p.y); return `${e?.tagName}${e?.closest('.toast') ? ' toast' : ''}`; }, p), { timeout: 15_000 }).toBe('CANVAS');
// A real click (Shift held, or a double-click) on a point of the 3D stage, worked out just before.
// The page's layout still shifts now and then while it settles (the canvas a few pixels down): a
// click whose ray hit nothing at all, or that the gizmo took (__stage3d.lastClick), or that didn't
// do what `done` waits for, is tried again, up to three times.
type Pt = { x: number; y: number; z: number };
async function click3d(page: Page, w: Pt, how: { shift?: boolean; dbl?: boolean; done?: () => Promise<boolean> } = {}) {
  for (let i = 0; i < 3; i++) {
    await settled(page);
    const p = await page.evaluate((w) => (window as any).__stage3d.screenOfPoint(w), w);
    await clear(page, p);
    const n0 = await page.evaluate(() => (window as any).__stage3d.lastClick()?.n ?? 0);
    if (how.shift) await page.keyboard.down('Shift');
    if (how.dbl) await page.mouse.dblclick(p.x, p.y); else await page.mouse.click(p.x, p.y);
    if (how.shift) await page.keyboard.up('Shift');
    await expect.poll(() => page.evaluate(() => (window as any).__stage3d.lastClick()?.n ?? 0)).toBeGreaterThan(n0);
    const lc = await page.evaluate(() => (window as any).__stage3d.lastClick());
    if (how.done) { if (await expect.poll(how.done, { timeout: 1500 }).toBe(true).then(() => true, () => false)) return lc; continue; }
    if (lc.piece || lc.light) return lc;
  }
  throw new Error(`three clicks at ${JSON.stringify(w)} hit nothing`);
}

test('a square frame on four towers with a head: selected whole, moved and turned as one, the look stays on its spot', async ({ page }) => {
  const s3 = await openHeads(page, 1);
  for (let i = 0; i < 3; i++) await page.evaluate((id) => (window as any).__stage3d.continueTruss(id, 'left'), `truss${i + 1}`);
  const panel = s3.getByRole('group', { name: 'The selected truss' });
  // Towers under both ends: truss4 (selected) gets two, truss2 the other two; then none is missing
  const both = panel.getByRole('button', { name: 'Towers under both ends' });
  await both.click();
  let r = await rigNow(page);
  const t4 = r.pieces.find((p: any) => p.id === 'truss4');
  const tw = r.pieces.filter((p: any) => p.kind === 'tower');
  expect(tw.map((p: any) => p.id)).toEqual(['tower1', 'tower2']);
  for (const [w, e] of [[tw[0], t4.a], [tw[1], t4.b]]) { expect(w.at).toEqual({ x: e.x, z: e.z }); expect(w.h).toBeCloseTo(e.y + 0.3, 2); }
  await expect(both).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__stage3d.selectPiece('truss2'))).toBe(true);
  await both.click();
  r = await rigNow(page);
  expect(r.pieces.filter((p: any) => p.kind === 'tower')).toHaveLength(4);
  await expect(panel).not.toContainText('nothing holds it up');

  // the head under truss1, 1.2 m off its middle, pointed at a spot on the deck and recorded
  const t1 = r.pieces[0], spot = { x: -1, y: 1.2, z: 1.5 };
  await page.evaluate(({ t1 }) => {
    const app = (window as any).__luxdmx, f = app.show.fixtures[0];
    f.p3 = { x: 1.2, y: t1.a.y - 0.35, z: t1.a.z }; f.rot = { yaw: 0, pitch: 0, roll: 180 }; app.markDirty(0);
    app.select(f.id, false);
  }, { t1 });
  await page.evaluate((p) => (window as any).__stage3d.aimSpot(p), spot);
  await expect.poll(() => page.evaluate((p) => (window as any).__stage3d.aimError(p), spot)).toBeLessThan(0.25);
  await record(page);
  const look = () => page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures[0]; return { ...a.show.cueLists[0].cues[0].values[f.id] }; });
  const was = await look();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = {}; a.selectNone(); });

  // a click on truss1 selects it alone; a double-click there: the whole frame, 4 trusses and 4 towers
  // (a metre left of its middle: the gizmo sits on the middle once it's selected, the head is right of it)
  const on1 = { x: -1, y: t1.a.y + 0.15, z: t1.a.z };
  expect((await click3d(page, on1)).piece).toBe('truss1');
  await expect.poll(() => rigNow(page).then((x) => x.sel)).toBe('truss1');
  await expect(panel.getByRole('button', { name: 'Whole structure' })).toBeVisible();
  await click3d(page, { ...on1, x: -1.6 }, { dbl: true, done: () => rigNow(page).then((x) => x.set.length === 8) });
  const sp = s3.getByRole('group', { name: 'The selected structure' });
  await expect(sp).toContainText('4 trusses, 4 towers');
  await expect(sp).toContainText('1 light on them');
  // Shift+click the front left tower: off the selection; again: back on (low down on it: the set's
  // gizmo sits up in the frame's middle, its arrows over the near truss)
  const w1 = (await rigNow(page)).pieces.find((p: any) => p.kind === 'tower' && Math.hypot(p.at.x - t1.a.x, p.at.z - t1.a.z) < 0.05);
  const onW = { x: w1.at.x, y: 2.5, z: w1.at.z };
  expect((await click3d(page, onW, { shift: true })).piece).toBe(w1.id);
  await expect.poll(() => rigNow(page).then((x) => x.set.length)).toBe(7);
  expect((await rigNow(page)).set).not.toContain(w1.id);
  await click3d(page, onW, { shift: true });
  await expect.poll(() => rigNow(page).then((x) => x.set.length)).toBe(8);

  // moved 1 m across and 1.5 m forward: every piece and the head by the same offset, the corners closed
  const before = (await rigNow(page)).pieces, h0 = (await heads(page))[0];
  expect(await page.evaluate(() => (window as any).__stage3d.moveSel({ x: 1, y: 0, z: 1.5 }))).toBe(true);
  r = await rigNow(page);
  for (const p of r.pieces) {
    const b = before.find((x: any) => x.id === p.id);
    if (p.kind === 'truss') { expect(p.a.x - b.a.x).toBeCloseTo(1, 2); expect(p.a.z - b.a.z).toBeCloseTo(1.5, 2); expect(p.b.y).toBeCloseTo(b.b.y, 2); }
    else { expect(p.at.x - b.at.x).toBeCloseTo(1, 2); expect(p.at.z - b.at.z).toBeCloseTo(1.5, 2); expect(p.h).toBeCloseTo(b.h, 2); }
  }
  expect(r.corners).toHaveLength(4); expect(r.cornersDrawn).toBe(4);
  expect(r.set).toHaveLength(8);
  const h1 = (await heads(page))[0];
  expect(h1.p3.x - h0.p3.x).toBeCloseTo(1, 2); expect(h1.p3.z - h0.p3.z).toBeCloseTo(1.5, 2); expect(h1.p3.y).toBeCloseTo(h0.p3.y, 2);
  // its look was worked out again: the cue's beam still lands on the spot
  await expect(page.getByText('Its beam stays on the same spots')).toBeVisible();
  const now = await look();
  expect([now.pan, now.tilt]).not.toEqual([was.pan, was.tilt]);
  await page.evaluate((v) => { const a = (window as any).__luxdmx, f = a.show.fixtures[0]; a.select(f.id, false); a.programmer = { [f.id]: v }; }, now);
  await expect.poll(() => page.evaluate((p) => (window as any).__stage3d.aimError(p), spot)).toBeLessThan(0.3);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = {}; a.selectNone(); });

  // turned 40° (snaps to 45) round its middle: still square and closed, the head goes round and turns as much
  await page.evaluate(() => (window as any).__stage3d.selectStructure('truss1'));
  const mid = (ps: any[]) => { const xs = ps.flatMap((p: any) => p.kind === 'truss' ? [p.a.x, p.b.x] : []), zs = ps.flatMap((p: any) => p.kind === 'truss' ? [p.a.z, p.b.z] : []); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }; };
  const c0 = mid(r.pieces);
  expect(await page.evaluate(() => (window as any).__stage3d.turnSel(40))).toBe(true);
  r = await rigNow(page);
  expect(ang(r.pieces[0])).toBeCloseTo(45, 0);
  expect(r.corners).toHaveLength(4);
  const c1 = mid(r.pieces);
  expect(c1.x).toBeCloseTo(c0.x, 1); expect(c1.z).toBeCloseTo(c0.z, 1);
  for (const w of r.pieces.filter((p: any) => p.kind === 'tower')) expect(r.corners.some((c: any) => Math.hypot(c.x - w.at.x, c.z - w.at.z) < 0.05)).toBe(true);
  const h2 = (await heads(page))[0];
  expect(h2.rot.yaw).toBeCloseTo(45, 1);
  expect(Math.hypot(h2.p3.x - c0.x, h2.p3.z - c0.z)).toBeCloseTo(Math.hypot(h1.p3.x - c0.x, h1.p3.z - c0.z), 1);
  // the turn is one Undo step (the look worked out again after it another, as after any move)
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => rigNow(page).then((x) => ang(x.pieces[0]))).toBeCloseTo(0, 0);
  expect(near((await heads(page))[0].p3, h1.p3)).toBeLessThan(0.02);
  // "Just this one": back to the piece on its own; moving it alone opens its corners (as before)
  await page.evaluate(() => (window as any).__stage3d.selectStructure('truss1'));
  await s3.getByRole('group', { name: 'The selected structure' }).getByRole('button', { name: 'Just this one' }).click();
  await expect.poll(() => rigNow(page).then((x) => x.set)).toEqual(['truss1']);
  await move(page, 'truss1', { x: 0, y: 0, z: 1 });
  await expect.poll(() => rigNow(page).then((x) => x.corners.length)).toBe(2);
});

test('pieces by numbers: X, Z and Turn ° move a truss with its lights, the distance from the front; a tower\'s height', async ({ page }) => {
  const s3 = await openHeads(page, 2);
  const t = (await rigNow(page)).pieces[0];
  await page.evaluate(({ t }) => {
    const app = (window as any).__luxdmx;
    app.show.fixtures.forEach((f: any, i: number) => { f.p3 = { x: [-1, 1][i], y: t.a.y - 0.35, z: t.a.z }; f.rot = { yaw: 0, pitch: 0, roll: 180 }; });
    app.markDirty(0);
  }, { t });
  await page.evaluate(() => (window as any).__stage3d.selectPiece('truss1'));
  const panel = s3.getByRole('group', { name: 'The selected truss' }), where = panel.getByRole('group', { name: 'Where it is' });
  await expect(panel).toContainText('2 lights on it');
  const front = await page.evaluate(() => (window as any).__stage3d.venue().deck.z1);
  const behind = (z: number) => `${(front - z).toFixed(1)} m behind the front`;
  await expect(where.getByLabel('X (m)')).toHaveValue('0');
  await expect(where.getByLabel('Z (m)')).toHaveValue(String(t.a.z));
  await expect(where.getByLabel('Turn (°)')).toHaveValue('0');
  await expect(where).toContainText(behind(t.a.z));
  // X 1.5: its middle there, the heads along by as much
  await where.getByLabel('X (m)').fill('1.5'); await where.getByLabel('X (m)').press('Tab');
  await expect.poll(() => rigNow(page).then((r) => (r.pieces[0].a.x + r.pieces[0].b.x) / 2)).toBeCloseTo(1.5, 2);
  expect((await heads(page)).map((h: any) => h.p3.x)).toEqual([0.5, 2.5]);
  // Z a metre further back: the hint follows
  const z2 = Math.round((t.a.z - 1) * 100) / 100;
  await where.getByLabel('Z (m)').fill(String(z2)); await where.getByLabel('Z (m)').press('Tab');
  await expect.poll(() => rigNow(page).then((r) => r.pieces[0].a.z)).toBeCloseTo(z2, 2);
  for (const h of await heads(page)) expect(h.p3.z).toBeCloseTo(z2, 2);
  await expect(where).toContainText(behind(z2));
  // Turn 90: front to back round its middle, the heads go round and turn as much
  await where.getByLabel('Turn (°)').fill('90'); await where.getByLabel('Turn (°)').press('Tab');
  await expect.poll(() => rigNow(page).then((r) => ang(r.pieces[0]))).toBeCloseTo(90, 0);
  let r = await rigNow(page);
  expect((r.pieces[0].a.x + r.pieces[0].b.x) / 2).toBeCloseTo(1.5, 2);
  const hs = await heads(page);
  expect(hs.map((h: any) => h.rot.yaw)).toEqual([90, 90]);
  for (const h of hs) expect(h.p3.x).toBeCloseTo(1.5, 2);
  await expect(panel).toContainText('2 lights on it');
  await expect(where.getByLabel('Turn (°)')).toHaveValue('90');
  // a tower under one end: its height by number
  await panel.getByRole('button', { name: 'Tower under it' }).click();
  r = await rigNow(page);
  const w = r.pieces.find((p: any) => p.kind === 'tower');
  await page.evaluate((id) => (window as any).__stage3d.selectPiece(id), w.id);
  const tp = s3.getByRole('group', { name: 'The selected truss' });
  await expect(tp).toContainText('Tower,');
  await tp.getByLabel('Tower height (m)').fill('3'); await tp.getByLabel('Tower height (m)').press('Tab');
  await expect.poll(() => piece(page, w.id).then((x) => x.h)).toBe(3);
  await tp.getByLabel('X (m)').fill('-4'); await tp.getByLabel('X (m)').press('Tab');
  await expect.poll(() => piece(page, w.id).then((x) => x.at.x)).toBe(-4);
});

test('Pick lights to hang… from the truss: clicks on lights in 3D pick them, Done spreads them on it', async ({ page }) => {
  const s3 = await openHeads(page, 3);
  const t = (await rigNow(page)).pieces[0];
  // three heads in front of the stage, apart, 5 m up (clear of the panel at the bottom of the view)
  await page.evaluate(() => {
    const app = (window as any).__luxdmx;
    app.show.fixtures.forEach((f: any, i: number) => { f.p3 = { x: [-3, 0, 3][i], y: 5, z: 6 }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; });
    app.markDirty(0);
  });
  await page.evaluate(() => (window as any).__stage3d.selectPiece('truss1'));
  const panel = s3.getByRole('group', { name: 'The selected truss' });
  await panel.getByRole('button', { name: 'Pick lights to hang…' }).click();
  await expect(panel.getByRole('status')).toHaveText('Click lights to pick them: 0 picked');
  await expect(panel.getByRole('button', { name: 'Done' })).toBeDisabled();
  const ids = (await heads(page)).map((h: any) => h.id);
  await settled(page);
  // a click on the first and the third: picked (the truss stays selected, no light selected)
  const at = (id: string) => page.evaluate((id) => (window as any).__stage3d.where(id), id);
  for (const id of [ids[0], ids[2]]) expect((await click3d(page, await at(id))).light).toBe(id);
  await expect.poll(() => rigNow(page).then((r) => r.picking)).toEqual([ids[0], ids[2]]);
  await expect(panel.getByRole('status')).toHaveText('Click lights to pick them: 2 picked');
  expect(await page.evaluate(() => (window as any).__luxdmx.selected.length)).toBe(0);
  expect((await rigNow(page)).sel).toBe('truss1');
  // a click on the first again: off the list, and once more: on again
  await click3d(page, await at(ids[0]));
  await expect(panel.getByRole('status')).toHaveText('Click lights to pick them: 1 picked');
  await click3d(page, await at(ids[0]));
  await expect(panel.getByRole('status')).toHaveText('Click lights to pick them: 2 picked');
  // Done: the two spread on it, a quarter metre in from its ends, hung under it; the third stays
  await panel.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => heads(page).then((h) => [h[0].p3.x, h[2].p3.x])).toEqual([-1.75, 1.75]);
  const hs = await heads(page);
  for (const h of [hs[0], hs[2]]) { expect(h.p3.y).toBeCloseTo(t.a.y - 0.35, 2); expect(h.p3.z).toBeCloseTo(t.a.z, 2); expect(h.rot.roll).toBe(180); }
  expect(hs[1].p3).toEqual({ x: 0, y: 5, z: 6 });
  await expect(panel).toContainText('2 lights on it');
  await expect(panel.getByRole('button', { name: 'Pick lights to hang…' })).toBeVisible();
  // Undo puts them back where they were (their Stage and Audience positions worked out again for the
  // new place are a step of their own, as after any move: two Undos)
  await expect(page.getByText('Their beams stay on the same spots')).toBeVisible();
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await page.evaluate(() => (window as any).__luxdmx.undo());
  await expect.poll(() => heads(page).then((h) => h[0].p3)).toEqual({ x: -3, y: 5, z: 6 });
});
