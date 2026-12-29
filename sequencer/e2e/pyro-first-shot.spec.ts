// A first pyro shot the way a hobbyist walks it (review47, R47-2..R47-11), through a real LuxDMX Link
// built from link/ (1.6.2) to the stand-in OpenFireworks fleet (test/fake-openfireworks.mjs), on
// ports of its own (Link 47951, fleet HTTP 8301, UDP 16600 to 16603): never the Link installed on
// this computer. The node patched from the library (named "OpenFireworks 1", no lamp wizard, a pyro
// chip), the way to fire from its Channels tab and Ctrl+K, the Pyro panel's checklist going from
// "to do" to "all set" as the node is found by Ask the nodes (a scan), DMX on and armed in its own
// page (the fleet's POST here), a test cue (J1, 2 s after its GO), Arm held for real and GO: the
// fleet fires J1 2 s after the GO, once, and the report says the jack says fired. sACN the same.
// A shot to a node that isn't found is "sent, not known", never "fired". And an old Link (this
// source built as 1.4.0): the pill and the checklist say it, Update opens the update; the old one
// coming back is said, the new one coming in is "updated".
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { fresh, goLive, openLibrary, test, expect } from './helpers';

const LINK_PORT = 47951, LINK_ART = 16610, SINK = 16619;
const OFW = { http: 8301, art: 16600, sacn: 16601, bcast: 16602, mcast: 16603 };
const BIN = 'link/dist/luxdmx-link-linux-amd64', OLD = 'link/dist/luxdmx-link-test-1.4.0';
let link: ChildProcess | undefined, fleet: ChildProcess | undefined;

const ofw = (p: string) => `http://127.0.0.1:${OFW.http}${p}`;
const log = async (): Promise<{ fires: { at: number; node: number; jack: number }[]; refused: { why: string }[] }> => (await fetch(ofw('/log.json'))).json();
const state = async () => (await fetch(ofw('/state.json'))).json();
const setNode = (b: object) => fetch(ofw('/node'), { method: 'POST', body: JSON.stringify(b) });
const up = async (url: string) => { try { return (await fetch(url)).ok; } catch { return false; } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fired = async () => (await log()).fires.map((f) => `${f.node}:J${f.jack}`).sort();

async function startLink(bin = BIN) {
  link = spawn(bin, ['-run', '-port', String(LINK_PORT), '-artnet-port', String(LINK_ART), '-to', `127.0.0.1:${SINK}`, '-sacn-to', `127.0.0.1:${SINK}`,
    '-poll', `127.0.0.1:${OFW.art}`, '-node-port', String(OFW.art), '-sacn-node-port', String(OFW.sacn)], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(`http://127.0.0.1:${LINK_PORT}/info.json`)); i++) await wait(100);
}
async function stopLink() {
  const l = link; link = undefined;
  if (!l) return;
  l.kill();
  for (let i = 0; i < 50 && (await up(`http://127.0.0.1:${LINK_PORT}/info.json`)); i++) await wait(100);
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  // (Link from these sources, and the same sources saying they're 1.4.0: an old Link, for the update)
  for (const [out, flags] of [[BIN, []], [OLD, ['-ldflags', '-X main.version=1.4.0']]] as const) {
    const b = spawnSync('nice', ['-n', '19', 'go', 'build', ...flags, '-o', `../${out}`, '.'], { cwd: 'link', stdio: 'inherit' });
    if (b.status !== 0) throw new Error('go build of link/ failed');
  }
  fleet = spawn('node', ['test/fake-openfireworks.mjs', '--http', String(OFW.http), '--art', String(OFW.art), '--sacn', String(OFW.sacn), '--bcast', String(OFW.bcast), '--mcast', String(OFW.mcast), '--nodes', '2'], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(ofw('/state.json'))); i++) await wait(100);
});
test.afterAll(async () => { await stopLink(); fleet?.kill(); });
// (a new node: DMX off and SAFE, as a real one comes)
test.beforeEach(async () => { await fetch(ofw('/reset'), { method: 'POST' }); await stopLink(); await startLink(); });
test.use({ viewport: { width: 1700, height: 900 } });

