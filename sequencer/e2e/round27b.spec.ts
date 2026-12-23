// Round 27, batch B (review 27: the lighting person of a touring band, the same show every night on
// a different house rig every day, 45 minutes to patch and focus). Looks point heads by position
// presets, a venue keeps its own focus and how each light hangs, a chase runs over the lights that
// are here tonight, a universe shared with the house desk gets its priority and leaves the desk its
// channels, and the set list on the day: a song not tonight, dragged into another order, saved
// orders. (Staying on one version is in offline.spec.ts: it needs the built app.)
// (The app talks to the box over its web socket: Art-Net or sACN is the box's side. The priority
// and the channels sent are checked on the fake box's frames; the Link's own sACN/Art-Net frames
// are covered in src/round27b.app.test.ts.)
import type { Page } from '@playwright/test';
import { openConnected, resetFake, test, expect, frames, history, patch, startTemplate, tab } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// (fn runs in the page with the app; it can't use anything from here)
const app = <T>(page: Page, fn: (a: any) => T) => page.evaluate(`(${fn.toString()})(window.__luxdmx)`) as Promise<T>;
const palette = async (page: Page, text: string) => {
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill(text);
  await page.keyboard.press('Enter');
};
const venueMenu = async (page: Page, item: string | RegExp) => {
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: item }).click();
};
async function saveVenue(page: Page, name: string, another = false) {
  await venueMenu(page, another ? 'Save the patch as another venue…' : 'Save the patch as a venue…');
  const d = page.getByRole('dialog', { name: 'Save the patch as a venue' });
  await d.getByRole('textbox').fill(name);
  await d.getByRole('button', { name: 'Save the venue' }).click();
  await expect(page.locator('.fl .venue')).toHaveText(name);
}

test('R27-8: a chase over eight with one not here tonight never goes dark and never sends to the missing one', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 8, 0, 'Bar');
  const names = await app(page, (a) => a.show.fixtures.map((f: any) => f.name));
  await page.locator(`.fl li[data-fixture="${names[2]}"]`).click();
  await page.locator(`.fl li[data-fixture="${names[2]}"]`).click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Not here tonight', exact: true }).click();
  await app(page, (a) => {
    a.show.groups.push({ id: 'g', name: 'Bars', fixtures: a.show.fixtures.map((f: any) => f.id) });
    a.show.effects.push({ id: 'e1', name: 'Chase', kind: 'chase', group: 'g', params: { speed: 4 } });
    a.checkpoint();
    a.fireWidget({ id: 'wfx', type: 'effect', effect: 'e1', action: 'toggle' }, true);
  });
  await page.waitForTimeout(3000);
  const addr = await app(page, (a) => a.show.fixtures.map((f: any) => f.address));
  // the missing one: nothing on its channel the whole time
  expect((await history(0, addr[2])).filter(([, v]) => v > 0)).toEqual([]);
  // the others take turns, and over the last second some light is up at every sample
  const samples: number[][] = [];
  for (let i = 0; i < 10; i++) { samples.push((await frames())['0'].ch.slice(0, 8)); await page.waitForTimeout(100); }
  for (const s of samples) expect(s.filter((v, k) => k !== 2 && v > 128).length).toBeGreaterThan(0);
  expect(new Set(samples.flatMap((s) => s.map((v, k) => (v > 128 ? k : -1)).filter((k) => k >= 0))).size).toBeGreaterThan(1);
});

test('R27-5: a venue keeps how each light hangs; another hang says the venue changed, picking it puts it back', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 2, 0, 'Head');
  await app(page, (a) => { const [h] = a.show.fixtures; h.invertPan = true; h.panOffset = 12; h.x = 0.2; a.checkpoint(); a.markDirty(0); });
  await saveVenue(page, 'Club');
  await expect(page.locator('.toast')).toContainText('Club saved');
  // tonight: the house hung it the other way round, somewhere else
  await app(page, (a) => { const [h] = a.show.fixtures; delete h.invertPan; h.panOffset = -30; h.x = 0.7; a.checkpoint(); a.markDirty(0); });
  await expect(page.locator('.fl .venue')).toHaveText('Club (changed)');
  await saveVenue(page, 'Hall', true);
  await venueMenu(page, /^Club( \(tonight\))?$/);
  expect(await app(page, (a) => { const [h] = a.show.fixtures; return [h.invertPan, h.panOffset, h.x]; })).toEqual([true, 12, 0.2]);
  await expect(page.locator('.fl .venue')).toHaveText('Club');
  await venueMenu(page, /^Hall( \(tonight\))?$/);
  expect(await app(page, (a) => { const [h] = a.show.fixtures; return [h.invertPan ?? false, h.panOffset, h.x]; })).toEqual([false, -30, 0.7]);
});

