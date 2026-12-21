// The stage kit on the 3D stage: a square frame from Add truss and three clicks on "Add truss at its
// end" (four box corners, drawn), a joint pulled apart and pushed back near (it snaps on again), two
// stage decks from Venue, Add deck (the second butted on), one pulled away and let go near (its edge
// snaps back), a PAR standing on the floor dragged onto a deck (it stands on its top, goes up with
// its legs), the deck's Size, Height and Turn 90°, and the costs dialog listing the corners, the
// decks, their legs and clamps. Piece moves go through the gizmo's own grab, move and let go
// (__stage3d.moveRig): dragging arrows in a software-drawn canvas is too fiddly to aim.
import type { Page } from '@playwright/test';
import { openConnected, patch, resetFake, test, expect } from './helpers';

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
