// Pyro, for real: the app sends through the real LuxDMX Link binary (built from link/, version 1.6.3)
// to a stand-in OpenFireworks fleet (test/fake-openfireworks.mjs) that keeps the node's rules
// (interface draft v0.2a) and logs every fire with its time and jack. Everything here asserts on
// that log and on the frames the fleet saw: the right jacks at the right time (± a frame), nothing
// on a reload, a jump, a resume, in Blind, from a flash, a fader or a blackout released, the safety
// down in one frame on Release and Stop, the warnings before and the report after, and a jack the
// node already says fired (it refuses it until it's unplugged or restarted: PF-1).
//
// It runs its own Link on its own ports (never the one installed on this computer, which stays
// untouched) and points the app at it (globalThis.__luxdmxLink, dev builds only). Nothing leaves
// 127.0.0.1: Link polls only the fleet's address and sends to it alone.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { fresh, goLive, test, expect, scanTheRig } from './helpers';

const LINK_PORT = 47931, LINK_ART = 16480, SINK = 16489;
const OFW = { http: 8291, art: 16470, sacn: 16471, bcast: 16472, mcast: 16473 };
const BIN = 'link/dist/luxdmx-link-linux-amd64';
const F = 25;                                      // ms a frame (40 fps)
let link: ChildProcess | undefined, fleet: ChildProcess | undefined;

