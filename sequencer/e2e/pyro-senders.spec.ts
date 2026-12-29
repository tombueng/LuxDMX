// Pyro, the review's cases (PY-1 to PY-9) for real: the app through a real LuxDMX Link (built from
// link/, 1.6.2) to the stand-in fleet (test/fake-openfireworks.mjs), asserting on the fleet's fire
// log. Zero fires where none may come, exactly one where one is due:
//   - the page stalled over a song's pyro moment (a long task on the main thread): nothing fires, the
//     safety is down within the pyro's page-silence limit (PYRO_PAGE_SILENT_S) and a frame or two;
//   - two windows on one Link: a second tab (same browser: the pyro lock) and a second browser (no
//     shared lock: Link's one-sender rule) are refused and say so; one sender at the node, the
//     first window's shot fires once;
//   - Link's device set to "Both": one sender at the node (Art-Net), one fire per shot;
//   - the same jack on Back and GO under a song's safety: once;
//   - a cue's delay: the jack at the GO plus the delay;
//   - Link removed mid-run (PZ-5): the node's last values all 0, nothing after.
// Its own Link and fleet on their own ports (the installed Link on 47920 is never touched).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { fresh, goLive, startWhereTestsDo, test, expect } from './helpers';

const LINK_PORT = 47933, LINK_ART = 16490, SINK = 16499;
const OFW = { http: 8293, art: 16500, sacn: 16501, bcast: 16502, mcast: 16503 };
const BIN = 'link/dist/luxdmx-link-linux-amd64';
const F = 25;
let link: ChildProcess | undefined, fleet: ChildProcess | undefined;

const ofw = (p: string) => `http://127.0.0.1:${OFW.http}${p}`;
const state = async () => (await fetch(ofw('/state.json'))).json();
type Log = { fires: { at: number; edge: number; node: number; jack: number; sender: string }[]; refused: { node: number; jack: number; why: string }[]; merged: unknown[]; changes: { at: number; node: number; safety: number | null; key: number | null }[] };
const log = async (): Promise<Log> => (await fetch(ofw('/log.json'))).json();
const setNode = (b: object) => fetch(ofw('/node'), { method: 'POST', body: JSON.stringify(b) });
const reset = async () => { await fetch(ofw('/reset'), { method: 'POST' }); await setNode({ n: 1, dmx: true, armed: true }); };
const up = async (url: string) => { try { return (await fetch(url)).ok; } catch { return false; } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const b = spawnSync('nice', ['-n', '19', 'go', 'build', '-o', `../${BIN}`, '.'], { cwd: 'link', stdio: 'inherit' });
  if (b.status !== 0) throw new Error('go build of link/ failed');
  fleet = spawn('node', ['test/fake-openfireworks.mjs', '--http', String(OFW.http), '--art', String(OFW.art), '--sacn', String(OFW.sacn), '--bcast', String(OFW.bcast), '--mcast', String(OFW.mcast), '--nodes', '1'], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(ofw('/state.json'))); i++) await wait(100);
  link = spawn(BIN, ['-run', '-port', String(LINK_PORT), '-artnet-port', String(LINK_ART), '-to', `127.0.0.1:${SINK}`, '-sacn-to', `127.0.0.1:${SINK}`,
    '-poll', `127.0.0.1:${OFW.art}`, '-node-port', String(OFW.art), '-sacn-node-port', String(OFW.sacn)], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(`http://127.0.0.1:${LINK_PORT}/info.json`)); i++) await wait(100);
});
test.afterAll(async () => { link?.kill(); fleet?.kill(); });
test.beforeEach(async () => { await reset(); });
test.use({ viewport: { width: 1700, height: 900 } });