const A = (page: Page) => page.evaluate.bind(page);
async function open(page: Page, version = '1.6.2') {
  await page.addInitScript((port) => { (globalThis as any).__luxdmxLink = `ws://127.0.0.1:${port}/ws`; }, LINK_PORT);
  await fresh(page);
  await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
  await page.getByRole('button', { name: 'Art-Net / sACN from this computer' }).click();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.state), { timeout: 10000 }).toBe('ready');
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.version)).toBe(version);
  await page.keyboard.press('Escape');
}
// Link's pill: in the top bar, or in the boxes' list when the bar folds them (the Arm button takes room)
async function linkPill(page: Page) {
  const pill = page.locator('.dev[data-box="link"]');
  if (!(await pill.isVisible())) await page.locator('.top').getByRole('button', { name: /^LuxDMX boxes/ }).click();
  await expect(pill).toBeVisible();
  return pill;
}
const panelOf = (page: Page) => page.getByRole('dialog', { name: /Pyro/ });
const checkLine = (page: Page, id: string) => panelOf(page).locator(`[data-check="${id}"]`);
// Arm held for real, until it says armed (the top bar's 1.2 s hold)
async function holdArm(page: Page) {
  const arm = page.locator('.top button.arm'), box = (await arm.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(arm).toHaveAttribute('aria-pressed', 'true', { timeout: 5000 });
  await page.mouse.up();
}
// GO on the deck, and when (the wall clock, like the fleet's log)
const GO = (page: Page) => page.locator('.deck').getByRole('button', { name: /^GO/ }).evaluate((b: HTMLButtonElement) => { const t = Date.now(); b.click(); return t; });

test('a first shot from the library over Art-Net: the way to fire, the checklist, a test cue, Arm held, GO: J1 2 s later, the jack says fired', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  // patched from the library: called OpenFireworks 1, on universe 100, no lamp wizard but the way to fire it
  await openLibrary(page);
  const lib = page.getByRole('dialog', { name: 'Add fixtures' });
  await lib.locator('[data-type="ofw-node24"]').click();
  await expect(lib.getByLabel('Name', { exact: true })).toHaveValue('OpenFireworks 1');
  await lib.getByRole('button', { name: /^Add \d+ × / }).click();
  await expect(lib).toBeHidden();
  const toast = page.locator('.toast').filter({ hasText: 'Added 1 × OpenFireworks 1' });
  await expect(toast).toBeVisible();
  await expect(toast.getByRole('button', { name: 'Set it up' })).toHaveCount(0);
  await expect(toast.getByRole('button', { name: 'How to fire it' })).toBeVisible();
  const node = await A(page)(() => (window as any).__luxdmx.show.fixtures.find((f: any) => f.typeId === 'ofw-node24'));
  expect([node.name, node.universe, node.address, node.uid ?? null]).toEqual(['OpenFireworks 1', 100, 1, null]);
  // a pyro device in the list, not a harmless light
  const row = page.locator(`.oitem[data-id="${node.id}"]`);
  await expect(row.locator('.chip.pyro')).toHaveText('pyro');
  await expect(row.locator('.chip.pyro')).toHaveAttribute('title', /Its jacks fire real pyro: only from a GO/);
  // its Channels tab says how to fire it, with the way to the panel
  await row.click();
  const how = page.getByTestId('pyro-how');
  await expect(how).toContainText("To fire: a cue's Pyro section, then GO with Arm held");
  // Ctrl+K "fire" finds the panel
  await page.keyboard.press('Control+k');
  const pal = page.getByRole('dialog', { name: 'Find anything' });
  await pal.getByRole('combobox').fill('fire');
  await expect(pal.getByRole('option').filter({ hasText: 'Pyro panel' })).toHaveCount(1);
  await pal.getByRole('combobox').fill('jack');
  await expect(pal.getByRole('option').filter({ hasText: 'Pyro panel' })).toHaveCount(1);
  await pal.getByRole('combobox').fill('ignite');
  await expect(pal.getByRole('option').filter({ hasText: 'How to fire a pyro jack' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await how.getByRole('button', { name: /Pyro panel/ }).click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  // the checklist: Blind, not armed, no cue yet, the node found by the panel's own scan (R47-4)
  await expect(panel.getByRole('region', { name: 'Before the first GO' })).toBeVisible();
  await expect(checkLine(page, 'link')).toHaveAttribute('data-state', 'ok');
  await expect(checkLine(page, 'live')).toHaveAttribute('data-state', 'bad');
  await expect(checkLine(page, 'arm')).toHaveAttribute('data-state', 'bad');
  await expect(checkLine(page, 'cue')).toHaveAttribute('data-state', 'bad');
  await expect(checkLine(page, `seen:${node.id}`)).toHaveAttribute('data-state', 'ok', { timeout: 30000 });
  await expect.poll(() => A(page)((id) => (window as any).__luxdmx.show.fixtures.find((f: any) => f.id === id).uid, node.id)).toBe('7FF0:00001001');
  await expect(checkLine(page, `armed:${node.id}`)).toHaveAttribute('data-state', 'bad');
  await expect(checkLine(page, `armed:${node.id}`)).toContainText('SAFE, not ARMED');
  // volts, not °C, from a node's millivolts (R47-11)
  await expect(panel).toContainText('VSYS 12.00 V');
  // DMX on and armed in the node's own page (the fleet's), then Ask the nodes
  await setNode({ n: 1, dmx: true }); await setNode({ n: 1, armed: true });
  await panel.getByRole('button', { name: 'Ask the nodes' }).click();
  await expect(checkLine(page, `armed:${node.id}`)).toHaveAttribute('data-state', 'ok');
  // a test cue: J1, the list Pyro test with one cue, delay 2 s, the deck on it; nothing armed, nothing fired
  await panel.getByLabel('Test jack').selectOption('1');
  await panel.getByRole('region', { name: 'Try one jack' }).getByRole('button', { name: 'Make a test cue' }).click();
  await expect(panel.getByRole('region', { name: 'Try one jack' }).getByRole('status')).toContainText('Made the list "Pyro test" with one cue: J1 of OpenFireworks 1 fires 2 s after its GO. The deck is on it. Hold Arm, then GO.');
  await expect(checkLine(page, 'cue')).toHaveAttribute('data-state', 'ok');
  const tl = await A(page)(() => { const a = (window as any).__luxdmx; return { list: a.list.name, cues: a.list.cues.map((c: any) => [c.name, c.delay, c.pyro]) }; });
  expect(tl).toEqual({ list: 'Pyro test', cues: [['Fire J1 of OpenFireworks 1', 2, [{ fixture: node.id, jack: 1 }]]] });
  expect(await A(page)(() => (window as any).__luxdmx.sfxArmed)).toBe(false);
  // on stage from the checklist
  await checkLine(page, 'live').getByRole('button').click();
  await page.getByRole('dialog', { name: 'Send to the stage?' }).getByRole('button', { name: 'Go on stage' }).click();
  await expect(checkLine(page, 'live')).toHaveAttribute('data-state', 'ok');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  // the card wears the pyro mark
  await expect(page.locator('.deck .card').first().locator('.chip.pyro')).toBeVisible();
  // a GO without Arm fires nothing
  await goLive(page);
  await GO(page);
  await expect.poll(() => A(page)(() => { const a = (window as any).__luxdmx; return a.engine.status(a.currentList).running; })).toBe(true);
  await A(page)(() => { const a = (window as any).__luxdmx; a.release(a.currentList); });
  await expect.poll(() => A(page)(() => { const a = (window as any).__luxdmx; return a.engine.status(a.currentList).running; }), { timeout: 15000 }).toBe(false);
  expect(await fired()).toEqual([]);
  // Arm held, GO: J1 two seconds later, once
  await holdArm(page);
  const goAt = await GO(page);
  await expect.poll(fired, { timeout: 8000 }).toEqual(['1:J1']);
  const at = (await log()).fires[0].at - goAt;
  expect(at).toBeGreaterThan(2000 - 120); expect(at).toBeLessThan(2000 + 250);
  // the run's report, when the list lets go: the node said so
  await A(page)(() => { const a = (window as any).__luxdmx; a.release(a.currentList); });
  await expect(page.locator('.toast').filter({ hasText: 'Pyro, Pyro test' })).toContainText('J1 of OpenFireworks 1 fired, the jack says fired.', { timeout: 20000 });
  expect(await fired()).toEqual(['1:J1']);
});

test('sACN: the test cue fires the same, on the node\'s own port, nothing multicast', async ({ page }) => {
  test.setTimeout(90_000);
  await setNode({ n: 1, dmx: true }); await setNode({ n: 1, armed: true });
  await open(page);
  await (await linkPill(page)).getByLabel('Send as').selectOption('sacn');
  await page.keyboard.press('Escape');
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'N1', name: 'OpenFireworks 1', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, uid: '7FF0:00001001', x: 0.3, y: 0.1 });
    a.markDirty(0); a.checkpoint(); (window as any).__ui.modal = 'pyro';
  });
  const panel = panelOf(page);
  await expect(checkLine(page, 'armed:N1')).toHaveAttribute('data-state', 'ok', { timeout: 20000 });
  await panel.getByLabel('Test jack').selectOption('3');
  await panel.getByRole('region', { name: 'Try one jack' }).getByRole('button', { name: 'Make a test cue' }).click();
  await page.keyboard.press('Escape');
  await goLive(page);
  await holdArm(page);
  const goAt = await GO(page);
  await expect.poll(fired, { timeout: 8000 }).toEqual(['1:J3']);
  const at = (await log()).fires[0].at - goAt;
  expect(at).toBeGreaterThan(2000 - 120); expect(at).toBeLessThan(2000 + 250);
  const s = await state();
  expect(s.counts.sacn).toBeGreaterThan(20); expect(s.counts.multicast).toBe(0); expect(s.counts.broadcast).toBe(0);
});