test('R27-1: the templates\' looks point heads by presets; positions made into presets and Ctrl+Z takes it back; the focus goes with the venue', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  // (a head's pan in a look: a preset, not a number)
  const refs = () => app(page, (a) => a.show.cueLists.flatMap((l: any) => l.cues).flatMap((c: any) => Object.values(c.values ?? {})).filter((v: any) => v?.pan?.preset).length);
  expect(await refs()).toBeGreaterThan(0);
  // a look of its own with numbers, the same spot in two cues: into presets
  await app(page, (a) => {
    const heads = a.show.fixtures.filter((f: any) => a.caps(f.id).position).slice(0, 2).map((f: any) => f.id);
    a.show.cueLists.push({ id: 'own', name: 'Own', end: 'stop', cues: ['Verse', 'Bridge'].map((n, i) => ({ id: `own${i}`, name: n, fade: 0, advance: { mode: 'manual' }, values: Object.fromEntries(heads.map((id: string) => [id, { intensity: 1, pan: 0.31, tilt: 0.62 }])) })) });
    a.checkpoint(); a.markDirty(0);
  });
  const before = await refs();
  await palette(page, 'Make positions into presets');
  await expect(page.locator('.toast')).toContainText('now go by presets');
  await expect(page.locator('.toast')).toContainText('Ctrl+Z takes it back');
  expect(await refs()).toBe(before + 4);
  expect(await app(page, (a) => a.show.presets.some((p: any) => p.name === 'Verse focus'))).toBe(true);
  await page.locator('body').press('Control+z');
  expect(await refs()).toBe(before);
  // the focus at a venue: saved with it, refocused tonight, back when the venue is picked
  await tab(page, 'Fixtures');
  await saveVenue(page, 'Club');
  // (the position preset the first look's heads go by)
  const pid = await app(page, (a) => (Object.values(a.show.cueLists.flatMap((l: any) => l.cues).find((c: any) => Object.values(c.values ?? {}).some((v: any) => v?.pan?.preset)).values).find((v: any) => v?.pan?.preset) as any).pan.preset);
  const stage = () => page.evaluate((id) => { const p = (window as any).__luxdmx.show.presets.find((x: any) => x.id === id); return JSON.stringify([p.values, p.perFixture ?? {}]); }, pid);
  const club = await stage();
  await page.evaluate((pid) => { const a = (window as any).__luxdmx, p = a.show.presets.find((x: any) => x.id === pid); const id = Object.keys(p.perFixture ?? {})[0]; if (id) p.perFixture[id].pan = 0.123; else p.values.pan = 0.123; a.checkpoint(); a.markDirty(0); }, pid);
  await expect(page.locator('.fl .venue')).toHaveText('Club (changed)');
  await venueMenu(page, /^Club( \(tonight\))?$/);
  expect(await stage()).toBe(club);
});

test('R27-6: next to a house desk: our priority on the wire, the desk keeps its channels, all of it sends nothing; Ctrl+Z', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 4, 0, 'PAR');
  await app(page, (a) => { a.selectFixtures?.(a.show.fixtures.map((f: any) => f.id)); a.show.fixtures.forEach((f: any) => { a.programmer[f.id] = { intensity: 1 }; }); a.engine.refresh(); });
  await expect.poll(async () => (await frames())['0']?.prio).toBe(100);
  await palette(page, 'house desk');
  const d = page.getByRole('dialog', { name: 'Next to a house desk' });
  await d.getByLabel('Priority of universe 0').fill('150');
  await d.getByLabel('Priority of universe 0').press('Tab');
  await expect.poll(async () => (await frames())['0']?.prio).toBe(150);
  // the desk has channel 9 up: we send the first 8
  await d.getByLabel('What the house desk has on universe 0').selectOption('from');
  await d.getByLabel('First channel the house desk has on universe 0').fill('9');
  await d.getByLabel('First channel the house desk has on universe 0').press('Tab');
  await expect(d.getByRole('status')).toContainText('2 of your lights');
  await expect.poll(async () => (await frames())['0']?.ch.length).toBe(8);
  // all of it: nothing goes out on that universe any more
  await d.getByLabel('What the house desk has on universe 0').selectOption('all');
  await page.waitForTimeout(500);
  const n = (await frames())['0'].count;
  await page.waitForTimeout(1500);
  expect((await frames())['0'].count).toBe(n);
  await d.getByRole('button', { name: 'Done' }).click();
  expect(await app(page, (a) => a.show.outputs.yield)).toEqual({ 0: 1 });
  await page.locator('body').press('Control+z');
  await page.locator('body').press('Control+z');
  await page.locator('body').press('Control+z');
  await expect.poll(async () => (await frames())['0']?.ch.length, { timeout: 5000 }).toBeGreaterThan(8);
});

