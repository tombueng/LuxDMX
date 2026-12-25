// Round 32, batch B (review 32: a festival stage with guests, and a first-timer from zero), on the
// fake box. The way to a show of one's own stays in sight on the demo; Add in an empty show; a show
// from the Shows list that names other boxes; bright for the sun; guest mode and the house version;
// a guest's show fitted onto the house rig; finding the box; the words a beginner doesn't know.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { channels, expect, keptValue, lockPage, openConnected, patch, resetFake, startTemplate, test } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const app = <T>(page: Page, f: (a: any) => T) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
const AXE = fs.readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
async function contrast(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getComputedTiming().iterations ?? 1) === Infinity), undefined, { timeout: 3000 }).catch(() => {});
  await page.evaluate(AXE);   // (through DevTools: the page's CSP allows no inline script tag, R34-2)
  return page.evaluate(async () => (await (window as any).axe.run(document, { resultTypes: ['violations'] })).violations.map((v: any) => `${v.id}: ${v.nodes.slice(0, 4).map((n: any) => `${n.target.join(' ')} ${n.any?.[0]?.message ?? ''}`).join(' | ')}`));
}

// (the other specs open on the last show: here the app opens as a first visitor's does)
const asVisitor = (page: Page) => page.addInitScript(() => { if (!sessionStorage.getItem('intro.e2e')) { sessionStorage.setItem('intro.e2e', '1'); localStorage.removeItem('luxdmx.seq.startwith'); } });

test('R32-8 the way to a show of one\'s own stays in the top bar after the intro, until it\'s picked; Add in an empty show opens These are my lights, the library one click on', async ({ page }) => {
  test.setTimeout(180_000);
  await asVisitor(page);
  await page.route(/jamendo\.com/, (r) => r.abort());
  await page.goto('/');
  const intro = page.getByRole('status', { name: 'Intro' });
  await expect(intro).toBeVisible({ timeout: 60000 });
  await expect.poll(() => app(page, (a) => a.show.fixtures.length), { timeout: 20000 }).toBeGreaterThan(100);
  // (during the intro its own button; one, not two)
  await expect(page.getByRole('button', { name: /Start my own show|My show/ })).toHaveCount(1);
  await intro.getByRole('button', { name: 'End the intro' }).click();
  await expect(intro).toBeHidden();
  const chip = page.locator('.top').getByRole('button', { name: /Start my own show|My show/ });
  await expect(chip).toBeVisible();
  // (still there a while later: nothing takes it away but a choice)
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await expect(chip).toBeVisible();
  await chip.click();
  const mine = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(mine).toBeVisible({ timeout: 15000 });
  expect(await app(page, (a) => a.show.fixtures.length)).toBe(0);
  await expect(chip).toHaveCount(0);
  // the words have their meaning on them (R32-11): a count of PARs shows Channels and From address
  await mine.getByRole('button', { name: /^One more: .*PAR/ }).first().click();
  await expect(mine.locator('.term[title^="Channel:"]').first()).toBeVisible();
  await expect(mine.locator('.term[title^="Address:"]').first()).toBeVisible();
  // closed, the empty show's Add opens it again; the library is one click from there
  await page.keyboard.press('Escape');
  await expect(mine).toBeHidden();
  await page.getByRole('tab', { name: 'Fixtures' }).click();
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  await expect(mine).toBeVisible();
  await mine.getByRole('button', { name: 'One by one from the library instead' }).click();
  await expect(page.getByRole('dialog', { name: 'Add fixtures' })).toBeVisible();
});

test('R32-7 bright for the sun: a light screen with black words and a bigger GO, kept after a reload, axe clean on Live and Program; Dim and Sun never together', async ({ page }) => {
  test.setTimeout(180_000);                                   // (axe over Live and Program twice: slow on a busy machine)
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const sun = page.locator('.live').getByRole('button', { name: 'Bright for the sun' });
  const goSize = () => page.locator('.strip .go').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await goSize();
  await sun.click();
  await expect(sun).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveClass(/\bsun\b/);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(238, 240, 243)');
  expect(await goSize()).toBeGreaterThan(before);
  expect(await keptValue(page, 'luxdmx.seq.sun')).toBe(true);
  expect(await contrast(page), 'live, sun').toEqual([]);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bsun\b/);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  expect(await contrast(page), 'program, sun').toEqual([]);
  await page.locator('.top .modes').getByRole('tab', { name: 'Console' }).click();
  expect(await contrast(page), 'console, sun').toEqual([]);
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  expect(await contrast(page), 'timeline, sun').toEqual([]);
  await page.locator('.top .show').click();
  expect(await contrast(page), 'shows, sun').toEqual([]);
  await page.keyboard.press('Escape');
  // the moon switches the sun off, the sun the moon
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Dim the screen' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdim\b/);
  await expect(page.locator('html')).not.toHaveClass(/\bsun\b/);
  expect(await keptValue(page, 'luxdmx.seq.sun')).toBe(false);
  await sun.click();
  await expect(page.locator('html')).not.toHaveClass(/\bdim\b/);
  // locked too: the sun is there and takes it back
  await lockPage(page);
  await page.locator('.live').getByRole('button', { name: 'Bright for the sun' }).click();
  await expect(page.locator('html')).not.toHaveClass(/\bsun\b/);
});

