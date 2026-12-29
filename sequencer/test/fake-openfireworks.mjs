// A stand-in OpenFireworks fleet for the e2e tests (e2e/pyro.spec.ts): a fleet master on this
// computer with one or more pyro nodes behind it, keeping the node's rules from its interface doc
// (draft v0.2a, /home/tomb/feuerwerk/docs/DMX_RDM_INTERFACE.md) exactly, and saying everything it
// saw: every fire with its time, jack and sender, and every edge it refused and why.
//
//   node test/fake-openfireworks.mjs [--http 8290] [--art 16460] [--sacn 16461] [--bcast 16462]
//                                    [--mcast 16463] [--nodes 2] [--uni 100]
//
// Everything binds 127.0.0.1 only. A node takes safety and fire only from unicast; on one computer
// "broadcast" and "multicast" can't be told from unicast by the address, so they have ports of
// their own here: what arrives on --bcast (Art-Net) or --mcast (sACN) counts as broadcast /
// multicast, and is ignored for safety and fire like the node does (an anomaly each time).
//
// The rules (each a constant below):
//   - safety valid only while channel 1 is in 153..204 AND channel 2 is exactly 90, both together,
//     stable for 1 s; valid again after 3 valid frames spanning 100 ms if it was valid less than
//     10 s ago
//   - every sender with a frame in the last 2 s must send a valid safety (any at 0 closes it); only
//     the senders with the highest sACN priority count (Art-Net = 100); up to 4 senders tracked;
//     senders told apart by IP + UDP port (+ the sACN CID)
//   - a jack fires on a rising edge in one sender's own stream: below 26, then 128 or more, once per
//     edge; a channel already high when the safety comes up is ignored until it was below 26 once
//   - it fires only while the safety is valid, the node is ARMED and its DMX is on (DMX is OFF by
//     default, as on the node: `dmx on`; a test turns it on with POST /node { dmx: true }); two
//     nodes whose 26 channels overlap are both ignored
//   - gaps in the stream (firmware notes, "Gaps in the stream"): the safety is evaluated only when a
//     frame arrives. A gap of up to 2 s (no frame from any sender, checked on arrival) changes
//     nothing: the next valid frame is valid at once, the senders keep their edge history. Over 2 s
//     everything is reset: the safety needs the short-gap rule (3 frames + 100 ms, valid < 10 s ago)
//     or else 1 s, and every sender counts as new (a fire channel must be seen < 26 before an edge).
//     A sender silent for 2 s drops out of the "all senders" check, loses its place (its slot is the
//     first to go when a fifth sender comes) and comes back as new: its fire channels must be seen
//     < 26 again before an edge fires, even while other senders kept the node busy. Up to 2 s it
//     still counts in the check (firmware answers 2).
//   - the fire path: pending fires are a bit mask per node, sent as one fleet command per 40 ms
//     batch; edges on the same jack before the batch goes (from one sender or several) are ONE
//     command (logged as `merged`). An edge after it went gives a second command, which the node
//     refuses as "already fired" unless the jack has an override (POST /node { override: [j] }, the
//     operator's web UI on the real node), which lets exactly one more shot through
//   - "already fired" stays across runs: disarm and re-arm don't clear it, a jack read as fired (4)
//     stays fired. Only unplugging it (POST /node { jack: [j, 0] }, the jack reads "no plug") or a
//     restart of the node (POST /node { restart: true }) clears it; a jack set to 4 by hand counts as
//     fired too (firmware answers 2)
//   - PYRO_STATUS byte 30 (safety as the node sees it) drops to 0 0.5 s after the last frame
//   - while ARMED a SET of DMX_START_ADDRESS or DEVICE_LABEL gets NACK NR_WRITE_PROTECT (0x0004)
//
// Answers ArtPoll (one ArtPollReply for the master, Status1 bit 1 "RDM capable", short name exactly
// "OpenFireworks", long name "OpenFireworks fleet master #1 (<k> nodes)"), ArtTodRequest /
// ArtTodControl (ArtTodData with every node), ArtRdm: DEVICE_INFO, SUPPORTED_PARAMETERS,
// PARAMETER_DESCRIPTION (0x8001), DEVICE_MODEL_DESCRIPTION, MANUFACTURER_LABEL, DEVICE_LABEL
// (GET/SET), SOFTWARE_VERSION_LABEL, DMX_START_ADDRESS (GET/SET), IDENTIFY_DEVICE (GET/SET),
// SENSOR_DEFINITION, SENSOR_VALUE, STATUS_MESSAGES, STATUS_ID_DESCRIPTION, PYRO_STATUS (0x8001).
//
// HTTP:
//   GET  /state.json   the nodes (address, label, armed, dmx, jacks, safety valid, anomalies), the
//                      senders, frames counted (unicast, broadcast, multicast), safety's first rise
//   GET  /log.json     { fires: [{ at, edge, node, jack, sender }], refused: [{ at, node, jack, sender, why }],
//                        merged: [{ at, node, jack, sender }] (an edge on a jack already in the batch),
//                        changes: [{ at, node, sender, safety, key }] (each change of channels 1 and 2) }
//                      (at: ms, this process's performance.now() + timeOrigin = wall clock ms; a fire's
//                      `at` is when its batch went, `edge` when the rising edge came in)
//   POST /reset        forget the log, the senders and the frames; nodes back to their defaults
//   POST /node         { n, armed?, dmx?, address?, label?, jacks?: [24 states], jack?: [j, state], override?: [jacks],
//                        restart?: true }
//                      (a jack set to 0 is unplugged: its "already fired" goes; a fired jack set to anything
//                      else stays fired, as the node's own memory of it does. override adds one more shot
//                      for each jack named, used up when it fires. restart: the node rebooted, its
//                      "already fired" and overrides gone, its safety and edges new, a fired jack then
//                      reads open: the match is spent)
//   (state.json's nodes carry `last`: the node's 26 channels in the last frame it got, from any sender,
//   `resets`: how often a gap over 2 s reset it, `fired`: the jacks it remembers as fired, `override`:
//   the jacks with one more shot, `restarts`; a sender's `returns`: how often it came back after 2 s)
//   POST /message      { n, id, d1?, d2? }  a status message queued on node n (taken by a GET)
import dgram from 'node:dgram';
import http from 'node:http';