const A = (page: Page) => page.evaluate.bind(page);
async function open(page: Page) {
  await page.addInitScript((port) => { (globalThis as any).__luxdmxLink = `ws://127.0.0.1:${port}/ws`; }, LINK_PORT);
  await fresh(page);
  await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
  await page.getByRole('button', { name: 'Art-Net / sACN from this computer' }).click();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.state), { timeout: 10000 }).toBe('ready');
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.version)).toBe('1.6.2');
  await page.keyboard.press('Escape');
  await goLive(page);
  await A(page)(() => {
    const a = (window as any).__luxdmx, s = a.show;
    s.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    s.fixtures.push({ id: 'N1', name: 'Front node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, uid: '7FF0:00001001', x: 0.3, y: 0.1 });
    s.cueLists = s.cueLists.filter((l: any) => l.id !== 'PL');
    s.cueLists.push({ id: 'PL', name: 'Pyro show', end: 'stop', cues: [
      { id: 'c1', name: 'Intro', values: { D: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'c2', name: 'Bang', values: { D: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N1', jack: 1 }] },
      { id: 'c3', name: 'Finale', values: { D: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N1', jack: 2 }] },
    ] });
    a.currentList = 'PL'; a.markDirty(0); a.checkpoint();
  });
}
const arm = (page: Page, on = true) => A(page)((v) => (window as any).__luxdmx.armMachines(v), on);
const GO = async (page: Page) => page.locator('.deck').getByRole('button', { name: /^GO/ }).evaluate((b: HTMLButtonElement) => { const t = Date.now(); b.click(); return t; });
const fired = async () => (await log()).fires.map((f) => `${f.node}:J${f.jack}`);
const song = (page: Page, items: { at: number; jack: number }[]) => A(page)((xs) => {
  const a = (window as any).__luxdmx;
  a.show.timeline = { duration: 60, items: xs.map((x: { at: number; jack: number }, i: number) => ({ id: `p${i}`, at: x.at, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N1', jack: x.jack }] } })) };
  a.markDirty(0); a.checkpoint();
}, items);

test('PY-1/PY-2: the page stalls over a song\'s pyro moment: nothing fires, the safety is down within the page-silence limit', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page); await arm(page);
  await song(page, [{ at: 4, jack: 5 }]);
  await A(page)(async () => { await (window as any).__luxdmx.timeline.play(true); });
  await wait(3800);
  expect((await log()).changes.filter((c) => c.node === 1).at(-1)?.safety).toBe(178);
  // a long task on the page's main thread over the moment (the output thread runs on)
  const stalled = await A(page)(() => { const t = Date.now(); while (Date.now() - t < 700) { /* busy */ } return t; });
  await wait(1500);
  await A(page)(() => (window as any).__luxdmx.timeline.stop());
  const l = await log();
  expect(l.fires).toEqual([]);
  expect((await state()).nodes[0].highFrames).toBe(0);
  const down = l.changes.find((c) => c.node === 1 && c.at > stalled && c.safety === 0)!;
  expect(down).toBeTruthy(); expect(down.key).toBe(0);
  // (PYRO_PAGE_SILENT_S 250 ms after the page's last word, a frame, the hop through Link)
  expect(down.at - stalled).toBeLessThanOrEqual(250 + 2 * F + 30);
  expect(down.at - stalled).toBeGreaterThanOrEqual(200);
  // the run says it was skipped, and why
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.show.pyroRuns?.at(-1)?.shots?.[0]), { timeout: 10000 }).toMatchObject({ state: 'skipped' });
  expect(['stalled', 'page', 'late']).toContain(await A(page)(() => (window as any).__luxdmx.show.pyroRuns.at(-1).shots[0].why));
});

test('PY-3: a second tab of this browser with another show is refused the pyro (the lock): it says so, one fire', async ({ page, context }) => {
  test.setTimeout(120_000);
  await open(page); await arm(page);
  const b = await context.newPage();
  await startWhereTestsDo(b);
  await open(b);
  await A(b)(() => { (window as any).__luxdmx.show.meta.name = 'Another show'; });
  await arm(b);
  await expect(b.locator('.toast')).toContainText('another window is sending to the pyro nodes', { timeout: 10000 });
  // both GO through the list: only the first tab's J1 fires, once; the second fires nothing
  await GO(page); await GO(b); await wait(2000);
  await GO(page); await GO(b); await wait(1500);
  expect(await fired()).toEqual(['1:J1']);
  expect((await state()).senders.length).toBe(1);
  // (nothing it asked for went: its run says skipped, never fired)
  expect(await A(b)(() => Object.values((window as any).__luxdmx.pyro.runs).flatMap((r: any) => r.shots).filter((x: any) => x.state === 'fired').length)).toBe(0);
  await b.close();
});

test('PY-3: a second browser on the same Link (no shared lock): Link refuses it, it says so, one sender, one fire', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await open(page); await arm(page);
  const other = await browser.newContext({ viewport: { width: 1700, height: 900 } });
  const b = await other.newPage();
  await startWhereTestsDo(b);
  b.on('dialog', (d) => d.dismiss());
  await open(b); await arm(b);
  await GO(page); await GO(b); await wait(2000);
  await expect(b.locator('.toast')).toContainText('another window is sending to the pyro nodes', { timeout: 10000 });
  await GO(page); await GO(b); await wait(1500);
  expect(await fired()).toEqual(['1:J1']);
  const s = await state();
  expect(s.senders.length).toBe(1);
  expect((await log()).merged).toEqual([]);
  expect(await A(b)(() => Object.values((window as any).__luxdmx.pyro.runs).flatMap((r: any) => r.shots).filter((x: any) => x.state === 'fired').length)).toBe(0);
  // the first one closes: the second may take the nodes (its next run, with the full lead)
  await page.close();
  await wait(1000);
  await GO(b); await wait(2500); await GO(b); await wait(1500);
  expect((await fired()).length).toBeLessThanOrEqual(2);
  await other.close();
});

test('PY-4: Link set to "Both": one sender at the node (Art-Net), each shot fires once', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page); await arm(page);
  if (!(await page.locator('.dev[data-box="link"]').isVisible())) await page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ }).click();
  await page.locator('.dev[data-box="link"]').getByLabel('Send as').selectOption('both');
  await page.keyboard.press('Escape');
  await wait(500); await reset();
  await GO(page); await wait(2000); await GO(page); await wait(800); await GO(page); await wait(800);
  const l = await log();
  expect(l.fires.map((f) => `${f.node}:J${f.jack}`)).toEqual(['1:J1', '1:J2']);
  expect(l.merged).toEqual([]);
  const s = await state();
  expect(s.counts.sacn).toBe(0); expect(s.counts.unicast).toBeGreaterThan(40);
  expect(s.senders.length).toBe(1);
});

test('PY-7: Back and GO on a pyro cue under a song\'s safety: the jack fires once', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page); await arm(page);
  await song(page, [{ at: 50, jack: 9 }]);
  await A(page)(async () => { await (window as any).__luxdmx.timeline.play(true); });
  await wait(500);
  await GO(page); await wait(2000); await GO(page); await wait(800);
  await A(page)(() => (window as any).__luxdmx.back('PL')); await wait(100);
  await GO(page); await wait(1000);
  await A(page)(() => (window as any).__luxdmx.timeline.stop());
  expect(await fired()).toEqual(['1:J1']);
  // (the run record, built from what the sender said: the output thread here)
  expect(await A(page)(() => (window as any).__luxdmx.pyro.runs['list:PL'].shots.filter((x: any) => x.key === 'cue:PL:c2').map((x: any) => x.state === 'fired' ? 'fired' : x.why))).toEqual(['fired', 'again']);
});

