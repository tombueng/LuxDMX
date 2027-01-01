// Review 50: a show travels. Built at home, played at a friend's party or a club: another box at
// the same address or another one (R50-1), lights without the white or amber LED the looks use
// (R50-2), a file from a newer app (R50-3), the home show fitted onto the club's rig and back
// (R50-4), the band's heads brought into the house show by angle (R50-5), a light whose type the
// file doesn't carry (R50-6), a file needing a feature this app lacks (R50-7). The second fake box
// runs on FAKE_PORT + 1. The show files are written by the test and opened in Shows.
import fs from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test, expect, FAKE, fresh, connect, addDevice, resetFake, channels, frames, skipClock, dialogsLoaded } from './helpers';

const PORT_B = Number(process.env.FAKE_PORT ?? 8199) + 1, B = `localhost:${PORT_B}`;
const fw = (host: string, boxId: string) => fetch(`http://${host}/fw?new=1&boxId=${boxId}`, { method: 'POST' });
const oldFw = (host = FAKE) => fetch(`http://${host}/fw?new=0`, { method: 'POST' });
// (a show naming LuxDMX Link: a dead port for it, the Link on this computer is left alone)
const noLink = (page: Page) => page.addInitScript(() => { (globalThis as any).__luxdmxLink = 'ws://127.0.0.1:10/ws'; });
// (fn gets the app: `(a) => a.show...`)
const app = <T>(page: Page, fn: (a: any) => T) => page.evaluate((src) => new Function('a', `return (${src})(a)`)((window as any).__luxdmx), fn.toString()) as Promise<T>;

// a show file as a person's laptop wrote it (what isn't there is filled in on open)
function show(name: string, o: Record<string, unknown>, version = '1.25.0') {
  return { format: 'luxdmx-show', formatVersion: version, minReaderVersion: '1.0.0', requiredFeatures: [], meta: { name, id: `show-${name.toLowerCase().replace(/\W+/g, '-')}` }, fixtureTypes: [], fixtures: [], groups: [], presets: [], cueLists: [], effects: [], pages: [], settings: { bpm: 120 }, outputs: { devices: [] }, extensions: {}, ...o };
}
function write(name: string, s: unknown) {
  const file = test.info().outputPath(name);
  fs.writeFileSync(file, typeof s === 'string' ? s : JSON.stringify(s));
  return file;
}
async function open(page: Page, file: string) {
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await dialogsLoaded(page);
  if (!(await shows.isVisible())) await page.locator('.top .show').click();
  await expect(shows).toBeVisible();
  await shows.locator('input[type=file][accept^=".json"]').setInputFiles(file);
}
const opened = (page: Page, name: string) => expect.poll(() => app(page, (a) => a.show.meta.name), { timeout: 10000 }).toBe(name);
const closeShows = async (page: Page) => { const d = page.getByRole('dialog', { name: 'Shows' }); if (await d.isVisible()) await page.keyboard.press('Escape'); await expect(d).toBeHidden(); };

// Home: two RGBW PARs at 1 and 5, a "Warm white" look the way the White fader makes it
const WARM = { intensity: 1, color: { r: 0, g: 0, b: 0 }, white: 1 };
const home = (devices: { host: string }[] = []) => show('Home', {
  fixtures: [
    { id: 'p1', name: 'PAR 1', typeId: 'gen-rgbw', mode: '', universe: 0, address: 1, x: 0.3, y: 0.5 },
    { id: 'p2', name: 'PAR 2', typeId: 'gen-rgbw', mode: '', universe: 0, address: 5, x: 0.7, y: 0.5 },
  ],
  cueLists: [{ id: 'L', name: 'Main', end: 'stop', cues: [{ id: 'c1', name: 'Warm white', values: { p1: WARM, p2: WARM }, fade: 0, advance: { mode: 'manual' } }] }],
  outputs: { devices },
});

// At home: on stage with the box, "Warm white" up; then the laptop goes (the tab and the box's window)
async function homeOnStage(page: Page) {
  await fresh(page);
  await open(page, write('home.luxdmx.json', home([{ host: FAKE }])));
  await opened(page, 'Home');
  await closeShows(page);
  await connect(page);                                               // (and on stage, confirmed)
  await app(page, (a) => a.go('L'));
  await skipClock(page, 2);
  await expect.poll(() => channels(0, 4)).toEqual([0, 0, 0, 255]);
  // (what plays is kept for a cold start)
  await expect.poll(() => app(page, (a) => !!JSON.parse(localStorage.getItem(`luxdmx.seq.lastplay.${a.showId}`) ?? '{}').data?.boxes?.length)).toBe(true);
  for (const p of page.context().pages()) await p.close();
}
async function reopen(page: Page) {
  const p2 = await page.context().newPage();
  await p2.goto('/');
  await expect.poll(() => p2.evaluate(() => !!(window as any).__luxdmx?.started), { timeout: 20000 }).toBe(true);
  await expect(p2.locator('.toast', { hasText: 'Back on as it was' })).toContainText('Connect the box to send it');
  return p2;
}
const output = (page: Page) => app(page, (a) => a.output);
const sent = async (host = FAKE) => Object.values(await frames(host)).reduce((n, f) => n + f.count, 0);

