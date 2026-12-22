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

test('a play cue starts a song: picked in the cue\'s actions, GO plays the song and its timed cues run; a jump onto it doesn\'t', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, [d1, d2] = a.show.fixtures.map((f: any) => f.id);
    const band = a.newList('Band'); band.play = false;
    band.cues.push({ id: 'b1', name: 'Band look', values: { [d2]: { intensity: 0.6 } }, fade: 0, advance: { mode: 'manual' } });
    a.show.timeline = { name: 'Walk-in', duration: 20, items: [] };
    a.show.setlist = { before: [], after: [{ name: 'Opening number', duration: 20, items: [{ id: 'i1', at: 0.3, lane: `list:${band.id}`, do: { do: 'goto', list: band.id, cue: 'b1' } }], sections: [{ name: 'Intro', at: 0 }, { name: 'Chorus', at: 8 }] }] };
    const l = a.newList('Act 1'); l.play = true;
    l.cues.push({ id: 'q1', name: 'Scene 1', values: { [d1]: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' } });
    l.cues.push({ id: 'q2', name: 'Song: Opening', values: { [d1]: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } });
    a.currentList = l.id; a.checkpoint();
  });
  await expect(cues(page)).toHaveCount(2);
  // the cue's actions: play the song, Opening number (2nd of the set), from its start
  await cues(page).nth(1).click();
  const insp = page.getByRole('region', { name: 'Cue settings' });
  await insp.getByRole('button', { name: 'action' }).click();
  await insp.getByLabel('Action', { exact: true }).selectOption('song');
  await insp.getByLabel('Action song').selectOption({ label: '2. Opening number' });
  await expect(insp.getByLabel('Action part')).toBeVisible();
  expect(await app(page, (a) => a.list.cues[1].actions)).toEqual([{ do: 'song', song: 1 }]);
  // a jump by hand onto it (a rehearsal): no music
  await cues(page).nth(1).dblclick();
  await page.waitForTimeout(800);
  expect(await app(page, (a) => a.timeline.playing)).toBe(false);
  expect((await channels(0, 2))[1]).toBe(0);
  // from cue 1, GO into it: the song is up and playing, its cue on the band's list comes in
  await cues(page).nth(0).dblclick();
  await page.waitForTimeout(400);
  await page.locator('.deck').getByRole('button', { name: /^GO/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Song: Opening number' })).toBeVisible();
  await expect.poll(() => app(page, (a) => a.timeline.playing)).toBe(true);
  expect(await app(page, (a) => a.show.timeline.name)).toBe('Opening number');
  await expect.poll(async () => (await channels(0, 2))[1], { timeout: 5000 }).toBe(153);
  expect((await channels(0, 2))[0]).toBe(128);                             // the play's cue 2 is on
  // the GO bar doesn't call the song's list "also on over the play"
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip .over')).toHaveCount(0);
  await app(page, (a) => a.timeline.pause());
});

test('warmer / cooler: the Programmer\'s buttons, "warmer 20" and "dimmer 50" on the console\'s command line, the encoder; on the wire', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'Par');                  // 1: I R G B
  await patch(page, 'gen-cct', 1, 0, 'Tungsten');               // 5: I, colour temperature
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.map((f: any) => f.id); a.set({ intensity: 1, color: { r: 1, g: 1, b: 1 }, cct: 0.5 }); a.selected = [a.show.fixtures[0].id]; });
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 255, 255]);
  await page.locator('.prog').getByRole('button', { name: 'Warmer', exact: true }).click();
  await expect.poll(async () => { const c = await channels(0, 4); return c[1] === 255 && c[3] < c[2] && c[2] < 255; }).toBe(true);
  // the console: both lights, 20 % warmer by command; the CCT channel goes down (warmer), the par's blue further
  await page.getByRole('tab', { name: 'Console' }).click();
  const con = page.locator('.console'), cmd = con.getByLabel('Command', { exact: true });
  const before = await channels(0, 6);
  await cmd.fill('1 thru 2 warmer 20'); await cmd.press('Enter');
  await expect(con.locator('.said')).toContainText('20% warmer');
  await expect.poll(async () => (await channels(0, 6))[5]).toBeLessThan(before[5]);
  expect((await channels(0, 6))[3]).toBeLessThan(before[3]);
  await cmd.fill('dimmer 50'); await cmd.press('Enter');
  await expect.poll(async () => (await channels(0, 6))[0]).toBe(128);
  // the Colour page has the relative encoder; turned down (arrow keys) the par's blue comes back up
  await con.getByRole('tab', { name: 'Colour' }).click();
  const knob = con.getByRole('slider', { name: 'Warmer / cooler' });
  await expect(knob).toBeVisible();
  const b0 = (await channels(0, 4))[3];
  await knob.focus();
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await channels(0, 4))[3]).toBeGreaterThan(b0);
});