test('a node nobody finds over RDM: its shot is "sent, not known", never "the jack says fired"', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  // (at an address no node of the fleet is on: the scan finds the two nodes, neither is this one)
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'NX', name: 'OpenFireworks 3', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 200, x: 0.3, y: 0.1 });
    a.show.cueLists.push({ id: 'PX', name: 'Far', end: 'stop', cues: [{ id: 'x1', name: 'Bang', values: {}, fade: 0, delay: 2, advance: { mode: 'manual' }, pyro: [{ fixture: 'NX', jack: 1 }] }] });
    a.currentList = 'PX'; a.markDirty(0); a.checkpoint();
  });
  await goLive(page);
  await holdArm(page);
  await GO(page);
  await expect(page.locator('.toast').filter({ hasText: "OpenFireworks 3 wasn't found over RDM yet" })).toBeVisible({ timeout: 10000 });
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.pyro.runs['list:PX']?.shots?.[0]?.state), { timeout: 8000 }).toBe('fired');
  await A(page)(() => (window as any).__luxdmx.release('PX'));
  const said = page.locator('.toast').filter({ hasText: 'Pyro, Far' });
  await expect(said).toContainText("J1 of OpenFireworks 3 was sent. The node wasn't asked afterwards, so whether it went off isn't known", { timeout: 20000 });
  await expect(said).not.toContainText('the jack says fired');
  expect(await fired()).toEqual([]);
});