const ofw = (p: string) => `http://127.0.0.1:${OFW.http}${p}`;
const state = async () => (await fetch(ofw('/state.json'))).json();
const log = async (): Promise<{ fires: { at: number; edge: number; node: number; jack: number }[]; refused: { at: number; node: number; jack: number; why: string }[]; changes: { at: number; node: number; safety: number | null; key: number | null }[] }> => (await fetch(ofw('/log.json'))).json();
const setNode = (b: object) => fetch(ofw('/node'), { method: 'POST', body: JSON.stringify(b) });
// (the fleet back to its defaults, DMX off on every node as on the real ones; then on, by hand, as
// `dmx on` in the node's console: every test here wants the nodes to listen unless it says otherwise)
const reset = async () => { await fetch(ofw('/reset'), { method: 'POST' }); await setNode({ n: 1, dmx: true }); await setNode({ n: 2, dmx: true }); };
const up = async (url: string) => { try { return (await fetch(url)).ok; } catch { return false; } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function startLink() {
  link = spawn(BIN, ['-run', '-port', String(LINK_PORT), '-artnet-port', String(LINK_ART), '-to', `127.0.0.1:${SINK}`, '-sacn-to', `127.0.0.1:${SINK}`,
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
  test.setTimeout(180_000);
  // (Link from these sources, into this checkout: the one people download may be older)
  const b = spawnSync('nice', ['-n', '19', 'go', 'build', '-o', `../${BIN}`, '.'], { cwd: 'link', stdio: 'inherit' });
  if (b.status !== 0) throw new Error('go build of link/ failed');
  fleet = spawn('node', ['test/fake-openfireworks.mjs', '--http', String(OFW.http), '--art', String(OFW.art), '--sacn', String(OFW.sacn), '--bcast', String(OFW.bcast), '--mcast', String(OFW.mcast), '--nodes', '2'], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(ofw('/state.json'))); i++) await wait(100);
  await startLink();
});
test.afterAll(async () => { await stopLink(); fleet?.kill(); });
test.beforeEach(async () => { await reset(); if (!link) await startLink(); });
test.use({ viewport: { width: 1700, height: 900 } });

const A = (page: Page) => page.evaluate.bind(page);
// the app on our Link, live, with the two nodes the fleet has (by their UIDs and addresses) and a dimmer
async function open(page: Page, nodes = true) {
  await page.addInitScript((port) => { (globalThis as any).__luxdmxLink = `ws://127.0.0.1:${port}/ws`; }, LINK_PORT);
  await fresh(page);
  await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
  await page.getByRole('button', { name: 'Art-Net / sACN from this computer' }).click();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.state), { timeout: 10000 }).toBe('ready');
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.version)).toBe('1.6.3');
  await page.keyboard.press('Escape');
  await goLive(page);
  if (nodes) await A(page)(() => {
    const a = (window as any).__luxdmx, s = a.show;
    s.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    s.fixtures.push({ id: 'N1', name: 'Front node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, uid: '7FF0:00001001', x: 0.3, y: 0.1 });
    s.fixtures.push({ id: 'N2', name: 'Back node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 27, uid: '7FF0:00001002', x: 0.7, y: 0.1 });
    a.markDirty(0); a.checkpoint();
  });
}
// a cue list: Intro, Bang (J1 front), Finale (J2 front + J1 back)
async function list(page: Page, extra: object[] = []) {
  await A(page)((more) => {
    const a = (window as any).__luxdmx;
    a.show.cueLists = a.show.cueLists.filter((l: any) => l.id !== 'PL');
    a.show.cueLists.push({ id: 'PL', name: 'Pyro show', end: 'stop', cues: [
      { id: 'c1', name: 'Intro', values: { D: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'c2', name: 'Bang', values: { D: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N1', jack: 1 }] },
      { id: 'c3', name: 'Finale', values: { D: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N1', jack: 2 }, { fixture: 'N2', jack: 1 }] },
      ...more,
    ] });
    a.currentList = 'PL'; a.markDirty(0); a.checkpoint();
  }, extra);
}
const arm = (page: Page, on = true) => A(page)((v) => (window as any).__luxdmx.armMachines(v), on);
// GO on the deck, and when it was pressed (wall clock, like the fleet's log)
const GO = async (page: Page) => page.locator('.deck').getByRole('button', { name: /^GO/ }).evaluate((b: HTMLButtonElement) => { const t = Date.now(); b.click(); return t; });
async function scanRig(page: Page) {
  await page.locator('.top').getByRole('button', { name: 'Rig', exact: true }).or(page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ })).first().click();
  if (!(await page.getByRole('dialog', { name: 'The rig (RDM)' }).isVisible())) await page.getByRole('button', { name: /The rig \(RDM\)/ }).click();
  const dlg = page.getByRole('dialog', { name: 'The rig (RDM)' });
  await scanTheRig(dlg);
  await expect(dlg.locator('li.row')).toHaveCount(2, { timeout: 30000 });
  await expect(dlg.getByRole('button', { name: /^Scan again/ })).toBeEnabled({ timeout: 30000 });
  return dlg;
}
const fired = async () => (await log()).fires.map((f) => `${f.node}:J${f.jack}`).sort();
const safetyOf = (ch: { safety: number | null; key: number | null }) => ch.safety === 178 && ch.key === 90;

test('the rig: both nodes behind one master found over RDM, patched by UID and address; live status; armed refuses a new address', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, false);
  await setNode({ n: 1, jack: [5, 3] });                               // (J5 of node 1: short)
  await page.locator('.top').getByRole('button', { name: 'Rig', exact: true }).or(page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ })).first().click();
  if (!(await page.getByRole('dialog', { name: 'The rig (RDM)' }).isVisible())) await page.getByRole('button', { name: /The rig \(RDM\)/ }).click();
  const dlg = page.getByRole('dialog', { name: 'The rig (RDM)' });
  await scanTheRig(dlg);
  await expect(dlg.locator('li.row')).toHaveCount(2, { timeout: 30000 });
  await expect(dlg.locator('li.row[data-uid="7FF0:00001001"]')).toContainText('OpenFireworks');
  await dlg.getByRole('button', { name: /Patch the 2 new lights/ }).click();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.uid, f.typeId, f.universe, f.address]).sort()), { timeout: 30000 })
    .toEqual([['7FF0:00001001', 'ofw-node24', 100, 1], ['7FF0:00001002', 'ofw-node24', 100, 27]]);
  // armed: the node refuses a new address (NACK write protect), and the app says why
  await setNode({ n: 1, armed: true });
  await A(page)(() => { const a = (window as any).__luxdmx; a.show.fixtures.find((f: any) => f.uid === '7FF0:00001001').address = 53; a.markDirty(0); });
  await dlg.locator('li.row[data-uid="7FF0:00001001"]').getByRole('button', { name: 'Set the light to 53' }).click();
  await expect(page.locator('.toast')).toContainText('the node is armed: disarm it in its own page to change the address', { timeout: 10000 });
  expect((await state()).nodes[0].address).toBe(1);
  await A(page)(() => { const a = (window as any).__luxdmx; a.show.fixtures.find((f: any) => f.uid === '7FF0:00001001').address = 1; a.markDirty(0); });
  await page.keyboard.press('Escape');
  // live status: PYRO_STATUS over Link's manufacturer GET
  await A(page)(() => ((window as any).__ui.modal = 'pyro'));
  const panel = page.getByRole('dialog', { name: /Pyro/ });
  await panel.getByRole('button', { name: 'Ask the nodes' }).click();
  const jacks = panel.getByRole('list', { name: /Jacks of/ }).first();
  await expect(jacks.locator('[data-jack="5"]')).toHaveAttribute('data-state', 'short');
  await expect(jacks.locator('[data-jack="1"]')).toHaveAttribute('data-state', 'ok');
  await expect(panel).toContainText('ARMED');
});

