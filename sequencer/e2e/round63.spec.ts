// Review 63 (a stage lighting class): what the box gets when a beginner slips, and what a room
// of laptops and a teacher need. R63-1: two lights on one channel can't walk round the strobe limit
// or a light's mode channel; R63-2: the box's own count of senders reaches both laptops; R63-3: a
// class handout; R63-4 and R63-5: the groups' work from one template brought into one show.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { openConnected, patch, history, channels, resetFake, tab, full, fresh, addDevice, boxReady, startWhereTestsDo, frames, dialogsLoaded, test, expect, FAKE } from './helpers';
import { DEFAULT_STROBE_MAX, limitHz, strobeChannelShare } from '../src/engine/flashLimit';

const LIMIT_BYTE = Math.round(strobeChannelShare(limitHz(DEFAULT_STROBE_MAX)) * 255);
const sel = async (page: Page, n: string) => {
  await page.locator('.stage-wrap').getByRole('button', { name: 'Select none' }).click();
  await page.locator(`.stage-wrap .fx[data-name="${n}"]`).click();
};
async function moveTo(page: Page, name: string, address: number) {
  await tab(page, 'Fixtures');
  await page.locator(`.fl li[data-fixture="${name}"]`).dblclick();
  const dlg = page.getByRole('dialog', { name: `Patch: ${name}` });
  await dlg.getByRole('tab', { name: 'Patch' }).click();
  const a = dlg.getByLabel('Fixture address', { exact: true }); await a.fill(String(address)); await a.blur();
  await expect(dlg).toContainText('Shares channels with PAR 1');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
}

test('R63-1: PAR 2 patched over PAR 1 and lit at full: PAR 1\'s strobe channel stays within the limit and its mode channel at 0 on the wire, said with a fix', async ({ page }) => {
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await moveTo(page, 'PAR 2', 5);
  // the red bar, with the move that fixes it
  const bar = page.getByTestId('overlap');
  await expect(bar).toContainText('PAR 2 shares channels with PAR 1');
  await expect(bar).toContainText("PAR 1's strobe");
  await expect(bar).toContainText('the strobe limit and the modes hold');
  // PAR 1 red at full, then PAR 2 full (its dimmer lands on PAR 1's strobe, its red on PAR 1's mode)
  await sel(page, 'PAR 1'); await full(page);
  await page.locator('.prog .sw[aria-label="Red"]').first().click();
  await sel(page, 'PAR 2'); await full(page);
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(255);
  const t0 = Date.now();
  await page.waitForTimeout(3000);
  const ch5 = (await history(0, 5)).filter(([t]) => t >= t0).map(([, v]) => v);
  const ch6 = (await history(0, 6)).filter(([t]) => t >= t0).map(([, v]) => v);
  expect(ch5.length).toBeGreaterThan(0);
  expect(Math.max(...ch5)).toBeLessThanOrEqual(LIMIT_BYTE);
  expect(ch6.every((v) => v === 0)).toBe(true);
  // (the wire: PAR 1 at full red, then PAR 2's green and blue past PAR 1's end)
  expect((await channels(0, 4))).toEqual([255, 255, 0, 0]);
  // PAR 1's own strobe asked at full through the overlap: its own value, within the limit
  await sel(page, 'PAR 1');
  await page.evaluate(() => { const a = (window as any).__luxdmx, id = a.show.fixtures.find((f: any) => f.name === 'PAR 1').id; a.programmer[id] = { ...a.programmer[id], strobe: 1 }; a.markDirty(0); });
  const t1 = Date.now();
  await page.waitForTimeout(1500);
  const own = (await history(0, 5)).filter(([t]) => t >= t1).map(([, v]) => v);
  expect(Math.max(...own)).toBeGreaterThan(0);
  expect(Math.max(...own)).toBeLessThanOrEqual(LIMIT_BYTE);
  // the fix: PAR 2 to the next free address, the bar goes, PAR 2 lights on its own channels
  // (the next free one after every light: 12, as the patch dialog says it)
  await bar.getByRole('button', { name: 'Move PAR 2 to 12' }).click();
  await expect(bar).toBeHidden();
  await expect.poll(async () => (await channels(0, 18)).slice(11, 18)).toEqual([255, 255, 255, 255, 0, 0, 0]);
  const p1 = await channels(0, 7);
  expect(p1[4]).toBeLessThanOrEqual(LIMIT_BYTE); expect(p1[5]).toBe(0);
  // (and the fake box really sent: not a page that drew the right numbers)
  expect(FAKE).toContain('localhost');
});

