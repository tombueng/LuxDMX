// Round 23, batch B (review 22, a theatre show): what Record keeps sits next to Record, an Update
// in a play says how far it tracks with Cue only (and so do delete, move and paste), a play cue can
// start a song, and warmer / cooler for the selected lights.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, patch, cues, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = (page: Page, f: (a: any) => unknown) => page.evaluate(`(${f.toString()})(window.__luxdmx)`);
// a play on the deck: cues given as [name, { light index: values }]
async function play(page: Page, cueDefs: [string, Record<number, any>][], extra: Record<string, unknown> = {}) {
  await page.evaluate(([defs, more]) => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    const l = a.newList('Act 1'); l.play = true; Object.assign(l, more);
    for (const [name, vals] of defs as [string, Record<number, any>][]) l.cues.push({ id: `q-${name}`, name, values: Object.fromEntries(Object.entries(vals).map(([k, v]) => [ids[+k], v])), fade: 0, advance: { mode: 'manual' } });
    a.currentList = l.id; a.checkpoint();
  }, [cueDefs, extra] as const);
  await expect(cues(page)).toHaveCount(cueDefs.length);
}
const BLUE = { r: 0, g: 0, b: 1 };
const fourCues: [string, Record<number, any>][] = [['One', { 0: { intensity: 1, color: BLUE } }], ['Two', { 1: { intensity: 1 } }], ['Three', { 0: { intensity: 0.5 } }], ['Four', { 1: { intensity: 0.3 } }]];

test('a play: Keeps (only changes / whole looks) sits next to Record, and a new play starts on only changes', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'Par');
  await play(page, fourCues);
  const keeps = page.locator('.deck').getByLabel('What Record keeps');
  // a play from before (nothing set): whole looks, as it always recorded
  await expect(keeps).toHaveValue('looks');
  await keeps.selectOption('changes');
  expect(await app(page, (a) => a.list.record)).toBe('changes');
  // a list of looks doesn't show it (it isn't on there)
  await page.evaluate(() => { const a = (window as any).__luxdmx; const l = a.newList('Moods'); l.play = false; a.currentList = l.id; });
  await expect(keeps).toHaveCount(0);
  // an empty list ticked "Run as a play" starts on only changes
  await page.locator('.deck').getByRole('button', { name: 'List settings' }).click();
  await page.locator('.deck').getByLabel('Run as a play').check();
  await expect(keeps).toHaveValue('changes');
});

test('Update at cue 1 in a play says it tracks on into cues 2 to 4; Cue only puts them back (on the wire)', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'Par');
  await patch(page, 'gen-dimmer', 1, 0, 'Dim');
  await play(page, fourCues, { record: 'changes' });
  await cues(page).nth(0).dblclick();
  await expect.poll(() => channels(0, 4)).toEqual([255, 0, 0, 255]);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[0].id]; a.set({ color: { r: 1, g: 0, b: 0 } }); });
  await page.locator('.deck').getByRole('button', { name: /^Update/ }).click();
  const toast = page.getByRole('status').filter({ hasText: 'It tracks on into cues 2 to 4' });
  await expect(toast).toBeVisible();
  // cue 3 is red now too
  await cues(page).nth(2).dblclick();
  await expect.poll(() => channels(0, 4)).toEqual([128, 255, 0, 0]);
  await toast.getByRole('button', { name: 'Cue only' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cue only: the cues after it look as they did' })).toBeVisible();
  await expect.poll(() => channels(0, 4)).toEqual([128, 0, 0, 255]);      // cue 3 blue again, at once
  await cues(page).nth(0).dblclick();
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 0, 0]);      // cue 1 keeps the update
});

test('delete a cue in a play: the toast says the next one changes, Cue only keeps its look; move says it too', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'Par');
  await patch(page, 'gen-dimmer', 1, 0, 'Dim');
  await play(page, fourCues);
  await cues(page).nth(1).click();
  await page.keyboard.press('Delete');
  const toast = page.getByRole('status').filter({ hasText: 'Cue 3 changes: it loses what the deleted cue tracked into it' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Cue only' }).click();
  await cues(page).nth(1).dblclick();                                      // cue 3: the dimmer stays at full
  await expect.poll(async () => (await channels(0, 5))[4]).toBe(255);
  // Alt+Left on cue 4 (now the third card): it and the cue after the gap look different, Keep their looks
  await cues(page).nth(2).click();
  await page.keyboard.press('Alt+ArrowLeft');
  const moved = page.getByRole('status').filter({ hasText: /look(s)? different now/ });
  await expect(moved).toBeVisible();
  await moved.getByRole('button', { name: 'Keep their looks' }).click();
  await cues(page).nth(2).dblclick();                                      // cue 3, after 4 now, still has the dimmer at full
  await expect.poll(async () => (await channels(0, 5))[4]).toBe(255);
});

test('the command line: update cue 1 cue only, and a copy says it looks different there (status takes the look)', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'Par');
  await patch(page, 'gen-dimmer', 1, 0, 'Dim');
  await play(page, fourCues, { record: 'changes' });
  await cues(page).nth(0).dblclick();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[0].id]; a.set({ color: { r: 1, g: 0, b: 0 } }); });
  const r = await app(page, (a) => a.runCommand(`list ${a.show.cueLists.length} update cue 1 cue only`)) as { ok: boolean; said: string };
  expect(r.ok, r.said).toBe(true);
  await cues(page).nth(2).dblclick();
  await expect.poll(() => channels(0, 4)).toEqual([128, 0, 0, 255]);
  const c = await app(page, (a) => a.runCommand(`list ${a.show.cueLists.length} copy cue 3 at cue 10`)) as { said: string };
  expect(c.said).toMatch(/different there.*status takes the look as it plays/);
});