test('a cue list over Art-Net: safety and key up from the first GO, the right jacks on their GO (± a frame), down in one frame on Release', async ({ page }) => {
  test.setTimeout(90_000);
  await setNode({ n: 1, armed: true }); await setNode({ n: 2, armed: true });
  await open(page); await list(page); await arm(page);
  await wait(500);
  expect((await log()).changes.filter((c) => safetyOf(c))).toEqual([]);   // (nothing before the GO)
  const go1 = await GO(page);
  await wait(2000);
  const go2 = await GO(page);
  await wait(1000);
  const go3 = await GO(page);
  await wait(1000);
  const l = await log();
  expect(l.fires.map((f) => `${f.node}:J${f.jack}`)).toEqual(['1:J1', '1:J2', '2:J1']);
  expect(l.refused).toEqual([]);
  // the safety rose on the first GO (± a frame and the hop to the output thread), the fires on theirs
  const rise = l.changes.find((c) => c.node === 1 && safetyOf(c))!;
  // (the first GO wakes the output: the safety can take a few frames; it has 1.5 s before any pyro)
  expect(rise.at - go1).toBeLessThanOrEqual(4 * F + 10);
  // (the edge as it came in; the fleet sends it on in its next 40 ms batch)
  expect(l.fires[0].edge - go2).toBeGreaterThanOrEqual(0); expect(l.fires[0].edge - go2).toBeLessThanOrEqual(2 * F + 10);
  expect(l.fires[1].edge - go3).toBeLessThanOrEqual(2 * F + 10); expect(Math.abs(l.fires[2].edge - l.fires[1].edge)).toBeLessThanOrEqual(F);
  expect(l.fires[0].at - l.fires[0].edge).toBeLessThanOrEqual(45);
  // steady: at least 20 frames a second to the node
  const s = await state();
  expect(s.senders[0].frames).toBeGreaterThan(20 * 4);
  // (the list's last pyro is done: the window closes by itself after the pulse)
  await expect.poll(async () => (await log()).changes.filter((c) => c.node === 1).at(-1)?.safety, { timeout: 5000 }).toBe(0);
  // Release on a list still holding pyro to come: the safety and the key down in one frame
  await reset(); await list(page, [{ id: 'c4', name: 'Encore', values: {}, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N2', jack: 7 }] }]);
  await A(page)(() => (window as any).__luxdmx.release('PL'));
  await A(page)(() => (window as any).__luxdmx.jump('PL', 0)); await wait(200); await reset();
  await GO(page); await wait(1500);
  const off = await page.locator('.deck').getByRole('button', { name: 'Release', exact: true }).evaluate((b: HTMLButtonElement) => { const t = Date.now(); b.click(); return t; });
  await wait(500);
  const down = (await log()).changes.find((c) => c.node === 1 && c.at >= off - 5 && c.safety === 0)!;
  expect(down).toBeTruthy(); expect(down.key).toBe(0); expect(down.at - off).toBeLessThanOrEqual(2 * F + 10);
  expect(await fired()).toEqual([]);
});

test('sACN unicast: the same fire on the node\'s own port, and nothing on the multicast stand-in', async ({ page }) => {
  test.setTimeout(60_000);
  await setNode({ n: 1, armed: true });
  await open(page); await list(page); await arm(page);
  await reset(); await setNode({ n: 1, armed: true });
  if (!(await page.locator('.dev[data-box="link"]').isVisible())) await page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ }).click();
  await page.locator('.dev[data-box="link"]').getByLabel('Send as').selectOption('sacn');
  await page.keyboard.press('Escape');
  await wait(500);
  await GO(page); await wait(2000); await GO(page); await wait(800);
  expect(await fired()).toEqual(['1:J1']);
  const s = await state();
  expect(s.counts.sacn).toBeGreaterThan(40); expect(s.counts.multicast).toBe(0); expect(s.counts.broadcast).toBe(0);
});

test('never fires: reload, jump, Blind, blackout released, a flash, a fader, a song resumed or jumped', async ({ page }) => {
  test.setTimeout(120_000);
  await setNode({ n: 1, armed: true }); await setNode({ n: 2, armed: true });
  await open(page); await list(page); await arm(page);
  // a jump straight to the Bang, then GO from there: the jump plays nothing, the GO after it the Finale
  await A(page)(() => (window as any).__luxdmx.jump('PL', 1)); await wait(2000);
  expect(await fired()).toEqual([]);
  // Blind: the safety down, a GO in it nothing, back live nothing
  await GO(page); await wait(1800);
  await A(page)(() => (window as any).__luxdmx.setOutput('blind')); await wait(300);
  expect((await log()).changes.filter((c) => c.node === 1).at(-1)?.safety).toBe(0);
  await GO(page); await wait(500);
  await A(page)(() => (window as any).__luxdmx.goLive()); await wait(1500);
  expect(await fired()).toEqual([]);
  // blackout: a GO in it skipped; releasing it fires nothing
  await A(page)(() => (window as any).__luxdmx.release('PL')); await arm(page);
  await A(page)(() => (window as any).__luxdmx.jump('PL', 0)); await GO(page); await wait(1800);
  await A(page)(() => { (window as any).__luxdmx.blackout = true; }); await wait(200);
  await GO(page); await wait(400);
  await A(page)(() => { (window as any).__luxdmx.blackout = false; }); await wait(1500);
  expect(await fired()).toEqual([]);
  // a flash of the node, a fader on the list: the node's channels are the safety protocol's alone
  await A(page)(() => (window as any).__luxdmx.flashLights('t', ['N1', 'N2'], true)); await wait(300);
  await A(page)(() => (window as any).__luxdmx.flashLights('t', ['N1', 'N2'], false));
  await A(page)(() => (window as any).__luxdmx.release('PL'));
  await A(page)(() => (window as any).__luxdmx.playbackFader('PL', 1)); await wait(1500);
  await A(page)(() => (window as any).__luxdmx.playbackFader('PL', 0));
  expect(await fired()).toEqual([]);
  expect((await state()).nodes.every((n: any) => n.highFrames === 0)).toBe(true);
  // a reload mid-list: on the way out the safety goes down; after it nothing plays by itself
  await A(page)(() => (window as any).__luxdmx.release('PL')); await arm(page);
  await A(page)(() => (window as any).__luxdmx.jump('PL', 0)); await GO(page); await wait(1800);
  await page.reload(); await wait(3000);
  expect(await fired()).toEqual([]);
  expect((await log()).changes.filter((c) => c.node === 1).at(-1)?.safety ?? 0).toBe(0);
  // a song: jumped over and resumed past its pyro, nothing; played from the top, it fires
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.timeline = { duration: 30, items: [{ id: 'p0', at: 3, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 9 }] } }, { id: 'p1', at: 8, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 10 }] } }] };
    a.markDirty(0); a.checkpoint(); a.armMachines(true);
  });
  await reset();
  await A(page)(async () => { const t = (window as any).__luxdmx.timeline; t.seek(4); await t.play(false); });
  await wait(1500);
  await A(page)(() => (window as any).__luxdmx.timeline.pause()); await wait(300);
  await A(page)(() => (window as any).__luxdmx.timeline.resumeAt(9, true)); await wait(1500);
  await A(page)(() => (window as any).__luxdmx.timeline.stop()); await wait(300);
  expect(await fired()).toEqual([]);
  expect((await log()).changes.filter((c) => c.node === 1).at(-1)?.safety ?? 0).toBe(0);
});