test.describe('R50-1 a show reopened goes back on stage only with its own box', () => {
  test.afterEach(async () => { await oldFw(); await resetFake(); });

  test('the same box (its id) at home: one Connect and it carries on', async ({ page }) => {
    await resetFake(); await fw(FAKE, 'a1a1a1a1a1a1');
    await homeOnStage(page);
    const p2 = await reopen(page);
    expect(await output(p2)).toBe('blind');                          // (waiting for its box: nothing goes out)
    await resetFake(); await fw(FAKE, 'a1a1a1a1a1a1');
    const [pop] = await Promise.all([p2.waitForEvent('popup'), p2.locator('.lost').getByRole('button', { name: 'Connect', exact: true }).click()]);
    await pop.locator('#allow').click({ timeout: 5000 }).catch(() => { /* a box's window that asks nothing */ });
    await expect.poll(() => output(p2)).toBe('live');
    await expect.poll(() => channels(0, 4)).toEqual([0, 0, 0, 255]);
  });

  test('another box at the same address (the friend\'s): stays blind, nothing goes out, said; Carry on asks first', async ({ page }) => {
    await resetFake(); await fw(FAKE, 'a1a1a1a1a1a1');
    await homeOnStage(page);
    const p2 = await reopen(page);
    await resetFake(); await fw(FAKE, 'b2b2b2b2b2b2');
    const [pop] = await Promise.all([p2.waitForEvent('popup'), p2.locator('.lost').getByRole('button', { name: 'Connect', exact: true }).click()]);
    await pop.locator('#allow').click({ timeout: 5000 }).catch(() => { /* */ });
    const warn = p2.locator('.toast', { hasText: `Another box answers at ${FAKE} now` });
    await expect(warn).toContainText('not the one "Home" was on stage with. It stays blind: nothing goes out to it until you say so.');
    await expect.poll(() => app(p2, (a) => a.bridges.find((b: any) => b.host === a.show.outputs.devices[0].host)?.boxId)).toBe('b2b2b2b2b2b2');
    expect(await output(p2)).toBe('blind');
    // (before: 15 frames of the home look the moment it connected)
    await p2.waitForTimeout(1500);                                   // (a "nothing happens": a few frames' worth)
    expect(await sent()).toBe(0);
    await warn.getByRole('button', { name: 'Carry on on stage' }).click();
    const ask = p2.getByRole('dialog', { name: 'Send to the stage?' });
    await ask.getByRole('button', { name: 'Go on stage' }).click();
    await expect.poll(() => output(p2)).toBe('live');
    await expect.poll(() => channels(0, 4)).toEqual([0, 0, 0, 255]);
  });

  test('a box at another address: not taken for the home one, blind until asked', async ({ page }) => {
    await resetFake();
    await homeOnStage(page);
    let b: ChildProcess | undefined;
    try {
      b = spawn('node', ['test/fake-luxdmx.mjs', String(PORT_B), '0,1'], { stdio: 'ignore' });
      await expect.poll(async () => { try { return (await fetch(`http://${B}/info.json`)).ok; } catch { return false; } }, { timeout: 10000 }).toBe(true);
      const p2 = await reopen(page);
      const pop = await addDevice(p2, B);
      await pop!.locator('#allow').click();
      await expect(p2.locator('.toast', { hasText: `isn't the box "Home" was on stage with` })).toContainText('It stays blind');
      expect(await output(p2)).toBe('blind');
      await p2.waitForTimeout(1500);                                 // (a "nothing happens": a few frames' worth)
      expect(await sent(B)).toBe(0);                                 // (before: 9 frames of the home look at Allow)
    } finally { b?.kill('SIGKILL'); }
  });
});

test('R50-2 a white look on an RGB PAR: white made from red, green and blue, said; the RGBW PAR as before', async ({ page }) => {
  await resetFake();
  await fresh(page);
  await open(page, write('home.luxdmx.json', home()));
  await opened(page, 'Home');
  await closeShows(page);
  await connect(page, await addDevice(page));
  // PAR 1 swapped for an RGB PAR in its patch
  await page.locator('[data-fixture="PAR 1"]').dblclick();
  const patch = page.getByRole('dialog', { name: 'Patch: PAR 1' });
  await patch.getByLabel('Fixture type').selectOption('gen-rgb');
  await expect(page.locator('.toast')).toContainText('White made from RGB on 1 light');
  await page.keyboard.press('Escape');
  await app(page, (a) => a.go('L'));
  await skipClock(page, 2);
  // PAR 1 (RGB at 1), PAR 2 (RGBW at 5): before, PAR 1 was 0, 0, 0
  await expect.poll(() => channels(0, 8)).toEqual([255, 255, 255, 0, 0, 0, 0, 255]);
});