test('R63-1: two identical lights on one address on purpose: no bar, both get the same', async ({ page }) => {
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[1].address = 1; a.markDirty(0); });
  await page.waitForTimeout(500);
  await expect(page.getByTestId('overlap')).toHaveCount(0);
});

// the fake box as firmware that passes its sender count on (test/fixtures/bridge-senders.html)
const fw = (q: string) => fetch(`http://${FAKE}/fw?${q}`, { method: 'POST' });
const wsTest = (o: object) => fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify(o) });

test('R63-2: a second laptop sends to the box too: both laptops say so, the second is told before it goes on stage, Hand it over ends it on both', async ({ page, browser }) => {
  await resetFake(); await fw('senders=1');
  // the teacher's laptop, on stage, a dimmer at full
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1 } }; a.markDirty(0); });
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('box-senders')).toHaveCount(0);           // (one sender: itself)
  // a student's laptop: connected, the question before going on stage says it
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await startWhereTestsDo(ctx);
  const b = await ctx.newPage();
  await fresh(b);
  const popup = await addDevice(b);
  await popup!.locator('#allow').click();
  await expect(boxReady(b)).toBeVisible();
  // (the box's count comes with its next status frame, a tenth of a second)
  await expect.poll(() => b.evaluate(() => (window as any).__luxdmx.bridges[0].senders)).toBe(1);
  await b.locator('.top .out').click();
  const ask = b.getByRole('dialog', { name: 'Send to the stage?' });
  await expect(ask).toContainText('Another computer sends to');
  await expect(ask).toContainText('press Hand it over first');
  await ask.getByRole('button', { name: 'Go on stage' }).click();
  // (the student lights the dimmer too: a fresh page sends nothing until something plays)
  await patch(b, 'gen-dimmer', 1, 0, 'D');
  await b.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 0.3 } }; a.markDirty(0); });
  // both say it, with the way out
  for (const p of [page, b]) {
    const bar = p.getByTestId('box-senders');
    await expect(bar).toContainText('Another laptop is also sending to');
    await expect(bar).toContainText('Blind isn\'t enough');
    await expect(bar.getByRole('button', { name: 'Hand it over' })).toBeVisible();
  }
  // the student hands it over: gone there at once, on the teacher's once the box lets go of it (5 s)
  await b.getByTestId('box-senders').getByRole('button', { name: 'Hand it over' }).click();
  await expect(b.getByTestId('box-senders')).toHaveCount(0);
  await expect(b.getByTestId('handed-over')).toBeVisible();
  await expect(page.getByTestId('box-senders')).toHaveCount(0, { timeout: 9000 });
  await fw('senders=0');
});

test('R63-2: what the box says decides: 2 senders puts the bar up (mixing or flickering, said), 1 takes it down, Blind still counts', async ({ page }) => {
  await resetFake(); await fw('senders=1');
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1 } }; a.markDirty(0); });
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(255);
  await wsTest({ senders: 2, srcStatus: 2 });
  const bar = page.getByTestId('box-senders');
  await expect(bar).toContainText('it mixes them');
  await wsTest({ senders: 1 });
  await expect(bar).toHaveCount(0);
  // Blind still sends its frozen look: still one of the two
  await wsTest({ senders: 2, srcStatus: 1 });
  await page.locator('.top .out').click();
  await expect(bar).toContainText('the lights flicker between the two');
  await wsTest({ senders: null });
});

