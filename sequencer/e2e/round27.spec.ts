// Round 27, batch A (review 27: the lighting person of a touring band, the same show every night on
// a different house rig every day). Venues give back exactly what was there (colours a white-only
// house light can't show, pixel looks after a Replace before the new venue was saved), a venue
// picked while the show plays asks first, a venue naming a type the show doesn't have is said, a
// file with buttons pointing at lists it doesn't have is put right and said, and one show between
// two laptops stays one show (its id, when it last changed, the day in the file's name, asked
// like a backup when it's here already).
// (The app talks to the box over its web socket: Art-Net and sACN are the box's side, the same for
// all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { openConnected, fresh, resetFake, test, expect, channels, patch, selectAll, full, startTemplate, dialogsLoaded } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const venueMenu = async (page: Page, item: string | RegExp) => {
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: item }).click();
};
async function saveVenue(page: Page, name: string) {
  const another = await page.evaluate(() => !!(window as any).__luxdmx.show.venues?.length);
  await venueMenu(page, another ? 'Save the patch as another venue…' : 'Save the patch as a venue…');
  const d = page.getByRole('dialog', { name: 'Save the patch as a venue' });
  await d.getByRole('textbox').fill(name);
  await d.getByRole('button', { name: 'Save the venue' }).click();
  await expect(page.locator('.fl .venue')).toHaveText(name);
}
// a venue in the menu by its name (the one picked last says "(tonight)")
const pick = (page: Page, name: string) => venueMenu(page, new RegExp(`^${name}( \\(tonight\\))?$`));
const cuesText = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.cueLists));

test('home -> new venue (Replace, not saved) -> home: every cue byte for byte, red on the wire again', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-bar8', 1, 0, 'Bar');
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  // the looks: the bar's two end cells, the PAR red and a warm white
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, [bar, par] = a.show.fixtures;
    a.show.cueLists = [{ id: 'L', name: 'Show', end: 'stop', cues: [] }];
    a.show.cueLists[0].cues = [
      { id: 'q1', name: 'Ends', fade: 0, advance: { mode: 'manual' }, values: { [bar.id]: { intensity: 1, cells: { 0: { color: { r: 1, g: 0, b: 0 } }, 7: { color: { r: 0, g: 0, b: 1 } } } }, [par.id]: { intensity: 1, color: { r: 1, g: 0, b: 0 } } } },
      { id: 'q2', name: 'Warm', fade: 0, advance: { mode: 'manual' }, values: { [par.id]: { intensity: 1, color: { r: 1, g: 0.78, b: 0.5 } } } },
    ];
    a.checkpoint();
  });
  const home = await cuesText(page);
  await saveVenue(page, 'Home');
  // tonight: a house PAR where the bar is, a white-only house light where the PAR is (Replace)
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, [bar, par] = a.show.fixtures;
    a.replaceLights({ [bar.id]: 100 }, a.types.get('gen-drgb'), '');
    a.replaceLights({ [par.id]: 120 }, a.types.get('gen-cct'), '');
  });
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[0].values)).not.toEqual(JSON.parse(home)[0].cues[0].values);
  await expect(page.locator('.fl .venue')).toHaveText('Home (changed)');
  // Home picked again, the new rig not saved anywhere
  await pick(page, 'Home');
  await expect(page.locator('.toast')).toContainText('Home: every light on its address there');
  expect(await cuesText(page)).toBe(home);
  const types = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.name, f.typeId, f.address]));
  expect(types.map((t: unknown[]) => t[1])).toEqual(['gen-bar8', 'gen-drgb']);
  expect(types[0][0]).toBe('Bar');                      // (its own name again, not the house PAR's)
  // and it plays as it did: the PAR red on its own address
  const parAt = types[1][2] as number;
  await page.evaluate(() => (window as any).__luxdmx.engine.go('L'));
  await expect.poll(async () => (await channels(0, parAt + 3)).slice(parAt - 1, parAt + 3)).toEqual([255, 255, 0, 0]);
});

test('a venue picked while the show plays asks: blind keeps the wire, Cancel changes nothing, On stage now moves the lights', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'Own');
  await saveVenue(page, 'Club');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[0].address = 20; a.engine.refresh(); });
  await saveVenue(page, 'Hall');
  await pick(page, 'Club');
  await expect(page.locator('.toast')).toContainText('Club: every light on its address there');   // (nothing playing: no question)
  await selectAll(page); await full(page);
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(255);
  // Cancel: nothing moves
  await pick(page, 'Hall');
  let ask = page.getByRole('dialog', { name: 'Go to Hall while the show is on stage?' });
  await expect(ask).toContainText('whatever hangs on those addresses tonight gets the looks');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.fl .venue')).toHaveText('Club');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].address)).toBe(1);
  // blind: the patch is the hall's, the stage keeps what it had
  await pick(page, 'Hall');
  ask = page.getByRole('dialog', { name: 'Go to Hall while the show is on stage?' });
  await ask.getByRole('button', { name: 'Pick it blind' }).click();
  await expect(page.locator('.fl .venue')).toHaveText('Hall');
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.toast')).toContainText('Blind: the stage has the look it had');
  await page.waitForTimeout(600);
  const wire = await channels(0, 20);
  expect([wire[0], wire[19]]).toEqual([255, 0]);
  // On stage now: straight to the new addresses
  await page.locator('.top .out').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Go on stage' }).click();
  await expect.poll(async () => (await channels(0, 20))[19]).toBe(255);
  await pick(page, 'Club');
  await page.getByRole('dialog', { name: 'Go to Club while the show is on stage?' }).getByRole('button', { name: 'On stage now' }).click();
  await expect.poll(async () => { const c = await channels(0, 20); return [c[0], c[19]]; }).toEqual([255, 0]);
});