test('R50-3 a file from a newer app: its newer values kept, said once, saved as marked by this one', async ({ page }) => {
  await noLink(page);
  await fresh(page);
  const s = home([{ host: 'link', proto: 'artnet', protos: { 2: 'kinet' } } as never]) as any;
  Object.assign(s, { formatVersion: '1.31.0', hologram: { on: true } });
  s.meta = { name: 'From the future', id: 'future-1' };
  s.settings = { bpm: 120, stage3d: { room: 'stadium', act: 'choir' } };
  Object.assign(s.cueLists[0], { priority: 'urgent', restart: 'random' });
  s.pages = [{ id: 'pg', name: 'Songs', widgets: [{ id: 'w1', type: 'song', do: 'loop', label: 'Loop it' }] }];
  await open(page, write('future.luxdmx.json', s));
  await opened(page, 'From the future');
  await expect(page.locator('.toast', { hasText: 'From the future' }).filter({ hasText: 'from a newer app (format 1.31.0)' }))
    .toContainText(`the 3D room "stadium" shows as the big stage here`);
  const out = JSON.parse(await app(page, (a) => a.fileText()));
  expect(out.formatVersion).toBe('1.31.0');
  expect(out.extensions['org.luxdmx.savedByOlder']).toMatchObject({ formatVersion: '1.26.0' });
  expect(out.settings.stage3d).toMatchObject({ room: 'stadium', act: 'choir' });   // (before: {})
  expect(out.cueLists[0]).toMatchObject({ priority: 'urgent', restart: 'random' });
  expect(out.outputs.devices[0].protos).toEqual({ 2: 'kinet' });
  expect(out.pages[0].widgets.map((w: any) => w.do)).toEqual(['loop']);
  expect(out.hologram).toEqual({ on: true });
});

test('R50-4 my show on the club\'s rig: Home kept as a venue, the rest not here tonight, one click back', async ({ page }) => {
  await fresh(page);
  const club = show('Club', { fixtures: [{ id: 'c1', name: 'Club PAR', typeId: 'gen-rgb', mode: '', universe: 1, address: 1, x: 0.3, y: 0.5 }] });
  await open(page, write('club.luxdmx.json', club));
  await opened(page, 'Club');
  await closeShows(page);
  await open(page, write('home.luxdmx.json', home()));
  await opened(page, 'Home');
  await closeShows(page);
  const patch = () => app(page, (a) => a.show.fixtures.map((f: any) => `${f.name}:${f.typeId}@${f.universe}.${f.address}${f.absent ? ' (not here)' : ''}`));
  const was = await patch();
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: /Play it on another show's rig/ }).click();
  const d = page.getByRole('dialog', { name: 'Play this show on the rig here' });
  await expect(d.getByRole('row', { name: /PAR 2/ })).toContainText('not here tonight, kept');
  await d.getByRole('button', { name: 'Fit it' }).click();
  const said = page.locator('.toast', { hasText: 'On the rig of "Club"' });
  await expect(said).toContainText('Not here tonight: PAR 2');
  await expect(said).toContainText('White made from RGB on 1 light');
  await expect(said).toContainText('Your own patch is the venue Home, this one Club');
  // (before: PAR 2 removed with its part of the look, no venue)
  expect(await patch()).toEqual(['PAR 1:gen-rgb@1.1', 'PAR 2:gen-rgbw@0.5 (not here)']);
  expect(await app(page, (a) => JSON.stringify(a.show.cueLists[0].cues[0].values.p2))).toBe(JSON.stringify(WARM));
  await said.getByRole('button', { name: 'Back to Home' }).click();
  expect(await patch()).toEqual(was);
  expect(await app(page, (a) => (a.show.venues ?? []).map((v: any) => v.name))).toEqual(['Home', 'Club']);
});