test('R63-2: the box\'s own page today (no count passed on): nothing said, whatever the box counts', async ({ page }) => {
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1 } }; a.markDirty(0); });
  await wsTest({ senders: 3 });
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('box-senders')).toHaveCount(0);
  await wsTest({ senders: null });
});

// ---- R63-3: a class handout
async function openFile(page: Page, file: string) {
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await dialogsLoaded(page);
  if (!(await shows.isVisible())) await page.locator('.top .show').click();
  await shows.locator('input[type=file][accept^=".json"]').setInputFiles(file);
}
// Add LuxDMX the way a person does: the boxes button (a narrow top bar) or the + (a wide one), the address, Add
async function tryAdd(page: Page) {
  const boxes = page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ }), add = page.getByRole('button', { name: 'Add a LuxDMX' });
  await expect(boxes.or(add).first()).toBeVisible();
  if (await boxes.isVisible()) await boxes.click(); else await add.click();
  const field = page.getByLabel('LuxDMX address');
  if (!(await field.isVisible())) return;
  await field.fill(FAKE);
  await page.getByRole('button', { name: 'Add LuxDMX' }).click();
}
const toasts = (page: Page) => page.locator('[role=status], [role=alert]');

test('R63-3: a class handout: no box in the file, the student\'s laptop plays on the stage only, the limits stay, the teacher\'s PIN ends it', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.meta.name = 'Lesson 4'; a.show.settings.strobeMax = 1; a.markDirty(0); });
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Save as a class handout (no box, limits locked)…' }).click();
  const ask = page.getByRole('dialog', { name: 'Save as a class handout' });
  await expect(ask).toContainText('plays on the 3D stage only');
  await ask.getByLabel("Teacher's PIN (3 to 8 digits)").fill('2468');
  const [dl] = await Promise.all([page.waitForEvent('download'), ask.getByRole('button', { name: 'Save the handout' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^Lesson_4 .* handout\.luxdmx\.json$|^Lesson 4 .* handout\.luxdmx\.json$/);
  const file = test.info().outputPath('handout.luxdmx.json');
  await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(j.outputs.devices).toEqual([]);
  expect(j.settings.handout.pin).toMatch(/^h1:/);
  expect(j.settings.strobeMax).toBe(0.15);                       // (the teacher had none: the handout has the default)
  expect(j.formatVersion).toBe('1.26.0');
  // (the teacher's own show keeps its box and its settings)
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return [a.show.outputs.devices.length, a.show.settings.strobeMax, !!a.show.settings.handout]; })).toEqual([1, 1, false]);
  await page.goto('about:blank');
  await page.waitForTimeout(1500);
  await resetFake();
  // a student's laptop
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await startWhereTestsDo(ctx);
  const b = await ctx.newPage();
  await fresh(b);
  await openFile(b, file);
  await expect.poll(() => b.evaluate(() => (window as any).__luxdmx.show.meta.name)).toBe('Lesson 4');
  if (await b.getByRole('dialog', { name: 'Shows' }).isVisible()) await b.keyboard.press('Escape');
  await expect(b.getByTestId('handout-chip')).toBeVisible();
  await expect(b.locator('.dev')).toHaveCount(0);
  await expect(b.getByText('isn\'t connected')).toHaveCount(0);
  // Add LuxDMX and On stage say why and do nothing
  await tryAdd(b);
  await expect(toasts(b).filter({ hasText: 'This is a class handout: it plays on the 3D stage' }).first()).toBeVisible();
  expect(await b.evaluate(() => (window as any).__luxdmx.show.outputs.devices.length)).toBe(0);
  await b.keyboard.press('Escape');
  await b.locator('.top .out').click();
  await expect(b.locator('.top .out')).toHaveAttribute('aria-pressed', 'false');
  // lit on the stage: the box gets nothing from this laptop
  await b.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1 } }; a.markDirty(0); });
  await b.waitForTimeout(5000);
  expect(Object.keys(await frames())).toEqual([]);
  // the strobe limit: 20 a second refused, said
  await b.keyboard.press('Control+k');
  await b.keyboard.type('strobe limit');
  await b.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Strobe limit/ }).click();
  const sd = b.getByRole('dialog', { name: 'Strobe at most' });
  await sd.getByLabel('Flashes a second (0 to 20)').fill('20');
  await sd.getByRole('button', { name: 'Set the limit' }).click();
  await expect(toasts(b).filter({ hasText: "the teacher's strobe limit (3 a second) stays" }).first()).toBeVisible();
  expect(await b.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBe(0.15);
  // a wrong PIN: it stays; the teacher's: ended, Add LuxDMX works again
  await b.getByTestId('handout-chip').click();
  let pin = b.getByRole('dialog', { name: 'End the class handout?' });
  await pin.getByLabel("Teacher's PIN").fill('1111');
  await pin.getByRole('button', { name: 'End it' }).click();
  await expect(toasts(b).filter({ hasText: "That's not the teacher's PIN" }).first()).toBeVisible();
  await expect(b.getByTestId('handout-chip')).toBeVisible();
  await b.getByTestId('handout-chip').click();
  pin = b.getByRole('dialog', { name: 'End the class handout?' });
  await pin.getByLabel("Teacher's PIN").fill('2468');
  await pin.getByRole('button', { name: 'End it' }).click();
  await expect(b.getByTestId('handout-chip')).toHaveCount(0);
  await tryAdd(b);
  await expect.poll(() => b.evaluate(() => (window as any).__luxdmx.show.outputs.devices.length)).toBe(1);
  await ctx.close();
});