test('a venue naming a fixture type the show does not have: that light is not here tonight there, and it is said', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await saveVenue(page, 'Club');
  await saveVenue(page, 'Hall');
  await page.evaluate(() => { const a = (window as any).__luxdmx, v = a.show.venues.find((x: any) => x.name === 'Hall'); v.patch[a.show.fixtures[0].id] = { u: 0, a: 100, t: 'user/gone-par', m: '8ch' }; a.checkpoint(); });
  await pick(page, 'Club');
  await page.getByRole('dialog', { name: 'Save the changes to Hall first?' }).getByRole('button', { name: 'Cancel' }).click();
  await pick(page, 'Hall');
  await expect(page.getByText("PAR: its fixture type for Hall isn't in this show, so it is not here tonight. Give it a type (Replace) and save Hall again.")).toBeVisible();
  await expect(page.locator('.fl li[data-fixture="PAR"] .chip.away')).toHaveCount(1);
  await expect(page.locator('.fl .venue')).toHaveText('Hall');                 // (not "(changed)")
});

test('a file whose buttons and timeline point at a list it does not have: put right on open, said', async ({ page }) => {
  await fresh(page);
  const text = await page.evaluate(() => {
    const a = (window as any).__luxdmx, s = JSON.parse(a.fileText());
    s.meta.name = 'Hand edited'; delete s.meta.id;
    s.pages = [{ id: 'pg', name: 'Gig', widgets: [{ id: 'w1', type: 'list', list: 'gone' }, { id: 'w2', type: 'list', list: 'gone2' }] }];
    s.timeline = { name: 'Song', duration: 60, bpm: 120, items: [{ id: 'i1', at: 1, lane: 'list:gone', do: { do: 'goto', list: 'gone', cue: 'c' } }] };
    return JSON.stringify(s);
  });
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: 'hand.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.toast')).toContainText('Pointed at something that isn\'t in the show, taken off: 2 buttons, 1 moment on the timeline');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.pages[0].widgets.length)).toBe(0);
});

test('one show between two laptops: the day in the file name; the same file opens that show; an older copy is asked about, Keep both or Replace', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page);
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await startTemplate(page, 'Bar');
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.show.meta.name = 'Tour'; a.checkpoint(); await a.flushSave(); });
  await page.locator('.top .show').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), shows.getByRole('button', { name: 'Save as file' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^Tour \d{4}-\d\d-\d\d \d\d\.\d\d\.luxdmx\.json$/);
  const file = test.info().outputPath('tour.luxdmx.json');
  await dl.saveAs(file);
  const { readFile } = await import('node:fs/promises');
  const saved = JSON.parse(await readFile(file, 'utf8'));
  const id = await page.evaluate(() => (window as any).__luxdmx.show.meta.id);
  expect(saved.meta.id).toBe(id);
  expect(saved.meta.changed).toBeTruthy();
  const open = async (show: unknown) => {
    await dialogsLoaded(page); if (!(await shows.isVisible())) await page.locator('.top .show').click();
    await shows.locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles({ name: 'tour.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(show)) });
  };
  const count = () => page.evaluate(async () => { const a = (window as any).__luxdmx; await a.refreshShows(); return a.shows.length; });
  const n0 = await count();
  // the same file: nothing new, said
  await open(saved);
  await expect(page.locator('.toast')).toContainText('"Tour" is here already, just as in the file: that one is open');
  expect(await count()).toBe(n0);
  // a week older, a cue renamed: asked, says it's older; Cancel opens nothing
  const old = JSON.parse(JSON.stringify(saved));
  old.meta.changed = '2026-12-01T18:40:00.000Z';
  old.cueLists[0].cues[0].name = 'OLD COPY';
  await open(old);
  let ask = page.getByRole('dialog', { name: '"Tour" is here already' });
  await expect(ask).toContainText('the file is older than the one here');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.toast')).toContainText('Nothing opened');
  expect(await count()).toBe(n0);
  // Keep both: a show of its own with an id of its own
  await open(old);
  ask = page.getByRole('dialog', { name: '"Tour" is here already' });
  await ask.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.locator('.top .show .name')).toHaveText('Tour (2)');
  expect(await count()).toBe(n0 + 1);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.meta.id)).not.toBe(id);
  // a newer one from FOH: Replace it puts it in the place of "Tour", same id
  const newer = JSON.parse(JSON.stringify(saved));
  newer.meta.changed = '2099-01-01T10:00:00.000Z';
  newer.cueLists[0].cues[0].name = 'From FOH';
  await open(newer);
  ask = page.getByRole('dialog', { name: '"Tour" is here already' });
  await expect(ask).toContainText('the file is newer');
  await ask.getByRole('button', { name: 'Replace it' }).click();
  // (a second word before it goes over the show here, R63-5)
  await page.getByRole('dialog', { name: 'Put the file\'s in place of "Tour"?' }).getByRole('button', { name: 'Replace it' }).click();
  await expect(page.locator('.top .show .name')).toHaveText('Tour');
  expect(await count()).toBe(n0 + 1);
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return [a.show.meta.id, a.show.cueLists[0].cues[0].name]; })).toEqual([id, 'From FOH']);
});