// ---- the node's rules (v0.2a): the same numbers as the sequencer's src/model/pyro.ts
const SAFETY_LO = 153, SAFETY_HI = 204, KEY = 0x5a;
const STABLE_MS = 1000, REVALID_GAP_MS = 10000, REVALID_FRAMES = 3, REVALID_MS = 100;
const FIRE_LOW = 26, FIRE_HIGH = 128;
const SENDER_MS = 2000, NO_FRAME_MS = 2000, SEEN_DROP_MS = 500, MAX_SENDERS = 4, BATCH_MS = 40;
const FOOTPRINT = 26, JACKS = 24;
const NR_WRITE_PROTECT = 0x0004, NR_UNKNOWN_PID = 0x0000, NR_FORMAT_ERROR = 0x0001;
const MAKER = 0x7ff0, MODEL = 0x0001, CATEGORY = 0x0402, SENSORS = 28;
const PID = { STATUS_MESSAGES: 0x0030, STATUS_ID_DESC: 0x0031, SUPPORTED: 0x0050, PARAM_DESC: 0x0051, DEVICE_INFO: 0x0060, MODEL_DESC: 0x0080, MFG_LABEL: 0x0081, DEVICE_LABEL: 0x0082, SW_LABEL: 0x00c0, START_ADDRESS: 0x00f0, SENSOR_DEF: 0x0200, SENSOR_VALUE: 0x0201, IDENTIFY: 0x1000, PYRO_STATUS: 0x8001 };
const STATE = { safe: 0, armed: 1, fault: 2, seq: 3 };

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const HTTP = arg('http', 8290), ART = arg('art', 16460), SACN = arg('sacn', 16461), BCAST = arg('bcast', 16462), MCAST = arg('mcast', 16463);
const NODES = arg('nodes', 2), UNI = arg('uni', 100);
const HOST = '127.0.0.1';
const now = () => performance.now();
const wall = (t) => Math.round(performance.timeOrigin + t);