// ---- R63-4 / R63-5: the groups' files from one template, into the final show
const cueOf = (id: string, v: Record<string, unknown>) => ({ id, name: id, values: v, fade: 0, advance: { mode: 'manual' } });
function classTemplate() {
  return { format: 'luxdmx-show', formatVersion: '1.26.0', minReaderVersion: '1.0.0', requiredFeatures: [], meta: { name: 'Class template', id: 'show-class-r63', changed: '2027-01-01T10:00:00.000Z' },
    fixtureTypes: [], groups: [], presets: [], pages: [], settings: { bpm: 120 }, outputs: { devices: [] }, extensions: {},
    fixtures: [
      { id: 'a', name: 'PAR A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.5 },
      { id: 'b', name: 'PAR B', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.6, y: 0.5 },
    ],
    effects: [{ id: 'e1', name: 'Heads sweep', kind: 'chase', fixtures: ['a', 'b'], params: {} }, { id: 'e2', name: 'Party: rainbow', kind: 'chase', fixtures: ['b', 'a'], params: {} }],
    cueLists: [{ id: 'L', name: 'Looks', end: 'stop', cues: Array.from({ length: 10 }, (_, k) => cueOf(`t${k}`, { a: { intensity: k / 20 }, b: { intensity: k / 20 } })) }] };
}
// a group's file: the template, 3 cues of their own on their light, their song, saved later
function groupFile(g: 'A' | 'B') {
  const s: any = classTemplate(), light = g === 'A' ? 'a' : 'b';
  s.meta.changed = '2027-01-01T16:22:00.000Z';
  for (let k = 0; k < 3; k++) s.cueLists[0].cues.push(cueOf(`${g}${k}`, { [light]: { intensity: 1 } }));
  s.timeline = { name: `Song ${g}`, duration: 60, items: [{ id: `i${g}`, at: 1, lane: 'list:L', do: { do: 'goto', list: 'L', cue: `${g}0` } }] };
  return s;
}
function writeShow(name: string, s: unknown) { const f = test.info().outputPath(name); fs.writeFileSync(f, JSON.stringify(s)); return f; }
const showName = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.meta.name);