test('R32-10 find the box: from the box\'s Add, where the address is, the names tried one at a time from a click and nothing else on the network', async ({ page }) => {
  // (every request the page makes to something that isn't this test's servers: the names it tried)
  const asked: string[] = [];
  await page.context().route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname) && u.protocol.startsWith('http'), (r) => { asked.push(new URL(r.request().url()).hostname); return r.abort(); });
  await openConnected(page);
  // (one box connected: on this width its pill may sit behind the boxes button, its list has the Add)
  const boxes = page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ });
  if (await boxes.isVisible()) await boxes.click(); else await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
  await expect(page.locator('form.pop')).toContainText('dmx-gateway.local');
  await expect(page.locator('form.pop')).not.toContainText('universes');
  await page.getByRole('button', { name: "Can't find your box?" }).click();
  const dlg = page.getByRole('dialog', { name: 'First steps' });
  await expect(dlg.getByRole('tab', { name: 'Find the box' })).toHaveAttribute('aria-selected', 'true');
  await expect(dlg).toContainText('LuxDMX-setup');
  await expect(dlg).toContainText('192.168.4.1');
  await expect(dlg).toContainText('Not found? Check these');
  expect(asked).toEqual([]);                     // (opening it asked nothing of the network)
  const [win] = await Promise.all([page.waitForEvent('popup'), dlg.getByRole('button', { name: 'Try dmx-gateway.local' }).click()]);
  await expect.poll(() => app(page, (a) => a.show.outputs.devices.map((d: any) => d.host))).toContain('dmx-gateway.local');
  await win.close();
  await expect.poll(() => new Set(asked).size).toBeLessThanOrEqual(1);
  expect([...new Set(asked)].every((h) => h === 'dmx-gateway.local')).toBe(true);
  // (the fake box still plays: the house box isn't touched by a try)
  expect(await app(page, (a) => a.bridges.filter((b: any) => b.state === 'ready').length)).toBe(1);
});

test('R32-11 nothing lights up: what the app sees with a fix beside it, Go on stage and Master to full put the dimmers on the wire; the words with a search', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await app(page, (a) => { a.selectAll(); a.set({ intensity: 1 }); a.grandMaster = 0; });
  await page.locator('.top .out').click();                           // (blind)
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: /^First steps/ }).click();
  const dlg = page.getByRole('dialog', { name: 'First steps' });
  await dlg.getByRole('tab', { name: 'Nothing lights up' }).click();
  const row = (t: string | RegExp) => dlg.locator('.checks li', { hasText: t });
  await expect(row('2 lights in the patch')).not.toHaveClass(/bad/);
  await expect(row('Box connected')).not.toHaveClass(/bad/);
  await expect(row(/^.*Blind/)).toHaveClass(/bad/);
  await expect(row('grand master is at 0')).toHaveClass(/bad/);
  await row(/^.*Blind/).getByRole('button', { name: 'Go on stage' }).click();
  await page.getByRole('dialog', { name: 'Send to the stage?' }).getByRole('button', { name: 'Go on stage' }).click();
  await expect(row('On stage')).not.toHaveClass(/bad/);
  await expect.poll(() => channels(0, 2)).toEqual([0, 0]);          // (on stage, the master still down)
  await row('grand master').getByRole('button', { name: 'Master to full' }).click();
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  await expect(row('Master at 100')).not.toHaveClass(/bad/);
  // the room's own steps, and the way to the wiring
  await expect(dlg).toContainText('d001');
  await dlg.getByRole('button', { name: 'Box to light, step by step' }).click();
  await expect(dlg.getByRole('img', { name: /DMX out to the first light/ })).toBeVisible();
  await expect(dlg).toContainText('terminator');
  // words
  await dlg.getByRole('tab', { name: 'Words' }).click();
  await dlg.getByLabel('Find a word').fill('universe');
  await expect(dlg.locator('dt', { hasText: 'Universe' })).toBeVisible();
  await expect(dlg.locator('dt', { hasText: 'Cue' })).toHaveCount(0);
  expect(await contrast(page), 'first steps').toEqual([]);
  // the connection bar says it too, when the box goes
  await page.keyboard.press('Escape');
  await app(page, (a) => { const b = a.bridges[0]; b.lostAt = Date.now(); b.state = 'closed'; a.bridgeRev++; });
  await expect(page.getByRole('button', { name: 'Nothing lights up?' })).toBeVisible();
});