test('an old Link (1.4.0): said on the pill and in the checklist, Update opens the update; the old one back is said, the new one is "updated"', async ({ page }) => {
  test.setTimeout(120_000);
  await stopLink(); await startLink(OLD);
  await open(page, '1.4.0');
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'N1', name: 'OpenFireworks 1', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.3, y: 0.1 });
    a.markDirty(0); a.checkpoint();
  });
  await expect(page.locator('.top').getByRole('button', { name: 'LuxDMX boxes: Link 1.4.0, update for pyro' })).toBeVisible();
  const pill = await linkPill(page);
  await expect(pill).toContainText('Link 1.4.0: update for pyro');
  await expect(pill.getByRole('button', { name: 'Update' })).toBeVisible();
  await page.keyboard.press('Escape');
  await A(page)(() => ((window as any).__ui.modal = 'pyro'));
  await expect(checkLine(page, 'link')).toHaveAttribute('data-state', 'bad');
  await expect(checkLine(page, 'link')).toContainText('LuxDMX Link 1.4.0 is too old for pyro');
  await checkLine(page, 'link').getByRole('button', { name: 'Update Link' }).click();
  const upd = page.getByRole('dialog', { name: 'Update LuxDMX Link' });
  await expect(upd).toBeVisible();
  await expect(upd.getByTestId('link-update')).toContainText('This one is 1.4.0: pyro needs 1.6.1 or newer');
  // the old one comes back (a service of its own starting it again): said, not "updated"
  await stopLink();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.state), { timeout: 15000 }).not.toBe('ready');
  await startLink(OLD);
  await expect(upd.getByTestId('link-came-back')).toContainText('LuxDMX Link came back as 1.4.0, the old one', { timeout: 20000 });
  await expect(page.locator('.toast')).not.toContainText('updated');
  // the new one: updated, the panel closes, the pill says connected
  await stopLink();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.state), { timeout: 15000 }).not.toBe('ready');
  await startLink();
  await expect(page.locator('.toast').filter({ hasText: 'LuxDMX Link 1.6.2 is connected: updated' })).toBeVisible({ timeout: 20000 });
  await expect(upd).toBeHidden();
  await expect(page.locator('.top').getByRole('button', { name: 'LuxDMX boxes: connected' })).toBeVisible();
});

// (an old Link with no pyro in the show at all: still said, with its Update; before, nothing said it
// until a pyro node was patched, and a dev copy without the downloads didn't know the newest one)
test('an old Link (1.4.0) and no pyro in the show: the pill offers the update to the newest one', async ({ page }) => {
  test.setTimeout(90_000);
  await stopLink(); await startLink(OLD);
  await open(page, '1.4.0');
  expect(await A(page)(() => (window as any).__luxdmx.pyro.has)).toBe(false);
  const pill = await linkPill(page);
  await expect(pill.getByTestId('link-update-pill')).toBeVisible();
  const v = (await pill.getByTestId('link-update-pill').textContent())?.replace('Update to ', '').trim() ?? '';
  expect(v).toMatch(/^1\.\d+\.\d+$/);
  expect(v).not.toBe('1.4.0');
  await pill.getByTestId('link-update-pill').click();
  const upd = page.getByRole('dialog', { name: 'Update LuxDMX Link' });
  await expect(upd.getByTestId('link-update')).toContainText(`This one is 1.4.0, the newest is ${v}`);
  await stopLink(); await startLink();
  await expect(page.locator('.toast')).toContainText('is connected: updated', { timeout: 20000 });
  await expect(pill.getByTestId('link-update-pill')).toHaveCount(0);
});
