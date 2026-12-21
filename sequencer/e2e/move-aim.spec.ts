// A head moved on the plan: its beams stay on the spots they hit (every look worked out again from
// its new place), or move with it, the user's pick (the stage-building wish of 2026-12-20: "move a
// whole truss ... without losing the exact point of the effects").
import { test, expect, openConnected, patch, record } from './helpers';

const cueAim = (page: any) => page.evaluate(() => { const a = (window as any).__luxdmx; const v = a.show.cueLists[0].cues[0].values[a.show.fixtures[0].id]; return [v.pan, v.tilt]; });

test('a head dragged on the plan keeps its look on the same spot; "Move with it" lets it go along', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'H');
  await page.evaluate(() => { const a = (window as any).__luxdmx; const f = a.show.fixtures[0]; f.x = 0.3; f.y = 0.2; a.select(f.id, false); a.programmer = { [f.id]: { intensity: 1, pan: 0.42, tilt: 0.3 } }; });
  await record(page);
  await page.evaluate(() => { (window as any).__luxdmx.programmer = {}; });
  const before = await cueAim(page);
  // drag it a good way across the plan
  const g = page.locator('g.fx').first(), box = (await g.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 25, box.y + box.height / 2 + i * 6);
  await page.mouse.up();
  await expect(page.getByText('Its beam stays on the same spots')).toBeVisible();
  const kept = await cueAim(page);
  expect(kept).not.toEqual(before);                                  // worked out again from the new place
  const x = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x);
  expect(x).toBeGreaterThan(0.33);
  // the other pick: the look as it was, the head stays where it went
  await page.getByRole('button', { name: 'Move with it' }).click();
  await expect.poll(() => cueAim(page)).toEqual(before);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x)).toBeCloseTo(x, 3);
  // and as the show's way: Ctrl+K, then a drag leaves the look alone
  await page.keyboard.press('Control+k');
  await page.keyboard.type('take their beams');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Moved heads take their beams with them/ }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.moveAim)).toBe('with');
  const b2 = (await g.boundingBox())!;
  await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(b2.x + b2.width / 2 - i * 20, b2.y + b2.height / 2);
  await page.mouse.up();
  await expect(page.getByText('Its beam moved with it')).toBeVisible();
  expect(await cueAim(page)).toEqual(before);
});

// review 20: staying on the spots changes the programmer's pan/tilt too, and "Move with it" (and
// Ctrl+Z) took only the show's step back: the programmer kept the new aims
// round 20: the move and the kept aims are one step, so Ctrl+Z after a drag takes the head back too
test('"Move with it" and Ctrl+Z put the programmer\'s aim back as well as the look\'s', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover16', 1, 0, 'H');
  await page.evaluate(() => { const a = (window as any).__luxdmx; const f = a.show.fixtures[0]; f.x = 0.3; f.y = 0.2; a.select(f.id, false); a.programmer = { [f.id]: { intensity: 1, pan: 0.42, tilt: 0.3 } }; });
  await record(page);
  // (the head still being worked on: its aim in the programmer as well; recording cleared it)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1, pan: 0.42, tilt: 0.3 } }; });
  const progAim = () => page.evaluate(() => { const a = (window as any).__luxdmx; const v = a.programmer[a.show.fixtures[0].id]; return [v.pan, v.tilt]; });
  const before = await cueAim(page);
  expect(await progAim()).toEqual([0.42, 0.3]);
  const g = page.locator('g.fx').first();
  const drag = async (dx: number) => {
    const box = (await g.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * dx, box.y + box.height / 2 + i * 6);
    await page.mouse.up();
  };
  await drag(25);
  await expect(page.getByText('Its beam stays on the same spots')).toBeVisible();
  const kept = await cueAim(page);
  expect(kept).not.toEqual(before);
  expect(await progAim()).toEqual(kept);                             // (the programmer's worked out again too)
  const x = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x);
  await page.getByRole('button', { name: 'Move with it' }).click();
  await expect.poll(() => cueAim(page)).toEqual(before);
  await expect.poll(progAim).toEqual([0.42, 0.3]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x)).toBeCloseTo(x, 3);
  // again, taken back with Ctrl+Z this time: one step, the aims back and the head where it was
  await drag(-15);
  await expect.poll(progAim).not.toEqual([0.42, 0.3]);
  const x2 = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x);
  expect(x2).not.toBeCloseTo(x, 3);
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  await expect.poll(() => cueAim(page)).toEqual(before);
  await expect.poll(progAim).toEqual([0.42, 0.3]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x)).toBeCloseTo(x, 3);
  // (and redo brings the move back with the kept aims)
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].x)).toBeCloseTo(x2, 3);
  await expect.poll(progAim).not.toEqual([0.42, 0.3]);
});