test('a song from the top fires on time; paused briefly, the next pyro fires after the short re-validation', async ({ page }) => {
  test.setTimeout(90_000);
  await setNode({ n: 1, armed: true });
  await open(page); await arm(page);
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.timeline = { duration: 30, items: [{ id: 'p0', at: 3, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 4 }] } }, { id: 'p1', at: 7, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 5 }] } }] };
    a.markDirty(0); a.checkpoint();
  });
  const t0 = await A(page)(async () => { const t = Date.now(); await (window as any).__luxdmx.timeline.play(true); return t; });
  await wait(4000);
  let l = await log();
  expect(l.fires.map((f) => f.jack)).toEqual([4]);
  expect(Math.abs(l.fires[0].edge - (t0 + 3000))).toBeLessThanOrEqual(150);   // (the song's clock against the wall: ± a few frames)
  // a pause of 2 s, then on: the node takes the safety back after 3 frames (it was valid < 10 s ago)
  await A(page)(() => (window as any).__luxdmx.timeline.pause()); await wait(2000);
  await A(page)(() => (window as any).__luxdmx.timeline.play(false)); await wait(4000);
  l = await log();
  expect(l.fires.map((f) => f.jack)).toEqual([4, 5]);
  expect(l.refused).toEqual([]);
  await A(page)(() => (window as any).__luxdmx.timeline.stop());
});

