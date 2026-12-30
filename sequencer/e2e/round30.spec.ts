// Round 30, batch A (review 30: tech week in a small theatre, the designer giving notes during a run
// while a cue plays on stage). U and Save of an off-stage edit never touch the stage (checked on the
// wire of the fake box); U and the Update button go to the same cue; the off-stage save says how far
// it tracks, with Cue only, and what the stage did; Update preset from one of its lights; part cues.
// (The app talks to the box over its web socket: Art-Net and sACN are the box's side, the same for
// all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { channels, history, openConnected, patch, resetFake, tab, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// A play of three dimmers: cue 1 lights D1, cue 2 D2, cue 3 D3 (they track on). Cue 3 on stage.
async function tech(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 3, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.push({ id: 'PL', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
      { id: 'k1', name: 'Lights up', values: { [ids[0]]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'k2', name: 'Door', values: { [ids[1]]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'k3', name: 'Window', values: { [ids[2]]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    ] });
    a.currentList = 'PL'; a.checkpoint();
    a.jump('PL', 2);
  });
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);
}
const bar = (page: Page) => page.getByRole('region', { name: 'Editing off stage' });
async function editOffStage(page: Page, id: string) {
  await page.locator(`#cueopt-${id}`).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit off stage' }).click();
  await expect(bar(page)).toBeVisible();
}
// the designer's note: the first light down to 30 % (selected, then the 3 key)
async function note(page: Page, light = 0) {
  await page.evaluate((i) => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[i].id]; }, light);
  await page.locator('.stage-wrap').first().hover();
  await page.keyboard.press('3');
}
const values = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.cueLists.find((l: any) => l.id === 'PL').cues.map((c: any) => Object.values(c.values).map((v: any) => v.intensity)));
// every value channel `ch` took on the wire since `t0` (ms)
const since = async (ch: number, t0: number) => (await history(0, ch)).filter(([t]) => t >= t0).map(([, v]) => v);

test('R30-1: U while editing cue 1 off stage saves cue 1; cue 3 on stage and the wire stay as they were', async ({ page }) => {
  await tech(page);
  await editOffStage(page, 'k1');
  await note(page);
  await page.waitForTimeout(300);
  const t0 = Date.now();
  await page.keyboard.press('u');
  await expect(bar(page)).toBeHidden();
  await expect(page.locator('.toast')).toContainText('"Lights up" saved');
  await page.waitForTimeout(1500);
  expect(await values(page)).toEqual([[0.3], [1], [1]]);
  expect(new Set(await since(1, t0 - 100))).toEqual(new Set([255]));
  expect(await channels(0, 3)).toEqual([255, 255, 255]);
});

test('R30-2: Save of an edit that tracks into the cue on stage: warned first, no snap, the truth said, Cue only; the next Back/GO play it', async ({ page }) => {
  await tech(page);
  await editOffStage(page, 'k1');
  await note(page);
  await expect(bar(page).getByRole('note')).toContainText('This tracks on into "Window", the cue on stage');
  await expect(bar(page).getByRole('button', { name: 'Save cue only' })).toBeVisible();
  const t0 = Date.now();
  await bar(page).getByRole('button', { name: 'Save it' }).click();
  const toast = page.locator('.toast');
  await expect(toast).toContainText('"Lights up" saved. It tracks on into cues 2 to 3. "Window" is on stage and keeps its look until the next GO');
  await expect(toast).not.toContainText("didn't change");
  await expect(toast.getByRole('button', { name: 'Cue only' })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(new Set(await since(1, t0 - 100))).toEqual(new Set([255]));
  // Back: cue 2 as it is now (D1 at 30 %), then GO into cue 3
  await page.evaluate(() => (window as any).__luxdmx.back('PL'));
  await expect.poll(() => channels(0, 3)).toEqual([77, 255, 0]);
  await page.waitForTimeout(400);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.lastGo = { id: '', at: -1e9 }; a.go('PL'); });
  await expect.poll(() => channels(0, 3)).toEqual([77, 255, 255]);
});

test('R30-2: Cue only in the message, and Save cue only on the bar: the cues after it as they were, the stage never moved', async ({ page }) => {
  await tech(page);
  await editOffStage(page, 'k1');
  await note(page);
  await bar(page).getByRole('button', { name: 'Save it' }).click();
  await page.locator('.toast').getByRole('button', { name: 'Cue only' }).click();
  await expect(page.locator('.toast')).toContainText('Cue only: the cues after it look as they did');
  const pinned = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists.find((l: any) => l.id === 'PL').cues[1].values[a.show.fixtures[0].id]?.intensity; });
  expect(pinned).toBe(1);
  // the bar's own Save cue only, on cue 2 this time (D2 to 30 %)
  await editOffStage(page, 'k2');
  await note(page, 1);
  const t0 = Date.now();
  await bar(page).getByRole('button', { name: 'Save cue only' }).click();
  await expect(page.locator('.toast')).toContainText('"Door" saved (cue only). The stage didn\'t change');
  await page.waitForTimeout(1000);
  expect(new Set(await since(2, t0 - 100))).toEqual(new Set([255]));
  expect(await channels(0, 3)).toEqual([255, 255, 255]);
});