test('R32-4 guest mode: the house says what a guest may do, the patch goes back as the house had it, the guest records into their own list, End guest mode with the PIN puts the house version back on stage', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  // the house's look: both dimmers at half, recorded
  await app(page, (a) => { a.selectAll(); a.set({ intensity: 0.5 }); a.record(); a.release(); });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: 'Guest mode…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Guest mode' });
  await expect(dlg.getByLabel('Record their own cues and lists')).toBeChecked();
  await expect(dlg.getByLabel(/Patch: add or remove/)).not.toBeChecked();
  await expect(dlg.getByLabel(/The boxes and their outputs/)).not.toBeChecked();
  await dlg.getByLabel('Name of the house version').fill('House Friday');
  await dlg.getByLabel('PIN to end guest mode').fill('47');
  await expect(dlg.getByRole('alert')).toHaveText('A PIN is 3 to 8 digits');
  await dlg.getByLabel('PIN to end guest mode').fill('4711');
  await dlg.getByRole('button', { name: 'Start guest mode' }).click();
  await expect(dlg).toBeHidden();
  const chip = page.locator('.top').getByRole('button', { name: 'Guest' });
  await expect(chip).toBeVisible();
  await expect(page.locator('.toast').first()).toContainText('Guest mode: the guest can busk and record their own cues');
  // (pinned in Versions, by its name)
  expect(await app(page, async (a) => { await a.versions.settled(); return a.versions.list.filter((v: any) => v.pinned).map((v: any) => v.label); })).toEqual(['House Friday']);
  // a guest changes an address: put back, said
  await app(page, (a) => { a.checkpoint(); a.show.fixtures[0].address = 40; a.checkpoint(); });
  await expect(page.locator('.toast', { hasText: 'Guest mode: the patch stays as the house has it' })).toBeVisible();
  expect(await app(page, (a) => a.show.fixtures[0].address)).toBe(1);
  // no Add for boxes while a guest has the laptop
  await expect(page.getByRole('button', { name: 'Add a LuxDMX' })).toHaveCount(0);
  // the guest's own look goes into their list, and on the wire
  await app(page, (a) => { a.selectAll(); a.set({ intensity: 1 }); a.record(); });
  expect(await app(page, (a) => a.show.cueLists.map((l: any) => `${l.name}:${l.cues.length}`))).toEqual(['Main:1', 'Guest:1']);
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  // a reload (a power cut) stays in guest mode
  await page.reload();
  await expect(chip).toBeVisible();
  // End: the PIN, then the house version back, still on stage; the house's look plays again with GO
  await chip.click();
  const ask = page.getByRole('dialog', { name: 'End guest mode' });
  await ask.getByLabel(/PIN/).fill('1234');
  await ask.getByRole('button', { name: 'End guest mode' }).click();
  await expect(page.locator('.toast', { hasText: "That isn't the PIN" })).toBeVisible();
  await expect(chip).toBeVisible();
  await chip.click();
  await ask.getByLabel(/PIN/).fill('4711');
  await ask.getByRole('button', { name: 'End guest mode' }).click();
  await expect(page.locator('.toast', { hasText: 'Guest mode ended: back to "House Friday"' })).toBeVisible();
  await expect(chip).toHaveCount(0);
  expect(await app(page, (a) => a.show.cueLists.map((l: any) => `${l.name}:${l.cues.length}`))).toEqual(['Main:1']);
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'true');
  await app(page, (a) => { a.release(); a.go(a.show.cueLists[0].id); });
  await expect.poll(() => channels(0, 2)).toEqual([128, 128]);
});