test('Link gone mid-show: no frames, a GO meanwhile never fires late; the page closed: the safety down', async ({ page }) => {
  test.setTimeout(90_000);
  await setNode({ n: 1, armed: true }); await setNode({ n: 2, armed: true });
  await open(page); await list(page); await arm(page);
  await GO(page); await wait(1800);
  await stopLink();
  await GO(page); await wait(500);                                     // (the Bang while Link is gone: skipped)
  await startLink(); await wait(4000);
  expect(await fired()).toEqual([]);
  // the page goes: its last frames say 0
  await reset();
  await A(page)(() => (window as any).__luxdmx.jump('PL', 0)); await GO(page); await wait(1500);
  await page.close();
  await wait(500);
  const last = (await log()).changes.filter((c) => c.node === 1).at(-1);
  expect(last?.safety ?? 0).toBe(0);
  expect(await fired()).toEqual([]);
});

test('warnings before (not armed, a jack not ok, nodes overlapping, a node that doesn\'t see the safety) and the report after', async ({ page }) => {
  test.setTimeout(90_000);
  await setNode({ n: 1, armed: false, jack: [2, 2] });                // (node 1: safe, J2 open)
  await setNode({ n: 2, dmx: false, armed: true });                   // (node 2: DMX off, its default)
  await open(page); await list(page); await arm(page);
  await scanRig(page); await page.keyboard.press('Escape');
  await GO(page);
  await expect(page.locator('.toast').first()).toContainText('Pyro', { timeout: 8000 });
  await expect(page.locator('.toast')).toContainText("doesn't see your safety", { timeout: 10000 });
  await wait(1500); await GO(page); await wait(800); await GO(page); await wait(4000);
  expect(await fired()).toEqual([]);                                  // (nothing went: not armed / DMX off)
  const r = (await log()).refused.map((x) => `${x.node}:J${x.jack}:${x.why}`).sort();
  expect(r).toEqual(['1:J1:not armed', '1:J2:not armed', '2:J1:dmx off']);
  // the report: every shot that didn't go off
  await A(page)(() => ((window as any).__ui.modal = 'pyro'));
  const panel = page.getByRole('dialog', { name: /Pyro/ });
  await expect(panel.locator('table.report tr[data-shot]')).toHaveCount(3, { timeout: 10000 });
  // the show over (Release): the run kept with the show, every shot checked against the jacks
  await A(page)(() => (window as any).__luxdmx.release('PL'));
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.show.pyroRuns?.[0]?.checked ?? false), { timeout: 15000 }).toBe(true);
  // (sent but the jacks still say "match ok", or skipped: none went off, each said so)
  expect(await A(page)(() => (window as any).__luxdmx.show.pyroRuns[0].shots.map((s: any) => s.state === 'skipped' || s.went === 'no'))).toEqual([true, true, true]);
  await expect(panel.locator('table.report tr[data-shot]')).toHaveCount(3);
  await expect(panel.locator('.runs, ul').getByRole('button', { name: /not off/ }).first()).toBeVisible();
  // overlap: node 2 moved onto node 1's channels, said in the panel
  await A(page)(() => { const a = (window as any).__luxdmx; a.show.fixtures.find((f: any) => f.id === 'N2').address = 10; a.markDirty(0); });
  await expect(panel).toContainText('share channels');
});