// ---- the fleet
let nodes, senders, fires, refused, counts, firstSafety, changes, merged, batch;
function defaults() {
  nodes = Array.from({ length: NODES }, (_, i) => ({
    n: i + 1, uid: [0x7f, 0xf0, 0x00, 0x00, 0x10, i + 1], address: 1 + i * FOOTPRINT, label: `Node ${i + 1}`,
    armed: false, dmx: false, identify: false, jacks: new Array(JACKS).fill(1), anomalies: 0, msgs: [],
    valid: false, validSince: null, lastValid: -Infinity, lastFrame: -Infinity, last: null, resets: 0,
    done: new Set(), override: new Set(),                                 // (jacks fired once; jacks the operator lets fire again)
  }));
  senders = new Map(); fires = []; refused = []; changes = []; merged = []; batch = new Map(); counts = { unicast: 0, broadcast: 0, multicast: 0, sacn: 0 }; firstSafety = null;
}
defaults();
const uidHex = (u) => u.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase().replace(/^(.{4})/, '$1:');
const anomaly = (node) => { node.anomalies = Math.min(255, node.anomalies + 1); };
// two nodes whose ranges overlap: both ignored
const overlapping = (node) => nodes.some((o) => o !== node && o.address < node.address + FOOTPRINT && node.address < o.address + FOOTPRINT);

// one frame from one sender (unicast only, the caller checked)
function frame(key, prio, data) {
  const t = now();
  let s = senders.get(key);
  // (silent over 2 s: it lost its place, it's a new sender now, with no edge history)
  if (s && t - s.last > SENDER_MS) { s.per = new Map(); s.returns = (s.returns ?? 0) + 1; }
  if (!s) {
    if (senders.size >= MAX_SENDERS) { const old = [...senders].sort((a, b) => a[1].last - b[1].last)[0]; senders.delete(old[0]); }
    s = { key, prio, last: t, frames: 0, per: new Map(), returns: 0 };
    senders.set(key, s);
  }
  s.last = t; s.prio = prio; s.frames++;
  // (a gap over 2 s since this node's last frame from anyone: all its state reset, every sender new)
  for (const node of nodes) if (node.lastFrame > -Infinity && t - node.lastFrame > NO_FRAME_MS) {
    for (const x of senders.values()) x.per.delete(node.n);
    node.valid = false; node.resets++;
  }
  for (const node of nodes) {
    let p = s.per.get(node.n);
    if (!p) { p = { since: null, run: 0, low: new Array(JACKS).fill(false) }; s.per.set(node.n, p); }
    const at = node.address - 1;
    const v = (i) => (at + i < data.length ? data[at + i] : undefined);     // (a short frame: unknown)
    const ok = v(0) !== undefined && v(0) >= SAFETY_LO && v(0) <= SAFETY_HI && v(1) === KEY;
    if (ok) { if (p.since === null) { p.since = t; p.run = 0; } p.run++; } else { p.since = null; p.run = 0; }
    p.values = Array.from({ length: JACKS }, (_, j) => v(2 + j));
    node.last = Array.from({ length: FOOTPRINT }, (_, i) => v(i) ?? null);
    // (every change of safety or key in a sender's stream, and every frame with a fire channel high)
    if (p.last?.[0] !== v(0) || p.last?.[1] !== v(1)) { changes.push({ at: wall(t), node: node.n, sender: key, safety: v(0) ?? null, key: v(1) ?? null }); if (changes.length > 5000) changes.shift(); }
    p.last = [v(0), v(1)];
    if (p.values.some((x) => x !== undefined && x >= FIRE_HIGH)) node.highFrames = (node.highFrames ?? 0) + 1;
    node.lastFrame = t;
  }
  evaluate(t);
  // the edges, in this sender's own stream
  for (const node of nodes) {
    const p = s.per.get(node.n);
    for (let j = 0; j < JACKS; j++) {
      const x = p.values[j];
      if (x === undefined) continue;
      if (x < FIRE_LOW) { p.low[j] = true; continue; }
      if (x < FIRE_HIGH || !p.low[j]) continue;
      p.low[j] = false;                                                   // (one edge, once)
      const why = !node.dmx ? 'dmx off' : overlapping(node) ? 'overlap' : !node.valid ? 'safety not valid' : !node.armed ? 'not armed' : null;    // (valid: as of this frame, evaluated on its arrival)
      const rec = { at: wall(t), node: node.n, jack: j + 1, sender: key };
      if (why) { refused.push({ ...rec, why }); if (why === 'overlap') anomaly(node); continue; }
      // (into the next fleet command: a mask per node, the same jack twice is one bit)
      const k = `${node.n}:${j + 1}`;
      if (batch.has(k)) { merged.push(rec); continue; }
      batch.set(k, rec);
    }
  }
}
// every 40 ms the batch goes out as one fleet command: each jack in it fires once
setInterval(() => {
  if (!batch.size) return;
  const at = wall(now());
  for (const rec of batch.values()) {
    const node = nodes.find((n) => n.n === rec.node);
    // (a second command for a jack that has fired: refused, unless the operator set an override)
    if (node.done.has(rec.jack) && !node.override.has(rec.jack)) { refused.push({ ...rec, at, why: 'already fired' }); continue; }
    if (node.done.has(rec.jack)) node.override.delete(rec.jack);         // (the override's one more shot, used up)
    node.done.add(rec.jack);
    fires.push({ at, edge: rec.at, node: rec.node, jack: rec.jack, sender: rec.sender });
    node.jacks[rec.jack - 1] = 4;                                         // fired
  }
  batch.clear();
}, BATCH_MS);
// the safety per node: every sender with a frame in the last 2 s (of the highest priority) valid
function evaluate(t) {
  const live = [...senders.values()].filter((s) => t - s.last <= SENDER_MS);
  const top = Math.max(-1, ...live.map((s) => s.prio));
  const counted = live.filter((s) => s.prio === top);
  for (const node of nodes) {
    // (evaluated on arrival only: between frames it stays as the last frame left it; the reset after a
    // gap over 2 s happens with the next frame, frame() above)
    let valid = node.dmx && !overlapping(node) && counted.length > 0;
    if (valid) for (const s of counted) {
      const p = s.per.get(node.n);
      if (!p || p.since === null) { valid = false; break; }
      const held = t - p.since;
      const short = t - node.lastValid < REVALID_GAP_MS && p.run >= REVALID_FRAMES && held >= REVALID_MS;
      if (!(held >= STABLE_MS || short)) { valid = false; break; }
    }
    if (valid && !node.valid && firstSafety === null) firstSafety = wall(t);
    if (counted.length > 1 && counted.some((s) => s.per.get(node.n)?.since === null) && counted.some((s) => s.per.get(node.n)?.since !== null) && !node.mixed) { node.mixed = true; anomaly(node); }
    node.valid = valid;
    if (valid) node.lastValid = t;
  }
}
// (no frame for 2 s: no fires until frames return; PYRO_STATUS byte 30 drops after 0.5 s)
const seen = (node) => node.valid && now() - node.lastFrame <= SEEN_DROP_MS;