test('PY-9: a cue\'s delay: its jack at the GO plus the delay, once', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await A(page)(() => { const a = (window as any).__luxdmx; a.show.cueLists.find((l: any) => l.id === 'PL').cues[1].delay = 2; a.markDirty(0); a.checkpoint(); });
  await arm(page);
  await GO(page); await wait(2000);
  const go = await GO(page); await wait(3000);
  const l = await log();
  expect(l.fires.map((f) => `${f.node}:J${f.jack}`)).toEqual(['1:J1']);
  expect(Math.abs(l.fires[0].edge - go - 2000)).toBeLessThanOrEqual(2 * F + 15);
});

test('PZ-5: Link removed from the show mid-run (the safety up): the node\'s last values are safety 0, key 0, every fire 0', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page); await arm(page);
  await GO(page); await wait(2000);
  let s = await state();
  expect(s.nodes[0].last.slice(0, 2)).toEqual([178, 90]);
  const n = s.counts.unicast;
  await A(page)(() => (window as any).__luxdmx.removeDevice('link'));
  await wait(600);
  s = await state();
  // (the window's zeros, then Link's own as the sockets go: at least three frames of zeros)
  expect(s.counts.unicast - n).toBeGreaterThanOrEqual(3);
  expect(s.nodes[0].last.every((v: number) => v === 0)).toBe(true);
  const quiet = s.counts.unicast;
  await wait(500);
  expect((await state()).counts.unicast).toBe(quiet);                     // (and nothing after)
  expect(await fired()).toEqual([]);
});