test('PF-1: a jack the node says already fired: warned before with what resets it, the node refuses it, the report says why; replugged it fires', async ({ page }) => {
  test.setTimeout(120_000);
  // J1 of node 1 fired in an earlier run (the node keeps that through disarm and re-arm)
  await setNode({ n: 1, armed: true, jack: [1, 4] }); await setNode({ n: 2, armed: true });
  await open(page); await list(page); await arm(page);
  await scanRig(page); await page.keyboard.press('Escape');
  const SAID = 'J1 of Front node already fired: unplug and plug it in again, or restart the node (disarming doesn\'t reset it)';
  await GO(page);
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.pyro.runs['list:PL']?.warnings ?? []), { timeout: 10000 }).toContain(SAID);
  await expect(page.locator('.toast')).toContainText('Pyro: ');
  // (said in the pyro panel's "Before" list too, as it stands)
  await A(page)(() => ((window as any).__ui.modal = 'pyro'));
  await expect(page.getByRole('dialog', { name: /Pyro/ }).locator('.warns', { hasText: 'Before' })).toContainText(SAID);
  await page.keyboard.press('Escape');
  expect(await A(page)(() => (window as any).__luxdmx.pyro.runs['list:PL'].warnings.filter((w: string) => /not "match ok"/.test(w)))).toEqual([]);
  // the run as it would be played: the app sends J1 (it warns, never blocks), the node refuses it
  // (R51-F1: the fleet's log polled until the shots are in, not read after a fixed second: under load
  // the last GO's shot landed after it and the test was red once)
  await wait(1500); await GO(page); await wait(800); await GO(page);
  await expect.poll(async () => { const g = await log(); return [g.fires.map((f) => `${f.node}:J${f.jack}`), g.refused.map((x) => `${x.node}:J${x.jack}:${x.why}`)]; }, { timeout: 10000 })
    .toEqual([['1:J2', '2:J1'], ['1:J1:already fired']]);
  // after it: J1 didn't go off, and why; the jack still saying fired isn't taken for this run's shot
  await A(page)(() => (window as any).__luxdmx.release('PL'));
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.show.pyroRuns?.at(-1)?.checked ?? false), { timeout: 15000 }).toBe(true);
  expect(await A(page)(() => (window as any).__luxdmx.show.pyroRuns.at(-1).shots.map((s: any) => `J${s.jack}:${s.went}:${s.before ?? ''}`))).toEqual(['J1:no:fired', 'J2:yes:', 'J1:yes:']);
  await expect(page.locator('.toast')).toContainText('1 of 3 shots didn\'t go off (3 sent, 2 went off). J1 of Front node had already fired before the run: the node refused it. Unplug and plug in again, or restart the node.');
  await A(page)(() => ((window as any).__ui.modal = 'pyro'));
  await expect(page.getByRole('dialog', { name: /Pyro/ }).locator('table.report tr[data-shot="N1:1"]')).toContainText('had already fired before the run');
  await page.keyboard.press('Escape');
  // unplugged and a fresh match in: no warning about it, and the next run fires it
  await setNode({ n: 1, jack: [1, 0] }); await setNode({ n: 1, jack: [1, 1] });
  await setNode({ n: 1, jack: [2, 0] }); await setNode({ n: 1, jack: [2, 1] }); await setNode({ n: 2, jack: [1, 0] }); await setNode({ n: 2, jack: [1, 1] });
  // (the list was released: GO starts it from the top again, a new run)
  await GO(page);
  await expect.poll(() => A(page)(() => !!(window as any).__luxdmx.pyro.runs['list:PL']), { timeout: 5000 }).toBe(true);
  await wait(1500); await GO(page);
  await expect.poll(async () => (await log()).fires.map((f) => `${f.node}:J${f.jack}`), { timeout: 10000 }).toEqual(['1:J2', '2:J1', '1:J1']);
  expect(await A(page)(() => ((window as any).__luxdmx.pyro.runs['list:PL'].warnings ?? []).filter((w: string) => /already fired/.test(w)))).toEqual([]);
});