test('R27-9: a song not tonight is passed over, removing one with cues offers not tonight, drag to reorder, saved orders', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  const set = page.getByRole('region', { name: 'Set list' });
  const n0 = await set.locator('.pick').count();
  for (let i = n0; i < 4; i++) await set.getByRole('button', { name: 'Add a song' }).click();
  const names = ['One', 'Two', 'Three', 'Four'];
  await app(page, (a) => { const ss = [...a.show.setlist.before, a.show.timeline, ...a.show.setlist.after]; ['One', 'Two', 'Three', 'Four'].forEach((n, i) => { ss[i].name = n; }); ss[1].items.push({ id: 'cue-two', at: 0, lane: 'fx', do: { do: 'blackout', on: false } }); a.checkpoint(); a.markDirty(0); });
  await set.locator('.pick').first().click();
  await expect(set.locator('.pick .nm')).toHaveText(names);
  // Two: not tonight
  await set.locator('li').nth(1).getByRole('button', { name: /^More for/ }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Not tonight' }).click();
  await expect(set.locator('li').nth(1)).toHaveClass(/skip/);
  await expect(set.locator('li').nth(1)).toContainText('not tonight');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live [data-widget="song-next"]')).toContainText('Three');
  await page.keyboard.press('.');
  await expect(page.locator('.toast')).toContainText('Up next: Three (1 not tonight passed over)');
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  // Two back, then removing it asks: Not tonight keeps it with its cue
  await set.locator('li').nth(1).getByRole('button', { name: /^More for/ }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Tonight again' }).click();
  await expect(set.locator('li').nth(1)).not.toHaveClass(/skip/);
  await set.locator('li').nth(1).getByRole('button', { name: /^More for/ }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Remove/ }).click();
  const ask = page.getByRole('dialog', { name: 'Remove "Two" from the set?' });
  await expect(ask).toContainText('Not tonight keeps it in the set');
  await ask.getByRole('button', { name: 'Not tonight' }).click();
  await expect(set.locator('.pick .nm')).toHaveText(names);
  await expect(set.locator('li').nth(1)).toHaveClass(/skip/);
  expect(await app(page, (a) => a.show.setlist.before[1]?.items.length ?? a.show.timeline.items.length)).toBeGreaterThan(0);
  // dragged: Four to the top
  await set.locator('li').nth(3).dragTo(set.locator('li').nth(0));
  await expect(set.locator('.pick .nm')).toHaveText(['Four', 'One', 'Two', 'Three']);
  await expect(set.locator('li.cur .nm')).toHaveText('Three');            // (the song that's up stays up)
  // saved as the Tuesday set (Two not tonight: left out of it)
  await set.getByRole('button', { name: 'Save or forget set orders' }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Save this order…' }).click();
  const save = page.getByRole('dialog', { name: 'Save this order' });
  await save.getByRole('textbox').fill('Tuesday set');
  await save.getByRole('button', { name: 'Save the order' }).click();
  await expect(page.locator('.toast')).toContainText('Order "Tuesday set" saved: 3 songs');
  // another night, another order; the Tuesday set picked again
  await set.locator('li').nth(0).dragTo(set.locator('li').nth(3));
  await set.locator('li').nth(1).getByRole('button', { name: /^More for/ }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Tonight again' }).click();
  await set.getByLabel('Saved set orders').selectOption('Tuesday set');
  await expect(page.locator('.toast')).toContainText('Order "Tuesday set": 3 songs tonight');
  await expect(set.locator('.pick .nm')).toHaveText(['Four', 'One', 'Three', 'Two']);
  await expect(set.locator('li').nth(3)).toHaveClass(/skip/);
  // kept in the file
  expect(await app(page, (a) => a.show.setlist.orders.map((o: any) => [o.name, o.songs.length]))).toEqual([['Tuesday set', 3]]);
});