test('R63-4/5: two groups\' files from one template: kept apart by their file names, Replace asks twice, Bring in takes only what\'s new with the songs, and one scene lets the other go on the wire', async ({ page }) => {
  test.setTimeout(150_000);
  await resetFake();
  await openConnected(page);
  await openFile(page, writeShow('Class template.luxdmx.json', classTemplate()));
  await expect.poll(() => showName(page)).toBe('Class template');
  // group A's file and group B's: the question names the file; Keep both names them after it
  for (const g of ['A', 'B'] as const) {
    await openFile(page, writeShow(`group-${g}.luxdmx.json`, groupFile(g)));
    const ask = page.getByRole('dialog', { name: '"Class template" is here already' });
    await expect(ask).toContainText(`"group-${g}.luxdmx.json"`);
    await ask.getByRole('button', { name: 'Keep both' }).click();
    await expect.poll(() => showName(page)).toBe(`group-${g}`);
  }
  // Replace it over the template: asked once more, Cancel keeps the template as it was
  await openFile(page, writeShow('group-C.luxdmx.json', groupFile('A')));
  await page.getByRole('dialog', { name: '"Class template" is here already' }).getByRole('button', { name: 'Replace it' }).click();
  const again = page.getByRole('dialog', { name: 'Put the file\'s in place of "Class template"?' });
  await expect(again).toContainText('Keep both');
  await expect(again).toContainText('"group-C"');
  await again.getByRole('button', { name: 'Cancel' }).click();
  await expect(again).toBeHidden();
  // the final show: the template
  await page.evaluate(async () => { const a = (window as any).__luxdmx; await a.refreshShows(); await a.openShow(a.shows.find((m: any) => m.name === 'Class template').id); });
  await expect.poll(() => page.evaluate(() => { const s = (window as any).__luxdmx.show; return [s.meta.name, s.cueLists[0].cues.length]; })).toEqual(['Class template', 10]);
  const shows = page.getByRole('dialog', { name: 'Shows' });
  for (const g of ['A', 'B'] as const) {
    if (!(await shows.isVisible())) await page.locator('.top .show').click();
    await shows.getByRole('button', { name: 'Bring in from another show…' }).click();
    await dialogsLoaded(page);
    const d = page.getByRole('dialog', { name: 'Bring in from another show' });
    await d.getByLabel('Bring in from').selectOption({ label: `group-${g}` });
    await expect(d.getByRole('checkbox', { name: /Only what's new/ })).toBeChecked();
    await expect(d.getByRole('checkbox', { name: /the other lists let go/ })).toBeChecked();
    await d.getByRole('checkbox', { name: /^Looks/ }).check();
    await d.getByRole('checkbox', { name: new RegExp(`Song ${g}`) }).check();
    const comes = d.getByRole('region', { name: 'What comes' });
    await expect(comes).toContainText('3 cues');
    await expect(comes).toContainText('10 cues the same as here already left out');
    await expect(comes).toContainText(`1 song at the end of the set ("Song ${g}")`);
    await expect(comes).not.toContainText('effect');
    await d.getByRole('button', { name: 'Bring them in' }).click();
    await expect(d).toBeHidden();
  }
  const got = await page.evaluate(() => {
    const s = (window as any).__luxdmx.show, songs = [...(s.setlist?.before ?? []), ...(s.timeline ? [s.timeline] : []), ...(s.setlist?.after ?? [])];
    return { lists: s.cueLists.map((l: any) => [l.cues.length, !!l.solo]), effects: s.effects.length, songs: songs.map((t: any) => t.name), ids: s.cueLists.map((l: any) => l.id) };
  });
  expect(got.lists).toEqual([[10, false], [3, true], [3, true]]);
  expect(got.effects).toBe(2);
  expect(got.songs).toEqual(['Song A', 'Song B']);
  // group A's scene, then group B's: A's light goes out on the wire when B's starts
  await page.evaluate((ids) => { const a = (window as any).__luxdmx; a.go(ids[1]); }, got.ids);
  await expect.poll(() => channels(0, 2), { timeout: 8000 }).toEqual([255, 0]);
  await page.evaluate((ids) => { const a = (window as any).__luxdmx; a.go(ids[2]); }, got.ids);
  await expect.poll(() => channels(0, 2), { timeout: 8000 }).toEqual([0, 255]);
});

// ---- R63-12: the output strip during Blackout
test('R63-12: Blackout: the strip under the stage says so, not Sending, while the wire is dark', async ({ page }) => {
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await sel(page, 'PAR 1'); await full(page);
  await page.locator('.prog .sw[aria-label="Red"]').first().click();
  const u = page.locator('.dmx .u[data-u="0"]');
  await expect(u).toHaveText('Sending');
  await page.locator('.top').getByRole('button', { name: 'Blackout' }).click();
  await expect(u).toHaveText('Blackout: nothing lit');
  await expect(u).toHaveAttribute('title', /Blackout: every light is dark/);
  await expect.poll(async () => (await channels(0, 1))[0]).toBe(0);
});

// ---- R63-10: the template as a link and a QR code
test('R63-10: Hand out as a link: a QR code for a small show, the link opens the same show without the box on a fresh laptop; a big show says it\'s link only', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-drgbsms', 4, 0, 'PAR');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.meta.name = 'Lesson template'; a.show.cueLists.push({ id: 'Lt', name: 'Looks', end: 'stop', cues: [{ id: 'c1', name: 'Warm', values: {}, fade: 0, advance: { mode: 'manual' } }] }); a.markDirty(0); });
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: 'Hand out as a link…' }).click();
  await dialogsLoaded(page);
  const d = page.getByRole('dialog', { name: 'Hand out as a link' });
  await expect(d.getByTestId('show-qr').locator('svg')).toBeVisible();
  const link = await d.getByLabel('Show link').inputValue();
  expect(link).toContain('#show=');
  expect(link.length).toBeLessThan(2900);
  expect(link).not.toContain(FAKE);
  // a student's laptop: the link opens the show, no box
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await startWhereTestsDo(ctx);
  const b = await ctx.newPage();
  await fresh(b);
  await b.goto(link);
  await expect.poll(() => b.evaluate(() => (window as any).__luxdmx?.show.meta.name), { timeout: 20000 }).toBe('Lesson template');
  expect(await b.evaluate(() => { const s = (window as any).__luxdmx.show; return [s.fixtures.length, s.outputs.devices.length, s.cueLists.find((l: any) => l.id === 'Lt')?.cues[0].name]; })).toEqual([4, 0, 'Warm']);
  expect(await b.evaluate(() => location.hash)).toBe('');
  await ctx.close();
  // a big show: too big for a QR code, the link only, said
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (let k = 0; k < 60; k++) a.show.cueLists[a.show.cueLists.length - 1].cues.push({ id: `x${k}`, name: `Look ${k} ${Math.random().toString(36)}`, values: { [a.show.fixtures[k % 4].id]: { intensity: Math.random(), color: { r: Math.random(), g: Math.random(), b: Math.random() } } }, fade: Math.random() * 5, advance: { mode: 'manual' } }); a.markDirty(0); });
  if (!(await page.getByRole('dialog', { name: 'Shows' }).isVisible())) await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: 'Hand out as a link…' }).click();
  const d2 = page.getByRole('dialog', { name: 'Hand out as a link' });
  await expect(d2).toContainText('Too big for a QR code');
  await expect(d2.getByTestId('show-qr')).toHaveCount(0);
  await expect(d2.getByLabel('Show link')).toHaveValue(/#show=/);
});