test('a dimmer patched over the node at 70 % and full: the node never sees a valid safety, nothing fires', async ({ page }) => {
  test.setTimeout(60_000);
  await setNode({ n: 1, armed: true });
  await open(page);
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'X', name: 'Stray dimmer', typeId: 'gen-dimmer', mode: '', universe: 100, address: 1, x: 0.4, y: 0.4 });
    a.show.fixtures.push({ id: 'Y', name: 'Stray dimmer 2', typeId: 'gen-dimmer', mode: '', universe: 100, address: 3, x: 0.45, y: 0.4 });
    a.markDirty(0); a.checkpoint();
  });
  await A(page)(() => (window as any).__luxdmx.flashLights('s', ['X'], true)); await wait(1500);
  await A(page)(() => (window as any).__luxdmx.flashLights('s', ['Y'], true)); await wait(1500);
  await A(page)(() => { const a = (window as any).__luxdmx; a.flashLights('s', ['X'], false); a.flashLights('s', ['Y'], false); });
  const l = await log(); const s = await state();
  expect(l.changes.some((c) => c.node === 1 && safetyOf(c))).toBe(false);
  expect(s.nodes[0].valid).toBe(false); expect(s.nodes[0].highFrames).toBe(0);
  expect(l.fires).toEqual([]);
});