test("R32-5 a guest's show on the house rig: offered when their file opens, a table to change, the looks on the house's lights, what can't come over said", async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'House PAR');
  await patch(page, 'gen-dimmer', 1, 0, 'House dimmer');
  // (named and placed as the test says: PAR A left, PAR B in the middle, the dimmer right)
  await app(page, async (a) => { a.checkpoint(); a.show.meta.name = 'House'; ['House PAR A', 'House PAR B', 'House dimmer'].forEach((n, i) => { const f = a.show.fixtures[i]; f.name = n; f.x = 0.2 + i * 0.3; f.y = 0.3; }); a.checkpoint(); await a.flushSave(); await a.refreshShows(); });
  // the band's file: two Dimmer+RGB PARs at 100 and 110 and a fog, red in their one look
  const guest = await app(page, (a) => {
    const j = JSON.parse(a.fileText());
    j.meta.id = 'show-band'; j.meta.name = 'Band';
    j.fixtures = [
      { id: 'b1', name: 'Band PAR L', typeId: 'gen-drgb', mode: '', universe: 0, address: 100, x: 0.2, y: 0.3 },
      { id: 'b2', name: 'Band PAR R', typeId: 'gen-drgb', mode: '', universe: 0, address: 110, x: 0.8, y: 0.3 },
      { id: 'bf', name: 'Band fog', typeId: 'gen-fog', mode: '', universe: 0, address: 120, x: 0.5, y: 0.8 },
    ];
    j.groups = []; j.effects = []; j.presets = [];
    j.cueLists = [{ id: 'BL', name: 'Band', end: 'stop', cues: [{ id: 'bq', name: 'Red', values: { b1: { intensity: 1, color: { r: 1, g: 0, b: 0 } }, b2: { intensity: 1, color: { r: 1, g: 0, b: 0 } }, bf: { fog: 1 } }, fade: 0, advance: { mode: 'manual' } }] }];
    return JSON.stringify(j);
  });
  const file = test.info().outputPath('band.luxdmx.json');
  fs.writeFileSync(file, guest);
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.locator('input[type=file][accept^=".json"]').setInputFiles(file);
  const toast = page.locator('.toast', { hasText: 'Opened "Band"' });
  await expect(toast).toContainText(`Its lights aren't the ones of "House": play it on that rig?`);
  await toast.getByRole('button', { name: 'Fit it to the rig here…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Play this show on the rig here' });
  // proposed: PAR on PAR, left to right; the fog left out (the house has none)
  const label = async (n: string) => dlg.getByLabel(`House light for ${n}`).evaluate((s: HTMLSelectElement) => s.selectedOptions[0].textContent);
  expect(await label('Band PAR L')).toMatch(/^House PAR A · Colour light · 0\.1$/);
  expect(await label('Band PAR R')).toMatch(/^House PAR B · Colour light · 0\.4$/);
  expect(await label('Band fog')).toBe('(left out)');
  await expect(dlg.getByRole('row', { name: /Band fog/ })).toContainText('its looks go with it');
  // the right one onto the dimmer instead: its colour is said as lost
  const v = await dlg.getByLabel('House light for Band PAR R').evaluate((s: HTMLSelectElement) => [...s.options].find((o) => o.text.startsWith('House dimmer'))!.value);
  await dlg.getByLabel('House light for Band PAR R').selectOption(v);
  await expect(dlg.getByRole('row', { name: /Band PAR R/ })).toContainText('colour (in 1 look)');
  await dlg.getByRole('button', { name: 'Fit it' }).click();
  await expect(dlg).toBeHidden();
  const said = page.locator('.toast', { hasText: 'On the rig of "House"' });
  await expect(said).toContainText('2 lights carried over, 1 of the house\'s added (dark in these looks). Left out: Band fog. Can\'t be carried over: Band PAR R: colour (in 1 look)');
  expect(await app(page, (a) => a.show.fixtures.map((f: any) => `${f.name}@${f.address}`))).toEqual(['Band PAR L@1', 'Band PAR R@7', 'House PAR B@4']);
  // their red on the house's PAR, the dimmer at full; the house PAR they don't use stays dark
  await app(page, (a) => a.go('BL'));
  await expect.poll(() => channels(0, 7)).toEqual([255, 0, 0, 0, 0, 0, 255]);
  // one Undo: their lights as they were
  await said.getByRole('button', { name: 'Undo' }).click();
  expect(await app(page, (a) => a.show.fixtures.map((f: any) => `${f.name}@${f.address}`))).toEqual(['Band PAR L@100', 'Band PAR R@110', 'Band fog@120']);
});