test('R30-2: the cue on stage edited off stage: kept until GO, then Fade it in takes about 3 s on the wire', async ({ page }) => {
  await tech(page);
  await editOffStage(page, 'k3');
  await note(page, 2);
  await expect(bar(page).getByRole('note')).toContainText('This is "Window", the cue on stage');
  await expect(bar(page).getByRole('button', { name: 'Save cue only' })).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Save it' }).click();
  const toast = page.locator('.toast');
  await expect(toast).toContainText("\"Window\" saved. It's the cue on stage: the lights keep their look until the next GO");
  await page.waitForTimeout(1000);
  expect(await channels(0, 3)).toEqual([255, 255, 255]);
  const t0 = Date.now();
  await toast.getByRole('button', { name: 'Fade it in (3 s)' }).click();
  await expect.poll(() => channels(0, 3), { timeout: 8000 }).toEqual([255, 255, 77]);
  const took = (await history(0, 3)).filter(([t, v]) => t >= t0 && v === 77)[0][0] - t0;
  expect(took).toBeGreaterThan(2000);
  const between = (await since(3, t0)).filter((v) => v < 250 && v > 80);
  expect(between.length).toBeGreaterThan(3);                 // (in steps, not one jump)
});

test('R30-14: U and the Update button go to the same cue: the picked card (named on the button), with the cue on stage said', async ({ page }) => {
  await tech(page);
  // picked: cue 2 while cue 3 is on stage
  await page.locator('#cueopt-k2').click();
  const upd = page.locator('.deck .upd');
  await expect(upd).toContainText('2 "Door"');
  await note(page);
  await page.keyboard.press('u');
  await expect(page.locator('.toast')).toContainText('Cue 2 "Door" updated with your changes. Cue 3 "Window" is on stage');
  expect(await values(page)).toEqual([[1], [1, 0.3], [1]]);
  // the same again with the button, on the same card
  await note(page, 2);
  await upd.click();
  await expect(page.locator('.toast')).toContainText('"Door" updated with your changes');
  expect(await values(page)).toEqual([[1], [1, 0.3, 0.3], [1]]);
  // while editing cue 1 off stage both go to cue 1 (its Save), whatever card is picked
  await editOffStage(page, 'k1');
  await expect(upd).toContainText('"Lights up"');
  await note(page);
  await page.keyboard.press('u');
  await expect(page.locator('.toast')).toContainText('"Lights up" saved');
  expect((await values(page))[0]).toEqual([0.3]);
});

test('R30-6: Update preset from one of the two lights that use it changes only that light; the message counts lights and cues', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    a.show.presets.push({ id: 'half', name: 'Sides', kind: 'intensity', values: { intensity: 0.5 } });
    a.show.cueLists.push({ id: 'PL', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
      { id: 'k1', name: 'Both half', values: { [ids[0]]: { intensity: { preset: 'half' } }, [ids[1]]: { intensity: { preset: 'half' } } }, fade: 0, advance: { mode: 'manual' } },
    ] });
    a.currentList = 'PL'; a.checkpoint();
    a.jump('PL', 0);
  });
  await expect.poll(() => channels(0, 2)).toEqual([128, 128]);
  await tab(page, 'Presets');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[0].id]; });
  await page.locator('.stage-wrap').first().hover();
  await page.keyboard.press('9');
  await page.locator('.pp .tile[data-preset="Sides"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Update from the selected lights' }).click();
  await expect(page.locator('.toast')).toContainText('"Sides" updated: 1 light changed in 1 cue. 1 other light using it stays as it was');
  await page.locator('.prog').getByRole('button', { name: 'Clear' }).click();
  await expect.poll(() => channels(0, 2)).toEqual([230, 128]);
  await page.evaluate(() => (window as any).__luxdmx.jump('PL', 0));
  await page.waitForTimeout(500);
  expect(await channels(0, 2)).toEqual([230, 128]);
});

test('R30-7: Make a part cue: the side light gets its own fade and delay, one GO runs both on the wire', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.push({ id: 'PL', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
      { id: 'k0', name: 'Dark', values: { [ids[0]]: { intensity: 0 }, [ids[1]]: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'k1', name: 'Sunset', values: { [ids[0]]: { intensity: 1 }, [ids[1]]: { intensity: 1 } }, fade: 4, advance: { mode: 'manual' } },
    ] });
    a.currentList = 'PL'; a.checkpoint();
    a.jump('PL', 0);
    a.selected = [ids[1]];
  });
  await page.locator('#cueopt-k1').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Make a part cue…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Make a part cue of "Sunset"' });
  await dlg.getByRole('textbox').fill('1 1');
  await dlg.getByRole('button', { name: 'Make it' }).click();
  await expect(page.locator('.toast')).toContainText('made: 1 light with a 1 s fade after 1 s, started by "Sunset"');
  await expect(page.locator('.deck .card')).toHaveCount(3);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists.find((l: any) => l.id === 'PL').cues.map((c: any) => [c.name, c.advance.mode, c.fade, c.delay ?? 0]))).toEqual([['Dark', 'manual', 0, 0], ['Sunset', 'wait', 4, 0], ['Sunset (part)', 'manual', 1, 1]]);
  await expect.poll(() => channels(0, 2)).toEqual([0, 0]);
  const t0 = Date.now();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.lastGo = { id: '', at: -1e9 }; a.go('PL'); });
  await expect.poll(() => channels(0, 2), { timeout: 8000 }).toEqual([255, 255]);
  const firstUp = async (ch: number) => (await history(0, ch)).find(([t, v]) => t >= t0 && v > 5)![0] - t0;
  const full = async (ch: number) => (await history(0, ch)).find(([t, v]) => t >= t0 && v === 255)![0] - t0;
  expect(await firstUp(2)).toBeGreaterThan(800);              // the side light waits its 1 s
  expect(await full(2)).toBeLessThan(await full(1));          // and is up before the 4 s wash
  expect(await full(1)).toBeGreaterThan(3500);
});