test('R50-4 taking the left-out lights out is asked first', async ({ page }) => {
  await fresh(page);
  await open(page, write('club.luxdmx.json', show('Club', { fixtures: [{ id: 'c1', name: 'Club PAR', typeId: 'gen-rgb', mode: '', universe: 1, address: 1, x: 0.3, y: 0.5 }] })));
  await opened(page, 'Club');
  await closeShows(page);
  await open(page, write('home.luxdmx.json', home()));
  await opened(page, 'Home');
  await closeShows(page);
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: /Play it on another show's rig/ }).click();
  const d = page.getByRole('dialog', { name: 'Play this show on the rig here' });
  await d.getByLabel(/Take the 1 light left out out of the show/).check();
  await d.getByRole('button', { name: 'Fit it' }).click();
  const ask = page.getByRole('dialog', { name: 'Take PAR 2 out of the show?' });
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect(await app(page, (a) => a.show.fixtures.length)).toBe(2);
  await d.getByRole('button', { name: 'Fit it' }).click();
  await page.getByRole('dialog', { name: 'Take PAR 2 out of the show?' }).getByRole('button', { name: 'Take them out' }).click();
  await expect.poll(() => app(page, (a) => a.show.fixtures.map((f: any) => f.name))).toEqual(['PAR 1']);
});

test('R50-5 the band\'s heads brought into the house show go by angle', async ({ page }) => {
  await fresh(page);
  const head = (id: string, deg: number[], address: number) => ({ id, name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address, x: 0.5, y: 0.3, panDeg: deg[0], tiltDeg: deg[1] });
  await open(page, write('band.luxdmx.json', show('Band heads', { fixtures: [head('bh', [630, 230], 100)],
    cueLists: [{ id: 'Lb', name: 'Heads set', end: 'stop', cues: [{ id: 'q', name: 'Aim', values: { bh: { intensity: 1, pan: 0.25, tilt: 0.9 } }, fade: 0, advance: { mode: 'manual' } }] }] })));
  await opened(page, 'Band heads');
  await closeShows(page);
  await open(page, write('house.luxdmx.json', show('House heads', { fixtures: [head('hh', [540, 270], 1)] })));
  await opened(page, 'House heads');
  await closeShows(page);
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: 'Bring in from another show…' }).click();
  const d = page.getByRole('dialog', { name: 'Bring in from another show' });
  await d.getByLabel('Bring in from').selectOption({ label: 'Band heads' });
  await d.getByRole('checkbox', { name: /Heads set/ }).check();
  await d.getByRole('button', { name: 'Bring them in' }).click();
  const v = await app(page, (a) => a.show.cueLists.find((l: any) => l.name === 'Heads set').cues[0].values.hh);
  expect(v.pan).toBeCloseTo(0.2083, 4);                              // (before: 0.25, 22 degrees off)
  expect(v.tilt).toBeCloseTo(0.8407, 4);                             // (before: 0.9, 16 degrees off)
});

test('R50-6 a light whose type the file lacks: said, marked "type missing" with a fix, and it takes its channels', async ({ page }) => {
  await fresh(page);
  const s = home() as any;
  s.meta = { name: 'Unknown types', id: 'unknown-types' };
  s.fixtures.push({ id: 'u1', name: 'Mystery head', typeId: 'ofl:acme/mystery-head', mode: '12 ch', universe: 0, address: 20, x: 0.5, y: 0.3 },
    { id: 'u2', name: 'Dimmer on top', typeId: 'gen-dimmer', mode: '', universe: 0, address: 25, x: 0.2, y: 0.9 });
  await open(page, write('unknown.luxdmx.json', s));
  await opened(page, 'Unknown types');
  const warn = page.locator('.toast', { hasText: 'doesn\'t carry' });
  await expect(warn).toContainText('A light has a type "Unknown types" doesn\'t carry: Mystery head (ofl:acme/mystery-head). It stays dark and keeps its address.');
  await closeShows(page);
  const row = page.locator('[data-fixture="Mystery head"]');
  await expect(row).toContainText('type missing: ofl:acme/mystery-head');
  // (before: no footprint, the dimmer inside its 12 channels was no clash)
  await expect(row).toHaveClass(/clash/);
  await expect(page.locator('[data-fixture="Dimmer on top"]')).toHaveClass(/clash/);
  await row.getByRole('button', { name: 'type missing' }).click();
  const r = page.getByRole('dialog', { name: 'Another light for Mystery head' });
  await expect(r.getByRole('status').first()).toContainText('Its type, ofl:acme/mystery-head, isn\'t in this show');
  await expect(r.getByLabel('Find the new light')).toHaveValue('acme mystery head');
});

test('R50-7 a file needing a feature this app lacks says its name and offers the update', async ({ page }) => {
  await fresh(page);
  const s = home() as any;
  s.requiredFeatures = ['hologram'];
  await open(page, write('needs-holo.luxdmx.json', s));
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await expect(shows).toContainText(`"needs-holo.luxdmx.json" uses a feature this LuxDMX Sequencer doesn't have (hologram)`);
  await expect(shows).toContainText('Nothing here changed');
  await expect(shows.getByRole('button', { name: /Update now|Stop staying, update now/ })).toBeVisible();
  expect(await app(page, (a) => a.show.meta.name)).not.toBe('Home');
});