// ---- Art-Net
const ID = Buffer.from('Art-Net\0');
const isArt = (b) => b.length >= 12 && b.subarray(0, 8).equals(ID);
function artDmx(b, from, broadcast) {
  if (b.length < 18) return;
  const uni = b[14] | ((b[15] & 0x7f) << 8), len = (b[16] << 8) | b[17];
  if (uni !== UNI) return;
  if (broadcast) { counts.broadcast++; for (const n of nodes) if (b[18] > 0) anomaly(n); return; }
  counts.unicast++;
  frame(`${from.address}:${from.port}`, 100, b.subarray(18, 18 + len));
}
function pollReply() {
  const p = Buffer.alloc(239);
  ID.copy(p); p.writeUInt16LE(0x2100, 8);
  Buffer.from([127, 0, 0, 1]).copy(p, 10); p.writeUInt16LE(6454, 14);
  p[18] = (UNI >> 8) & 0x7f; p[19] = (UNI >> 4) & 0x0f;
  p[23] = 0x02;                                                           // Status1 bit 1: RDM capable
  p.write('OpenFireworks', 26); p.write(`OpenFireworks fleet master #1 (${nodes.length} nodes)`, 44);
  p.writeUInt16BE(1, 172); p[174] = 0x80; p[190] = UNI & 0x0f; p[200] = 0x00;   // one port, ST_NODE
  return p;
}
function todData() {
  const p = Buffer.alloc(28 + 6 * nodes.length);
  ID.copy(p); p.writeUInt16LE(0x8100, 8); p[11] = 14; p[12] = 1;
  p[21] = (UNI >> 8) & 0x7f; p[23] = UNI & 0xff;
  p.writeUInt16BE(nodes.length, 24); p[26] = 0; p[27] = nodes.length;
  nodes.forEach((n, i) => Buffer.from(n.uid).copy(p, 28 + i * 6));
  return p;
}
// an RDM answer as ArtRdm (without its start code)
function rdmAnswer(req, node, type, pd) {
  const n = 24 + pd.length;
  const r = Buffer.alloc(n + 2);
  r[0] = 0xcc; r[1] = 0x01; r[2] = n;
  Buffer.from(req.src).copy(r, 3); Buffer.from(node.uid).copy(r, 9);
  r[15] = req.tn; r[16] = type; r[17] = 0; r.writeUInt16BE(0, 18);
  r[20] = req.cc + 1; r.writeUInt16BE(req.pid, 21); r[23] = pd.length; pd.copy(r, 24);
  let sum = 0; for (let i = 0; i < n; i++) sum += r[i];
  r.writeUInt16BE(sum & 0xffff, n);
  const p = Buffer.alloc(24 + r.length - 1);
  ID.copy(p); p.writeUInt16LE(0x8300, 8); p[11] = 14; p[12] = 1;
  p[21] = (UNI >> 8) & 0x7f; p[23] = UNI & 0xff;
  r.copy(p, 24, 1);
  return p;
}
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
const ack = (pd = Buffer.alloc(0)) => ({ type: 0, pd });
const nack = (reason) => ({ type: 2, pd: u16(reason) });
const sensorNames = ['VSYS', 'VFIRE', 'Chip temp', 'State', ...Array.from({ length: JACKS }, (_, j) => `J${j + 1}`)];
function sensorValue(node, i) {
  if (i === 0) return 12000; if (i === 1) return node.armed ? 24000 : 0; if (i === 2) return 31;
  if (i === 3) return node.armed ? STATE.armed : STATE.safe;
  return node.jacks[i - 4];
}
function rdm(node, req) {
  const set = req.cc === 0x30, pd = req.pd;
  switch (req.pid) {
    case PID.DEVICE_INFO: {
      const b = Buffer.alloc(19);
      b[0] = 1; b.writeUInt16BE(MODEL, 2); b.writeUInt16BE(CATEGORY, 4); b.writeUInt32BE(0x00020000, 6);
      b.writeUInt16BE(FOOTPRINT, 10); b[12] = 1; b[13] = 1; b.writeUInt16BE(node.address, 14); b.writeUInt16BE(0, 16); b[18] = SENSORS;
      return ack(b);
    }
    case PID.SUPPORTED: return ack(Buffer.concat([0x0030, 0x0031, 0x0051, 0x0080, 0x0081, 0x0082, 0x00c0, 0x00f0, 0x0200, 0x0201, 0x1000, 0x8001].map(u16)));
    case PID.PARAM_DESC: {
      if (pd.length < 2 || pd.readUInt16BE(0) !== PID.PYRO_STATUS) return nack(NR_FORMAT_ERROR);
      const b = Buffer.alloc(20); b.writeUInt16BE(PID.PYRO_STATUS, 0); b[2] = 32; b[3] = 0x00; b[4] = 0x01;
      return ack(Buffer.concat([b, Buffer.from('PYRO_STATUS')]));
    }
    case PID.MODEL_DESC: return ack(Buffer.from('OpenFireworks node v2, 24 ch'));
    case PID.MFG_LABEL: return ack(Buffer.from('OpenFireworks'));
    case PID.SW_LABEL: return ack(Buffer.from('fake 0.2a'));
    case PID.DEVICE_LABEL:
      if (!set) return ack(Buffer.from(node.label));
      if (node.armed) return nack(NR_WRITE_PROTECT);
      node.label = pd.toString('latin1').slice(0, 32); return ack();
    case PID.START_ADDRESS:
      if (!set) return ack(u16(node.address));
      if (node.armed) return nack(NR_WRITE_PROTECT);
      { const a = pd.length >= 2 ? pd.readUInt16BE(0) : 0; if (a < 1 || a > 512 - FOOTPRINT + 1) return nack(NR_FORMAT_ERROR); node.address = a; }
      for (const s of senders.values()) s.per.delete(node.n);              // (an address change resets its safety and edges)
      return ack();
    case PID.IDENTIFY:
      if (!set) return ack(Buffer.from([node.identify ? 1 : 0]));
      node.identify = pd[0] === 1; return ack();
    case PID.SENSOR_DEF: {
      const i = pd[0];
      if (i >= SENSORS) return nack(NR_FORMAT_ERROR);
      // (E1.20 A-12 type, A-13 unit, A-14 prefix: the voltages are voltage in volts DC (2) with milli (0x03),
      // as the interface doc says, the chip temperature in centigrade (1), the rest plain numbers)
      const b = Buffer.alloc(13); b[0] = i; b[1] = i < 2 ? 1 : i === 2 ? 0 : 0x7f; b[2] = i < 2 ? 2 : i === 2 ? 1 : 0; b[3] = i < 2 ? 0x03 : 0;
      return ack(Buffer.concat([b, Buffer.from(sensorNames[i])]));
    }
    case PID.SENSOR_VALUE: {
      const i = pd[0];
      if (i >= SENSORS) return nack(NR_FORMAT_ERROR);
      const v = sensorValue(node, i), b = Buffer.alloc(9); b[0] = i; b.writeInt16BE(v > 32767 ? 32767 : v, 1); b.writeInt16BE(v > 32767 ? 32767 : v, 5);
      return ack(b);
    }
    case PID.STATUS_MESSAGES: {
      const out = Buffer.concat(node.msgs.map((m) => { const b = Buffer.alloc(9); b[2] = 0x02; b.writeUInt16BE(m.id, 3); b.writeInt16BE(m.d1 ?? 0, 5); b.writeInt16BE(m.d2 ?? 0, 7); return b; }));
      node.msgs = [];
      return ack(out);
    }
    case PID.STATUS_ID_DESC: return ack(Buffer.from(`Anomaly ${pd.length >= 2 ? pd.readUInt16BE(0).toString(16) : ''}`));
    case PID.PYRO_STATUS: {
      if (set) return nack(0x0005);                                       // NR_UNSUPPORTED_COMMAND_CLASS
      const b = Buffer.alloc(32);
      b[0] = node.armed ? STATE.armed : STATE.safe; b.writeUInt16BE(12000, 1); b.writeUInt16BE(node.armed ? 24000 : 0, 3); b.writeInt8(31, 5);
      for (let j = 0; j < JACKS; j++) b[6 + j] = node.jacks[j];
      b[30] = seen(node) ? 1 : 0; b[31] = node.anomalies;
      return ack(b);
    }
  }
  return nack(NR_UNKNOWN_PID);
}
function artRdm(sock, b, from) {
  const r = b.subarray(24);
  if (r.length < 25 || r[0] !== 0x01) return;
  const n = r[1];
  if (r.length < n + 1) return;
  let sum = 0xcc; for (let i = 0; i < n - 1; i++) sum += r[i];
  if ((sum & 0xffff) !== r.readUInt16BE(n - 1)) return;
  const dest = [...r.subarray(2, 8)], req = { src: [...r.subarray(8, 14)], tn: r[14], cc: r[19], pid: r.readUInt16BE(20), pd: r.subarray(23, 23 + r[22]) };
  const node = nodes.find((x) => x.uid.every((v, i) => v === dest[i]));
  if (!node) return;
  const a = rdm(node, req);
  sock.send(rdmAnswer(req, node, a.type, a.pd), from.port, from.address);
}
function onArt(sock, broadcast) {
  return (b, from) => {
    if (!isArt(b)) return;
    const op = b.readUInt16LE(8);
    if (op === 0x5000) return artDmx(b, from, broadcast);
    if (op === 0x2000) return sock.send(pollReply(), from.port, from.address);       // (ArtPoll may come by broadcast)
    if (op === 0x8000 || op === 0x8200) return sock.send(todData(), from.port, from.address);
    if (op === 0x8300) return artRdm(sock, b, from);
  };
}

