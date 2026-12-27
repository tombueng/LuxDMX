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
//     refused "already fired" unless the jack has an override;
//   - the fleet after the firmware's answers 2 (PF-1): "already fired" stays across runs and through
//     disarm and re-arm, an override lets exactly one more shot through, unplugging the jack or
//     restarting the node clears it; a sender silent over 2 s comes back as new (high from its first
//     frame: no fire) while another kept the node going, up to 2 s it still counts in the safety;
//     the ArtPollReply's short and long names.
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

test('PF-1, the fleet: "already fired" stays across runs and disarm/re-arm; an override is one more shot; unplugged or restarted it fires again', async () => {
  test.setTimeout(90_000);
  const A = await open('runs');
  A.send(NODES); await known(); await wait(200);
  let j = 0, s = 178;
  const t = setInterval(() => A.send(frame(s, s ? 90 : 0, j)), 25);
  const pulse = async () => { j = 255; await wait(150); j = 0; await wait(150); };
  // (a run: the safety up for its 1.5 s, the pulse, the safety down)
  const run = async () => { s = 178; await wait(1500); await pulse(); s = 0; await wait(300); };
  const fires = async () => (await log()).fires.map((f) => `J${f.jack}`);
  const refusals = async () => (await log()).refused.map((r) => r.why);
  try {
    await run();
    expect(await fires()).toEqual(['J1']);
    expect((await state()).nodes[0].jacks[0]).toBe(4);
    // disarmed and armed again at the node: J1 still fired, the next run's pulse refused
    await setNode({ n: 1, armed: false }); await wait(100); await setNode({ n: 1, armed: true });
    await run();
    expect(await fires()).toEqual(['J1']);
    expect(await refusals()).toEqual(['already fired']);
    expect((await state()).nodes[0]).toMatchObject({ fired: [1] });
    // a jack set to anything but "no plug" while fired stays fired (the node's own memory)
    await setNode({ n: 1, jack: [1, 1] });
    expect((await state()).nodes[0].jacks[0]).toBe(4);
    // the override: exactly one more shot, then refused again
    await setNode({ n: 1, override: [1] });
    await run(); await run();
    expect(await fires()).toEqual(['J1', 'J1']);
    expect(await refusals()).toEqual(['already fired', 'already fired']);
    expect((await state()).nodes[0].override).toEqual([]);
    // unplugged ("no plug") and a fresh match in: it fires again
    await setNode({ n: 1, jack: [1, 0] }); await setNode({ n: 1, jack: [1, 1] });
    expect((await state()).nodes[0]).toMatchObject({ fired: [], jacks: expect.arrayContaining([1]) });
    await run();
    expect(await fires()).toEqual(['J1', 'J1', 'J1']);
    // a restart of the node clears it too (the spent match then reads open); armed again by hand
    await setNode({ n: 1, restart: true });
    expect((await state()).nodes[0]).toMatchObject({ fired: [], restarts: 1 });
    expect((await state()).nodes[0].jacks[0]).toBe(2);
    await run();
    expect(await fires()).toEqual(['J1', 'J1', 'J1', 'J1']);
  } finally { clearInterval(t); A.close(); }
});

test('PF-1, the fleet: a sender silent over 2 s comes back as new (an edge needs < 26 first) while another kept sending; up to 2 s it still counts', async () => {
  test.setTimeout(60_000);
  const dgram = await import('node:dgram');
  // two consoles of their own (two UDP ports: two senders), straight at the fleet's Art-Net port
  const art = (s: number, k: number, j1: number) => { const p = Buffer.alloc(18 + 26); p.write('Art-Net\0'); p.writeUInt16LE(0x5000, 8); p[11] = 14; p[14] = 100; p[17] = 26; p[18] = s; p[19] = k; p[20] = j1; return p; };
  const X = dgram.createSocket('udp4'), Y = dgram.createSocket('udp4');
  let xs = 178, xj = 0, xOn = true;
  const tx = setInterval(() => { if (xOn) X.send(art(xs, 90, xj), OFW.art, '127.0.0.1'); }, 25);
  const ty = setInterval(() => Y.send(art(178, 90, 0), OFW.art, '127.0.0.1'), 25);
  const valid = async () => (await state()).nodes[0].valid as boolean;
  const fires = async () => (await log()).fires.map((f) => `J${f.jack}`);
  // (how often X came back as new: the fleet keys a sender by address and port)
  const xReturns = async () => (await state()).senders.find((s: { key: string }) => s.key === `127.0.0.1:${X.address().port}`)?.returns as number;
  try {
    await wait(1500);
    expect(await valid()).toBe(true);
    // X at 0 and silent: for its first 2 s it still counts (the node is closed), then Y alone opens it
    xs = 0; await wait(100); xOn = false;
    await wait(1200);
    expect(await valid()).toBe(false);
    await expect.poll(valid, { timeout: 3000 }).toBe(true);
    // a short silence (1.2 s) with J1 low before it: X keeps its edge history, high at once fires
    xs = 178; xOn = true; await wait(1300);                           // (X's safety held again)
    xOn = false; await wait(1200);
    xj = 255; xOn = true; await wait(200); xj = 0; await wait(200);
    expect(await fires()).toEqual(['J1']);
    // silent 2.5 s while Y kept the node going: back as new, J1 high from its first frame is no edge
    // (an override lets the jack fire once more, so only the edge rule can hold it)
    await setNode({ n: 1, override: [1] });
    const back = await xReturns();
    xOn = false; await wait(2500);
    xj = 255; xOn = true; await wait(300);
    expect(await fires()).toEqual(['J1']);
    expect(await xReturns()).toBe(back + 1);
    // after a frame below 26 in its own stream, the edge counts again
    xj = 0; await wait(150); xj = 255; await wait(200); xj = 0; await wait(100);
    expect(await fires()).toEqual(['J1', 'J1']);
  } finally { clearInterval(tx); clearInterval(ty); X.close(); Y.close(); }
});

test('PF-1, the fleet: its ArtPollReply says short name "OpenFireworks" exactly, long name "OpenFireworks fleet master #1 (1 nodes)"', async () => {
  const dgram = await import('node:dgram');
  const sock = dgram.createSocket('udp4');
  const poll = Buffer.alloc(14); poll.write('Art-Net\0'); poll.writeUInt16LE(0x2000, 8); poll[11] = 14;
  const reply = await new Promise<Buffer>((ok, no) => { sock.once('message', ok); sock.send(poll, OFW.art, '127.0.0.1'); setTimeout(() => no(new Error('no ArtPollReply')), 3000); });
  sock.close();
  expect(reply.readUInt16LE(8)).toBe(0x2100);
  const str = (from: number, len: number) => { const b = reply.subarray(from, from + len), z = b.indexOf(0); return b.subarray(0, z < 0 ? len : z).toString('latin1'); };
  expect(str(26, 18)).toBe('OpenFireworks');
  expect(str(44, 64)).toBe('OpenFireworks fleet master #1 (1 nodes)');
});
