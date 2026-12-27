// Pyro, LuxDMX Link itself (built from link/, 1.6.1) against the stand-in fleet, no browser: pages
// are plain WebSocket clients here, so each case says exactly what reaches the node. The second pyro
// review's Link cases (PZ-1, PZ-5, PZ-6) and the fleet's own rules from the firmware notes (gaps in
// the stream, coalescing edges, "already fired"):
//   - a page whose show has LIGHTS on the pyro universe (route auto), nobody holding it: nothing at
//     the node, before and after a window held it (PZ-1, the review's link-claims case 4);
//   - the holder goes mid-pulse: Link sends zero frames itself, the node's last values are all 0
//     (PZ-5); a holder letting go by its routes: the same;
//   - a refused window asks with claims alone: refused with who holds it, the holder's frames still
//     go (PZ-6);
//   - the fleet: a gap of 1.5 s keeps the safety (an edge right after fires), 2.5 s resets it (an
//     edge right after is refused, the short re-validation first); a second pulse on a jack is
//     refused "already fired" unless the jack has an override.
// Link's -to points at the fleet's own Art-Net port: no ArtPoll on the networks, nothing leaves
// 127.0.0.1, and Link's "auto" for a light universe goes straight at the node (as it does on a real
// network, where auto unicasts to every node that lists the universe): before 1.6.1 the light page
// fired the node here. Its own ports; the installed Link on 47920 is never touched.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { test, expect } from './helpers';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WS = require('ws') as new (url: string) => Sock;
interface Sock { on(e: 'message', f: (m: unknown) => void): void; send(b: unknown): void; close(): void; msgs: string[] }

const LINK_PORT = 47937, LINK_ART = 16510;
const OFW = { http: 8297, art: 16520, sacn: 16521, bcast: 16522, mcast: 16523 };
const BIN = 'link/dist/luxdmx-link-linux-amd64';
let link: ChildProcess | undefined, fleet: ChildProcess | undefined;

const ofw = (p: string) => `http://127.0.0.1:${OFW.http}${p}`;
type Log = { fires: { node: number; jack: number; sender: string }[]; refused: { node: number; jack: number; why: string }[]; merged: unknown[] };
const log = async (): Promise<Log> => (await fetch(ofw('/log.json'))).json();
const state = async () => (await fetch(ofw('/state.json'))).json();
const setNode = (b: object) => fetch(ofw('/node'), { method: 'POST', body: JSON.stringify(b) });
const up = async (url: string) => { try { return (await fetch(url)).ok; } catch { return false; } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const b = spawnSync('nice', ['-n', '19', 'go', 'build', '-o', `../${BIN}`, '.'], { cwd: 'link', stdio: 'inherit' });
  if (b.status !== 0) throw new Error('go build of link/ failed');
  fleet = spawn('node', ['test/fake-openfireworks.mjs', '--http', String(OFW.http), '--art', String(OFW.art), '--sacn', String(OFW.sacn), '--bcast', String(OFW.bcast), '--mcast', String(OFW.mcast), '--nodes', '1'], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(ofw('/state.json'))); i++) await wait(100);
});
test.afterAll(async () => { link?.kill(); fleet?.kill(); });
// (a fresh Link each test: what it learnt about pyro universes is never forgotten while it runs)
test.beforeEach(async () => {
  link?.kill();
  for (let i = 0; i < 50 && (await up(`http://127.0.0.1:${LINK_PORT}/info.json`)); i++) await wait(100);
  await fetch(ofw('/reset'), { method: 'POST' }); await setNode({ n: 1, dmx: true, armed: true });
  link = spawn(BIN, ['-run', '-port', String(LINK_PORT), '-artnet-port', String(LINK_ART), '-to', `127.0.0.1:${OFW.art}`, '-sacn-to', `127.0.0.1:${OFW.mcast}`, '-poll', `127.0.0.1:${OFW.art}`, '-node-port', String(OFW.art), '-sacn-node-port', String(OFW.sacn)], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up(`http://127.0.0.1:${LINK_PORT}/info.json`)); i++) await wait(100);
});

const open = (page: string) => new Promise<Sock>((ok) => {
  const ws = new WS(`ws://127.0.0.1:${LINK_PORT}/ws`);
  ws.msgs = [];
  ws.on('message', (m) => { const s = String(m); ws.msgs.push(s); if (s.includes('"hello"')) { ws.send(JSON.stringify({ type: 'page', id: page })); ws.send('{"type":"poll"}'); ok(ws); } });
});
const frame = (s: number, k: number, j1: number, j2 = 0) => { const b = Buffer.alloc(6 + 26); b[0] = 68; b[1] = 1; b.writeUInt16LE(100, 2); b[4] = 100; b[6] = s; b[7] = k; b[8] = j1; b[9] = j2; return b; };
const routes = (r: object[]) => JSON.stringify({ type: 'routes', routes: r });
const NODES = routes([{ uni: 100, proto: 'artnet', to: 'nodes' }]);
const claims = (ws: Sock) => ws.msgs.filter((m) => m.includes('"claim"')).map((m) => JSON.parse(m));
// frames every 25 ms from `ws` while `fn` runs; the frame is asked anew each time
async function stream(ws: Sock, f: () => Buffer, ms: number) { const t = setInterval(() => ws.send(f()), 25); await wait(ms); clearInterval(t); }
// (Link has the node's ArtPollReply: it knows its address plays universe 100)
const known = async () => { for (let i = 0; i < 30; i++) { const j = await (await fetch(`http://127.0.0.1:${LINK_PORT}/status.json`)).text(); if (j.includes('OpenFireworks')) return; await wait(100); } throw new Error('Link never saw the node'); };