// ---- sACN (E1.31): universe UNI + 1
function onSacn(multicast) {
  return (b, from) => {
    if (b.length < 126 || b.toString('latin1', 4, 13) !== 'ASC-E1.17') return;
    const uni = b.readUInt16BE(113), prio = b[108], cid = b.subarray(22, 38).toString('hex');
    if (uni !== UNI + 1 || b[125] !== 0) return;
    if (multicast) { counts.multicast++; return; }
    counts.sacn++;
    const n = b.readUInt16BE(123) - 1;
    frame(`${from.address}:${from.port}/${cid}`, prio, b.subarray(126, 126 + n));
  };
}

const bind = (port, fn) => { const s = dgram.createSocket('udp4'); s.on('message', fn(s)); s.bind(port, HOST); return s; };
bind(ART, (s) => onArt(s, false));
bind(BCAST, (s) => onArt(s, true));
bind(SACN, () => onSacn(false));
bind(MCAST, () => onSacn(true));

// A jack as the node reads it: unplugged (0) clears "already fired"; a fired one stays fired whatever
// else it's set to (only the plug coming out, or a restart, clears it); 4 by hand counts as fired.
function setJack(node, j, v) {
  if (!(j >= 1 && j <= JACKS)) return;
  if (v === 0) { node.done.delete(j); node.override.delete(j); node.jacks[j - 1] = 0; return; }
  if (v === 4) node.done.add(j);
  node.jacks[j - 1] = node.done.has(j) ? 4 : v;
}
// The node rebooted: what it remembered is gone (fired jacks, overrides, its safety and every
// sender's edges for it); a spent match reads open.
function restart(node) {
  for (const j of node.done) node.jacks[j - 1] = 2;
  node.done = new Set(); node.override = new Set();
  for (const x of senders.values()) x.per.delete(node.n);
  node.valid = false; node.validSince = null; node.lastValid = -Infinity; node.lastFrame = -Infinity; node.restarts = (node.restarts ?? 0) + 1;
}