test('a second sender on the universe with its safety at 0 keeps the node closed ("lowest wins"); gone for 2 s, the app\'s safety counts again', async ({ page }) => {
  test.setTimeout(60_000);
  await setNode({ n: 1, armed: true });
  await open(page); await list(page); await arm(page);
  // another console on this computer, sending universe 100 with everything at 0, 40 times a second
  const dgram = await import('node:dgram');
  const sock = dgram.createSocket('udp4');
  const p = Buffer.alloc(18 + 52); p.write('Art-Net\0'); p.writeUInt16LE(0x5000, 8); p[11] = 14; p[14] = 100; p[17] = 52;
  const other = setInterval(() => sock.send(p, OFW.art, '127.0.0.1'), F);
  try {
    await GO(page); await wait(2000); await GO(page); await wait(800);
    const l = await log();
    expect(l.fires).toEqual([]);
    expect(l.refused.map((x) => `${x.node}:J${x.jack}:${x.why}`)).toEqual(['1:J1:safety not valid']);
    expect((await state()).nodes[0].valid).toBe(false);
  } finally { clearInterval(other); }
  // the other one quiet for more than 2 s: only the app's sender counts, the safety is valid again
  await expect.poll(async () => (await state()).nodes[0].valid, { timeout: 5000 }).toBe(true);
  sock.close();
});

test('a held part (R40-7): its moment fires once, never again round or from the jump back; let go in the last bar, the next part\'s moment fires', async ({ page }) => {
  test.setTimeout(90_000);
  await setNode({ n: 1, armed: true });
  await open(page); await arm(page);
  // 240 BPM (a bar is a second): Verse 4..8, Chorus 8; J6 at 6 s in the verse, J7 on the chorus' 1
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.timeline = { duration: 30, bpm: 240, offset: 0, sections: [{ name: 'Intro', at: 0 }, { name: 'Verse', at: 4 }, { name: 'Chorus', at: 8 }],
      items: [{ id: 'p6', at: 6, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 6 }] } }, { id: 'p7', at: 8, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 7 }] } }] };
    a.markDirty(0); a.checkpoint();
  });
  await A(page)(async () => { await (window as any).__luxdmx.timeline.play(true); });
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.timeline.clock), { timeout: 8000 }).toBeGreaterThan(4.5);
  await A(page)(() => (window as any).__luxdmx.holdPart());
  // round three times (4 s a pass)
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.timeline.holdWraps), { timeout: 20000 }).toBeGreaterThanOrEqual(3);
  let l = await log();
  expect(l.fires.map((f) => f.jack)).toEqual([6]);
  expect(l.refused).toEqual([]);                                     // (not even a second try the node refused)
  // let go in the verse's last bar: it plays on into the chorus, J7 on its 1
  await expect.poll(() => A(page)(() => { const c = (window as any).__luxdmx.timeline.clock; return c > 7.05 && c < 7.6; }), { timeout: 8000, intervals: [20] }).toBe(true);
  await A(page)(() => (window as any).__luxdmx.holdPart());
  await wait(2000);
  l = await log();
  expect(l.fires.map((f) => f.jack)).toEqual([6, 7]);
  await A(page)(() => (window as any).__luxdmx.timeline.stop());
});

test('the laptop slept over a moment (R40-10): the song goes on where it should be, the moment never fires, the report says slept', async ({ page }) => {
  test.setTimeout(60_000);
  await setNode({ n: 1, armed: true });
  await open(page); await arm(page);
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.show.timeline = { duration: 60, items: [{ id: 'p8', at: 6, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 8 }] } }, { id: 'p9', at: 20, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: 9 }] } }] };
    a.markDirty(0); a.checkpoint();
  });
  await A(page)(async () => { await (window as any).__luxdmx.timeline.play(true); });
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.timeline.clock), { timeout: 8000 }).toBeGreaterThan(3);
  await A(page)(() => (window as any).__luxdmxClock.sleep(8));        // 3 + 8: past J8 at 6
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.timeline.clock), { timeout: 3000 }).toBeGreaterThan(10.5);
  await wait(500);
  expect((await log()).fires).toEqual([]);
  expect(await A(page)(() => (window as any).__luxdmx.pyro.runs.song.shots.find((s: any) => s.key === 'song:p8'))).toMatchObject({ state: 'skipped', why: 'slept' });
  // the next one, played into after the sleep, fires
  await expect.poll(async () => (await log()).fires.map((f) => f.jack), { timeout: 15000 }).toEqual([9]);
  await A(page)(() => (window as any).__luxdmx.timeline.stop());
});