test('PZ-1: a light page on the pyro universe (auto), nobody holding it: nothing reaches the node; after a holder let go, still nothing', async () => {
  test.setTimeout(60_000);
  const C = await open('light-page');
  C.send(routes([{ uni: 100, proto: 'artnet', to: 'auto' }]));
  await known(); await wait(300);
  let j = 0;
  const go = () => stream(C, () => frame(178, 90, j), 1500);
  const run = go(); await wait(1300); j = 255; await run;
  let st = await state();
  expect(st.counts.unicast).toBe(0);
  expect((await log()).fires).toEqual([]);
  // a window holds it, sends, lets go (its zeros reach the node); the light page again: nothing
  const A = await open('pyro-page');
  A.send(NODES); await wait(100);
  expect(claims(A).at(-1)).toMatchObject({ ok: true });
  await stream(A, () => frame(178, 90, 0), 300);
  A.send(routes([])); await wait(200);
  const n = (await state()).counts.unicast;
  j = 0; const again = stream(C, () => frame(178, 90, j), 1200); await wait(1000); j = 255; await again;
  st = await state();
  expect(st.counts.unicast).toBe(n);
  expect((await log()).fires).toEqual([]);
  expect(st.nodes[0].last.slice(0, 3)).toEqual([0, 0, 0]);
  C.close(); A.close();
});

test('PZ-5: the holder goes mid-pulse: Link sends zero frames itself, the node\'s last values are all 0; letting go by routes: the same', async () => {
  test.setTimeout(60_000);
  for (const how of ['gone', 'routes']) {
    const A = await open(`holder-${how}`);
    A.send(NODES); await known(); await wait(200);
    let j = 0;
    const run = stream(A, () => frame(178, 90, j), 1600); await wait(1400); j = 255; await run;
    expect((await state()).nodes[0].last.slice(0, 3)).toEqual([178, 90, 255]);
    const before = (await state()).counts.unicast;
    if (how === 'gone') A.close(); else A.send(routes([]));
    await wait(300);
    const st = await state();
    expect(st.counts.unicast - before, how).toBe(3);
    expect(st.nodes[0].last.every((v: number) => v === 0), how).toBe(true);
    if (how === 'routes') A.close();
    await wait(200);
  }
});

test('PZ-6: a refused window asks with claims alone: refused with who holds it; the holder\'s frames go on, one fire', async () => {
  test.setTimeout(60_000);
  const A = await open('holder'), B = await open('refused');
  A.send(NODES); await known(); await wait(100);
  B.send(routes([{ uni: 100, proto: 'artnet', to: 'nodes' }, { uni: 1, proto: 'artnet', to: 'broadcast' }]));
  for (let i = 0; i < 4; i++) { B.send(JSON.stringify({ type: 'claim', uni: 100, proto: 'artnet' })); await wait(50); }
  expect(claims(B).map((c) => [c.ok, c.page])).toEqual(Array(5).fill([false, 'holder']));
  let j = 0;
  const tb = setInterval(() => B.send(frame(0, 0, 0)), 25);
  const run = stream(A, () => frame(178, 90, j), 1600); await wait(1400); j = 255; await run;
  clearInterval(tb);
  await wait(100);
  const l = await log();
  expect(l.fires.map((f) => `${f.node}:J${f.jack}`)).toEqual(['1:J1']);
  expect(new Set((await state()).senders.map((s: { key: string }) => s.key)).size).toBe(1);
  A.close(); B.close();
});

test('the fleet\'s gap rules: 1.5 s without a frame keeps the safety; 2.5 s resets it (an edge right after refused, the short re-validation first)', async () => {
  test.setTimeout(60_000);
  const A = await open('gaps');
  A.send(NODES); await known(); await wait(200);
  let j1 = 0, j2 = 0;
  await stream(A, () => frame(178, 90, j1, j2), 1400);
  await wait(1500);                                                   // (a gap under 2 s)
  j1 = 255; await stream(A, () => frame(178, 90, j1, j2), 200); j1 = 0;
  await stream(A, () => frame(178, 90, j1, j2), 300);
  let l = await log();
  expect(l.fires.map((f) => `J${f.jack}`)).toEqual(['J1']);
  await wait(2500);                                                   // (over 2 s: reset)
  j2 = 255; await stream(A, () => frame(178, 90, j1, j2), 200);       // (high from the first frame: no edge for a new sender)
  j2 = 0; await stream(A, () => frame(178, 90, j1, j2), 50);          // (2 frames < 100 ms: not valid again yet)
  j2 = 255; await stream(A, () => frame(178, 90, j1, j2), 200);
  l = await log();
  expect(l.fires.map((f) => `J${f.jack}`)).toEqual(['J1', 'J2']);     // (the second edge, after the short re-validation)
  expect((await state()).nodes[0].resets).toBe(1);
  A.close();
});

test('the fleet\'s coalescing: a second pulse on a jack is refused "already fired"; with the jack\'s override it fires again', async () => {
  test.setTimeout(60_000);
  const A = await open('twice');
  A.send(NODES); await known(); await wait(200);
  let j = 0;
  const pulse = async () => { j = 255; await wait(150); j = 0; await wait(150); };
  const t = setInterval(() => A.send(frame(178, 90, j)), 25);
  await wait(1400); await pulse(); await pulse();
  let l = await log();
  expect(l.fires.map((f) => `J${f.jack}`)).toEqual(['J1']);
  expect(l.refused.map((r) => r.why)).toEqual(['already fired']);
  await setNode({ n: 1, override: [1] });
  await pulse(); await wait(100);
  clearInterval(t);
  l = await log();
  expect(l.fires.map((f) => `J${f.jack}`)).toEqual(['J1', 'J1']);
  A.close();
});