// ---- HTTP
const body = (req) => new Promise((r) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => { try { r(d ? JSON.parse(d) : {}); } catch { r({}); } }); });
http.createServer(async (req, res) => {
  const json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(o)); };
  const url = new URL(req.url, `http://${HOST}`);
  if (req.method === 'GET' && url.pathname === '/state.json') {
    const t = now();
    return json({ universe: UNI, counts, firstSafety, nodes: nodes.map((n) => ({ n: n.n, uid: uidHex(n.uid), address: n.address, label: n.label, armed: n.armed, dmx: n.dmx, identify: n.identify, jacks: n.jacks, valid: n.valid && t - n.lastFrame <= NO_FRAME_MS, seen: seen(n), anomalies: n.anomalies, highFrames: n.highFrames ?? 0, lastFrameAgo: Math.round(t - n.lastFrame), last: n.last, resets: n.resets, fired: [...n.done].sort((a, b) => a - b), override: [...n.override].sort((a, b) => a - b), restarts: n.restarts ?? 0 })),
      senders: [...senders.values()].map((s) => ({ key: s.key, prio: s.prio, frames: s.frames, ago: Math.round(t - s.last), returns: s.returns ?? 0 })) });
  }
  if (req.method === 'GET' && url.pathname === '/log.json') return json({ fires, refused, merged, changes });
  if (req.method === 'POST' && url.pathname === '/reset') { defaults(); return json({ ok: true }); }
  if (req.method === 'POST' && url.pathname === '/node') {
    const b = await body(req), node = nodes.find((x) => x.n === b.n);
    if (!node) return json({ ok: false }, 404);
    if (typeof b.armed === 'boolean') node.armed = b.armed;
    if (typeof b.dmx === 'boolean') node.dmx = b.dmx;
    if (Number.isInteger(b.address)) node.address = b.address;
    if (typeof b.label === 'string') node.label = b.label;
    if (b.restart === true) restart(node);
    if (Array.isArray(b.jacks) && b.jacks.length === JACKS) b.jacks.forEach((v, j) => setJack(node, j + 1, Number(v)));
    if (Array.isArray(b.jack)) setJack(node, Number(b.jack[0]), Number(b.jack[1]));
    if (Array.isArray(b.override)) for (const j of b.override.map(Number)) node.override.add(j);
    return json({ ok: true });
  }
  if (req.method === 'POST' && url.pathname === '/message') {
    const b = await body(req), node = nodes.find((x) => x.n === b.n);
    if (!node) return json({ ok: false }, 404);
    node.msgs.push({ id: b.id ?? 0x8001, d1: b.d1 ?? 0, d2: b.d2 ?? 0 });
    return json({ ok: true });
  }
  json({ error: 'not found' }, 404);
}).listen(HTTP, HOST, () => console.log(`fake OpenFireworks: http ${HTTP}, Art-Net ${ART} (broadcast ${BCAST}), sACN ${SACN} (multicast ${MCAST}), ${NODES} nodes on universe ${UNI}`));
