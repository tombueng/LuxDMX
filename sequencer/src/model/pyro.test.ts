// The pyro node's protocol, pure: the writer, the constants against the node's rules, recognising a
// node over RDM, its status, the shots, the song's plan, the engine's safety and shots frame by frame
// (engine/pyro.ts PyroRun), the run records and the file (mend, schema).
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import {
  cleanShots, DEFAULT_UNIVERSE, FIRE_CH, FIRE_HIGH, FIRE_LOW, FIRE_ON, FOOTPRINT, fromHex, healthOf, isOpenFireworks, isWriteProtect, JACKS, KEY_CH, KEY_ON,
  LEAD_S, MIN_FPS, NR_WRITE_PROTECT, openFireworksType, parsePyroStatus, PULSE_S, pyroUsable, REVALID_GAP_S, REVALID_S, SAFETY_CH, SAFETY_ON, SAFETY_STABLE_S,
  SAFETY_WINDOW, SHORT_LEAD_S, PYRO_LATE_S, PYRO_FRAME_S, STREAM_RESET_S, NO_FRAME_S, SAFETY_OFF, KEY_OFF, jackUses, shotsSaid, overlaps, tooManyNodes, defaultAddress, NODES_PER_FIRE, songPlan, songWindowFrom, writeNode, PID_PYRO_STATUS, RDM_MODEL,
} from './pyro';
import { PyroRun } from '../engine/pyro';
import { applyResult, checkRun, cleanRuns, finishRun, keepRuns, markSkipped, newRun, notOff, refusedFired, RUNS_MAX, shotWhy } from './pyroRuns';
import { parseShow, serializeShow, FORMAT_VERSION } from './format';
import type { Fixture } from './types';

const node = (over: Partial<Fixture> = {}): Fixture => ({ id: 'N', name: 'Node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0, y: 0, ...over } as Fixture);
const MODE = openFireworksType().modes[0];

describe('the writer (model/pyro.ts writeNode)', () => {
  it('safety down: all 26 channels 0, whatever was in the buffer', () => {
    const b = new Uint8Array(512).fill(255);
    writeNode(b, 10, false, new Set([1, 2, 24]));
    expect([...b.slice(10, 10 + FOOTPRINT)].every((v) => v === 0)).toBe(true);
    expect(b[9]).toBe(255); expect(b[10 + FOOTPRINT]).toBe(255);     // (only its footprint)
  });
  it('safety up: 178 and the key 90 in the same frame, fire channels 0 unless firing', () => {
    const b = new Uint8Array(512).fill(200);
    writeNode(b, 0, true, new Set());
    expect(b[SAFETY_CH]).toBe(SAFETY_ON); expect(b[KEY_CH]).toBe(KEY_ON); expect(KEY_ON).toBe(90);
    for (let j = 1; j <= JACKS; j++) expect(b[FIRE_CH + j - 1]).toBe(0);
  });
  it('a firing jack is 255 only while the safety is up', () => {
    const b = new Uint8Array(512);
    writeNode(b, 0, true, new Set([5]));
    expect(b[FIRE_CH + 4]).toBe(FIRE_ON);
    writeNode(b, 0, false, new Set([5]));
    expect(b[FIRE_CH + 4]).toBe(0); expect(b[SAFETY_CH]).toBe(0); expect(b[KEY_CH]).toBe(0);
  });
  it('a node that isn\'t 26 channels (not usable) only ever gets 0', () => {
    const b = new Uint8Array(512).fill(9);
    writeNode(b, 0, true, new Set([1]), false);
    expect([...b.slice(0, FOOTPRINT)].every((v) => v === 0)).toBe(true);
  });
  it('a node at the end of a universe never writes past it', () => {
    const b = new Uint8Array(512);
    writeNode(b, 500, true, new Set([10]));          // (J10 on channel 512)
    expect(b.length).toBe(512); expect(b[500]).toBe(SAFETY_ON); expect(b[511]).toBe(FIRE_ON);
  });
});

describe('the numbers against the node\'s rules', () => {
  it('the safety is in the window, the fire values make an edge', () => {
    expect(SAFETY_ON).toBeGreaterThanOrEqual(SAFETY_WINDOW[0]); expect(SAFETY_ON).toBeLessThanOrEqual(SAFETY_WINDOW[1]);
    expect(0).toBeLessThan(FIRE_LOW); expect(FIRE_ON).toBeGreaterThanOrEqual(FIRE_HIGH);
  });
  it('a pulse is at least 100 ms and 3 frames at the slowest rate the node may see', () => {
    expect(PULSE_S).toBeGreaterThanOrEqual(0.1); expect(PULSE_S).toBeGreaterThanOrEqual(3 / MIN_FPS);
  });
  it('the lead is longer than the node needs, the short one longer than its 3 frames', () => {
    expect(LEAD_S).toBeGreaterThan(SAFETY_STABLE_S); expect(SHORT_LEAD_S).toBeGreaterThan(REVALID_S); expect(REVALID_GAP_S).toBe(10);
  });
  it('the built-in type: 26 channels, safety, key, J1..J24, all 0 by default, the pyro protocol', () => {
    const t = openFireworksType();
    expect(t.manufacturer).toBe('OpenFireworks'); expect(t.model).toBe('Node (24 ch)');
    expect(MODE.channels.map((c) => c.name).slice(0, 3)).toEqual(['Safety', 'Key', 'Fire J1']);
    expect(MODE.channels.length).toBe(FOOTPRINT); expect(MODE.channels.every((c) => c.default === 0)).toBe(true);
    expect(pyroUsable(MODE)).toBe(true); expect(DEFAULT_UNIVERSE).toBe(100);
  });
});

describe('RDM: a node is told by its maker\'s name and model, never by 0x7FF0 alone', () => {
  it('maker label "OpenFireworks" + model 1', () => {
    expect(isOpenFireworks({ maker: 'OpenFireworks', modelId: RDM_MODEL })).toBe(true);
    expect(isOpenFireworks({ maker: 'OpenFireworks', modelId: 2 })).toBe(false);
    expect(isOpenFireworks({ maker: 'LuxDMX', modelId: 1 })).toBe(false);          // (Link's own controller is 0x7FF0 too)
    expect(isOpenFireworks({ maker: '', modelId: 1 })).toBe(false);
  });
  it('PYRO_STATUS: 32 bytes big-endian', () => {
    const b = new Array(32).fill(0);
    b[0] = 1; b[1] = 0x2e; b[2] = 0xe0; b[3] = 0x5d; b[4] = 0xc0; b[5] = 0xfb;      // armed, 12000 mV, 24000 mV, -5 °C
    for (let i = 0; i < 24; i++) b[6 + i] = i % 6;
    b[30] = 1; b[31] = 3;
    const h = parsePyroStatus(b)!;
    expect(h).toMatchObject({ state: 'armed', vsys: 12000, vfire: 24000, temp: -5, valid: true, anomalies: 3, from: 'status' });
    expect(h.jacks.slice(0, 6)).toEqual(['none', 'ok', 'open', 'short', 'fired', 'unknown']);
    expect(parsePyroStatus(b.slice(0, 31))).toBeUndefined();
    expect(PID_PYRO_STATUS).toBe(0x8001);
  });
  it('hex from Link, and sensors as the fallback (by number, else in order)', () => {
    expect(fromHex('0aff')).toEqual([10, 255]); expect(fromHex('0g')).toBeUndefined(); expect(fromHex('abc')).toBeUndefined();
    const sensors = [{ name: 'VSYS', value: 12100, num: 0 }, { name: 'VFIRE', value: 0, num: 1 }, { name: 'TEMP', value: 30, num: 2 }, { name: 'STATE', value: 0, num: 3 }, { name: 'J1', value: 1, num: 4 }, { name: 'J2', value: 3, num: 5 }];
    const h = healthOf({ uid: '7FF0:00000001', maker: 'OpenFireworks', modelId: 1, sensors });
    expect(h).toMatchObject({ state: 'safe', vsys: 12100, from: 'sensors' });
    expect(h.jacks.slice(0, 3)).toEqual(['ok', 'short', undefined]);
  });
  it('write protect: by the NACK code or by Link\'s words', () => {
    expect(NR_WRITE_PROTECT).toBe(0x0004);
    expect(isWriteProtect({ ok: false, nack: NR_WRITE_PROTECT })).toBe(true);
    expect(isWriteProtect({ ok: false, nack: 0x0008 })).toBe(false);
    expect(isWriteProtect({ ok: false, error: 'refused (NACK write protect)' })).toBe(true);
    expect(isWriteProtect({ ok: false, error: 'timeout' })).toBe(false);
    expect(isWriteProtect({ ok: true, nack: 4 })).toBe(false);
  });
});

describe('the fleet (v0.2a): addresses, overlaps, nodes per moment', () => {
  it('node n sits at 1 + (n - 1) x 26 by default; 19 fit a universe', () => {
    expect([1, 2, 3].map(defaultAddress)).toEqual([1, 27, 53]); expect(defaultAddress(19) + FOOTPRINT - 1).toBeLessThanOrEqual(512);
  });
  it('two nodes on shared channels are found (the node ignores both)', () => {
    const n = (name: string, address: number, universe = 100) => ({ id: name, name, address, universe });
    expect(overlaps([n('A', 1), n('B', 27), n('C', 53)])).toEqual([]);
    expect(overlaps([n('A', 1), n('B', 26)])).toEqual([['A', 'B']]);
    expect(overlaps([n('A', 1), n('B', 1, 101)])).toEqual([]);
  });
  it('a moment on more than 5 nodes is said (one fire command reaches 5)', () => {
    const shots = (k: number) => Array.from({ length: k }, (_, i) => ({ fixture: `n${i}`, jack: 1 }));
    expect(NODES_PER_FIRE).toBe(5); expect(tooManyNodes(shots(5))).toBe(false); expect(tooManyNodes(shots(6))).toBe(true);
  });
});

describe('shots and the song\'s plan', () => {
  it('clean: real jacks, each once', () => {
    expect(cleanShots([{ fixture: 'N', jack: 1 }, { fixture: 'N', jack: 1 }, { fixture: 'N', jack: 25 }, { fixture: 'N', jack: 0 }, { fixture: 3, jack: 2 }, null, { fixture: 'N', jack: 2.5 }])).toEqual([{ fixture: 'N', jack: 1 }]);
    expect(cleanShots('x')).toEqual([]);
    expect(shotsSaid([{ fixture: 'N', jack: 3 }, { fixture: 'N', jack: 1 }], () => 'Front')).toBe('J1, J3 of Front');
  });
  it('the plan: what\'s after the start point is ahead, what\'s before is skipped, the same every time', () => {
    const items = [{ id: 'a', at: 5, shots: [] }, { id: 'b', at: 10, shots: [] }, { id: 'c', at: 20, shots: [] }];
    const p = songPlan(items, 10, false);
    expect(p.ahead.map((i) => i.id)).toEqual(['c']); expect(p.skipped.map((i) => i.id)).toEqual(['a', 'b']);
    expect(songPlan(items, 10, true).ahead.map((i) => i.id)).toEqual(['b', 'c']);
    expect(songPlan(items, 10, false)).toEqual(p);
    expect(songWindowFrom(p.ahead, 10)).toBeCloseTo(20 - LEAD_S - 0.25);
    expect(songWindowFrom(songPlan(items, 0, true).ahead, 4)).toBe(4);           // (never before the play)
    expect(songWindowFrom([], 3)).toBeUndefined();
  });
});

// ---- the engine's safety, frame by frame (40 fps)
const F = 1 / 40;
function rig(gate = { live: true, link: true, page: true }) {
  const p = new PyroRun(); p.enabled = true; p.gate = gate;
  // (frames(): the frame as it goes out, handed to the output: this rig is the sender)
  const n = node(), frames = () => { const m = new Map<number, Uint8Array>(); p.write(m, [n], () => MODE, t); p.handed(m); return m.get(100)!; };
  let t = 0;
  const step = (s: number, armed = true, blackout = false) => { const end = t + s - 1e-9; while (t < end) { t += F; p.frame(t, armed, blackout); } };
  // (a shot taken in has no result until it's on the wire: `ok: true` here means taken in, not skipped)
  const fire = (jacks: number[], armed = true, blackout = false, at = t, key = 'k') => {
    const r = p.fire(key, jacks.map((j) => ({ fixture: 'N', jack: j })), at, armed, blackout, (id) => (id === 'N' ? { f: n, m: MODE } : undefined));
    return jacks.map((j) => r.find((x) => x.jack === j) ?? { ok: true as const, jack: j, why: undefined });
  };
  return { p, frames, step, fire, now: () => t, set: (x: number) => { t = x; } };
}

describe('the engine\'s safety and shots (engine/pyro.ts)', () => {
  it('disabled (a render, the 3D preview): never anything, whatever is asked', () => {
    const p = new PyroRun(); p.gate = { live: true, link: true, page: true };
    p.open('w', 0); p.frame(5, true, false);
    expect(p.safety).toBe(false);
    expect(p.fire('k', [{ fixture: 'N', jack: 1 }], 5, true, false, () => ({ f: node(), m: MODE }))).toEqual([]);
  });
  it('no window: the safety stays 0 even armed and live', () => {
    const r = rig(); r.step(3);
    expect(r.p.safety).toBe(false); expect(r.frames()[0]).toBe(0);
  });
  it('a window opens: the safety (and the key) from the next frame, all fire channels 0', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(F);
    const f = r.frames();
    expect(f[0]).toBe(SAFETY_ON); expect(f[1]).toBe(KEY_ON); expect([...f.slice(2, 26)].every((v) => v === 0)).toBe(true);
  });
  it('a shot before the lead: skipped ("early"), nothing on the wire', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S - 0.1);
    const res = r.fire([3]);
    expect(res[0]).toMatchObject({ ok: false, why: 'early' });
    r.step(F); expect(r.frames()[FIRE_CH + 2]).toBe(0);
  });
  it('a shot after the lead: 255 for PULSE_S (more than 3 frames), then 0 again', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.05);
    expect(r.fire([3, 7]).every((x) => x.ok)).toBe(true);
    const seen: number[] = [];
    for (let i = 0; i < 20; i++) { seen.push(r.frames()[FIRE_CH + 2]); r.step(F); }
    const high = seen.filter((v) => v === FIRE_ON).length;
    expect(high).toBeGreaterThanOrEqual(Math.round(PULSE_S / F) - 1); expect(high * F).toBeGreaterThanOrEqual(0.1);
    expect(seen.at(-1)).toBe(0);
  });
  it('the gate shut: the safety drops in the very next frame, a pulse in flight dies with it', () => {
    for (const shut of ['disarm', 'blackout', 'blind', 'link', 'page', 'close'] as const) {
      const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.05);
      r.fire([1]); r.step(F); expect(r.frames()[FIRE_CH]).toBe(FIRE_ON);
      const armed = shut !== 'disarm', bo = shut === 'blackout';
      if (shut === 'blind') r.p.gate = { ...r.p.gate, live: false };
      if (shut === 'link') r.p.gate = { ...r.p.gate, link: false };
      if (shut === 'page') r.p.gate = { ...r.p.gate, page: false };
      if (shut === 'close') r.p.close('w');
      r.step(F, armed, bo);
      const f = r.frames();
      expect([shut, f[0], f[1], f[FIRE_CH]]).toEqual([shut, 0, 0, 0]);
    }
  });
  it('why a shot is skipped, in order: page, blind, disarmed, blackout, link, no node', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.1);
    expect(r.fire([1], false)[0].why).toBe('disarmed');
    expect(r.fire([1], true, true)[0].why).toBe('blackout');
    r.p.gate = { live: false, link: true, page: true }; expect(r.fire([1])[0].why).toBe('blind');
    r.p.gate = { live: true, link: false, page: true }; expect(r.fire([1])[0].why).toBe('link');
    r.p.gate = { live: true, link: true, page: false }; expect(r.fire([1])[0].why).toBe('page');
    r.p.gate = { live: true, link: true, page: true };
    expect(r.p.fire('k', [{ fixture: 'gone', jack: 1 }], r.now(), true, false, () => undefined)[0].why).toBe('nonode');
  });
  it('releasing Blackout or arming fires nothing by itself: the next shot needs the lead again', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.1, true, true);      // (in Blackout all along)
    expect(r.p.safety).toBe(false);
    r.step(F); expect(r.fire([1])[0].why).toBe('early');                      // (released: up a frame, a shot is early)
    r.step(2); expect(r.fire([2])[0].ok).toBe(true);
  });
  it('a short gap (a pause under 10 s): the safety is valid again after the short lead', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.5);
    r.p.close('w'); r.step(3);                                                // paused 3 s
    r.p.open('w', r.now()); r.step(F);
    expect(r.fire([1])[0].why).toBe('early');                                // (one frame: too soon)
    r.step(SHORT_LEAD_S); expect(r.fire([2])[0].ok).toBe(true);
  });
  it('a long gap (10 s or more): the full lead again', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.5);
    r.p.close('w'); r.step(REVALID_GAP_S + 0.5);
    r.p.open('w', r.now()); r.step(0.5);
    expect(r.fire([1])[0].why).toBe('early');
    r.step(LEAD_S); expect(r.fire([2])[0].ok).toBe(true);
  });
  it('a safety that came up and went before the node took it doesn\'t count as "valid a moment ago"', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(0.5);                      // up only 0.5 s (the node needs 1 s)
    r.p.close('w'); r.step(1);
    r.p.open('w', r.now()); r.step(0.3);
    expect(r.fire([1])[0].why).toBe('early');                                // (the full lead, not the short one)
  });
  it('a shot counts as fired only once a frame with it at 255 went out (handed), never on the asking', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.1);
    r.fire([4]);
    expect(r.p.log.filter((x) => x.ok)).toEqual([]);                         // (asked, not out yet)
    r.step(F); r.frames();
    expect(r.p.log.filter((x) => x.ok).map((x) => x.jack)).toEqual([4]);
  });
  it('a pulse that never reached the output (nothing handed) is skipped "late", not kept for later', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.1);
    r.fire([5]);
    r.step(0.3);                                                             // (frames worked out, none sent)
    expect(r.p.log.map((x) => `${x.jack}:${x.ok ? 'fired' : x.why}`)).toEqual(['5:late']);
    r.frames(); expect(r.frames()[FIRE_CH + 4]).toBe(0);
  });
  it('a shot asked for more than PYRO_LATE_S after its moment: "late", never sent', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.5);
    r.p.realNow = () => r.now();
    expect(r.fire([6], true, false, r.now() - PYRO_LATE_S - 0.02)[0].why).toBe('late');
    expect(r.fire([7], true, false, r.now() - PYRO_LATE_S + 0.04)[0].ok).toBe(true);    // (within a frame: fires)
    r.step(F); expect(r.frames()[FIRE_CH + 6]).toBe(FIRE_ON); expect(r.frames()[FIRE_CH + 5]).toBe(0);
  });
  it('a jack fires once per run: a second shot on it is skipped "again" until the run is forgotten', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.1);
    r.fire([1], true, false, r.now(), 'cue:L:c2'); r.step(F); r.frames(); r.step(0.5);
    expect(r.fire([1], true, false, r.now(), 'cue:L:c2')[0].why).toBe('again');
    expect(r.fire([1], true, false, r.now(), 'song:x')[0].why).toBe('again');       // (another run too: it's spent)
    r.p.forget('list:L');
    expect(r.fire([1], true, false, r.now(), 'cue:L:c2')[0].ok).toBe(true);
    // (a skipped shot doesn't spend its jack)
    const q = rig(); q.p.open('w', q.now()); q.step(0.2);
    expect(q.fire([2])[0].why).toBe('early'); q.step(LEAD_S); expect(q.fire([2])[0].ok).toBe(true);
  });
  it('a shot for later (a cue\'s delay): decided at its moment, the lead counted to then', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(F);
    expect(r.fire([8], true, false, r.now() + 2)[0].ok).toBe(true);                // (2 s after the GO: the lead's there by then)
    for (let i = 0; i < 70; i++) { r.step(F); expect(r.frames()[FIRE_CH + 7]).toBe(0); }
    let high = 0; for (let i = 0; i < 20; i++) { r.step(F); if (r.frames()[FIRE_CH + 7] === FIRE_ON) high++; }
    expect(high).toBeGreaterThan(3);
    expect(r.p.log.map((x) => `${x.jack}:${x.ok ? 'fired' : x.why}`)).toEqual(['8:fired']);
    // (its window shut before the moment: skipped "stopped", nothing goes)
    const q = rig(); q.p.open('list:L', q.now()); q.step(F);
    q.fire([9], true, false, q.now() + 2, 'cue:L:c3'); q.step(1); q.p.close('list:L'); q.step(1.5); q.frames();
    expect(q.p.log.map((x) => `${x.jack}:${x.ok ? 'fired' : x.why}`)).toEqual(['9:stopped']);
  });
  it('why a shot is skipped: another window sending, an old Link', () => {
    const r = rig(); r.p.open('w', r.now()); r.step(LEAD_S + 0.1);
    r.p.gate = { live: true, link: true, page: true, other: true }; expect(r.fire([1])[0].why).toBe('other');
    r.p.gate = { live: true, link: true, page: true, oldLink: true }; expect(r.fire([1])[0].why).toBe('oldlink');
    r.step(F); expect(r.p.safety).toBe(false);
  });
  it('a window opened for later (a song) brings the safety up only then', () => {
    const r = rig(); r.p.open('song', r.now() + 2); r.step(1.9);
    expect(r.p.safety).toBe(false); r.step(0.2); expect(r.p.safety).toBe(true);
  });
});

// the second review (PZ-2..PZ-4): every frame handed to the output, as a sender does
describe('the stream to the node, lateness, a jack across a hand-over (engine/pyro.ts, review 2)', () => {
  // (live: a frame worked out AND handed every frame, the stream as the node sees it)
  const sending = () => {
    const r = rig();
    const wire: { t: number; d: number[] }[] = [];
    const live = (s: number) => { const end = r.now() + s - 1e-9; while (r.now() < end) { r.step(F); wire.push({ t: r.now(), d: [...r.frames().slice(0, FOOTPRINT)] }); } };
    // (nothing at all for `s`: the page or the thread stalled, no frame worked out, none sent)
    const stall = (s: number) => r.set(r.now() + s);
    const said = () => r.p.log.map((x) => `${x.jack}:${x.ok ? 'fired' : x.why}`);
    return { ...r, wire, live, stall, said };
  };
  it('PZ-3: the margin is under the node\'s own reset (2 s, checked every ~20 ms)', () => {
    expect(STREAM_RESET_S).toBeLessThan(NO_FRAME_S - 0.1);
  });
  it('PZ-3: a gap up to STREAM_RESET_S: the node keeps its safety and edges, a shot right after fires', () => {
    const r = sending(); r.p.open('w', r.now()); r.live(LEAD_S + 0.2);
    r.stall(1.0); r.live(F);
    expect(r.fire([1])[0].ok).toBe(true);
    r.live(0.1);
    expect(r.said()).toEqual(['1:fired']);
  });
  it('PZ-3: a gap over STREAM_RESET_S: a frame at safety 0, then up again; the next shot only after the short lead, else "gap"', () => {
    const r = sending(); r.p.open('w', r.now()); r.live(LEAD_S + 0.2);
    const from = r.wire.length;
    r.stall(STREAM_RESET_S + 0.1);
    // (a GO arriving with the first frame after it: the engine still thinks the safety is up)
    expect(r.fire([1])[0].ok).toBe(true);
    r.live(F);
    expect(r.wire[from].d.slice(0, 2)).toEqual([SAFETY_OFF, KEY_OFF]);                       // (down, said to the node)
    expect(r.wire[from].d.slice(FIRE_CH).every((v) => v === 0)).toBe(true);
    r.live(SHORT_LEAD_S / 2);
    expect(r.fire([2])[0].why).toBe('gap');
    r.live(SHORT_LEAD_S);
    expect(r.fire([3])[0].ok).toBe(true);
    r.live(0.1);
    expect(r.said()).toEqual(['1:gap', '2:gap', '3:fired']);
    // every frame after the gap carries the fire channels at 0 until J3 (an edge, never a 255 straight away)
    const first = r.wire.findIndex((f, i) => i >= from && f.d[FIRE_CH + 2] === FIRE_ON);
    expect(first - from).toBeGreaterThanOrEqual(Math.round(SHORT_LEAD_S / F));
    expect(r.wire.slice(from, first).every((f) => f.d.slice(FIRE_CH).every((v) => v === 0))).toBe(true);
  });
  it('PZ-3: frames worked out but none handed for over 10 s (Link refusing): the full lead after, not the short one', () => {
    const r = sending(); r.p.open('w', r.now()); r.live(LEAD_S + 0.2);
    r.step(REVALID_GAP_S + 0.5);                                              // (worked out, never sent)
    r.live(0.5);
    expect(r.fire([1])[0].why).toBe('gap');
    r.live(LEAD_S); expect(r.fire([2])[0].ok).toBe(true);
  });
  it('PZ-4: a shot asked for 30-49 ms after its moment fires whatever the output frame\'s phase; 51 ms is late', () => {
    for (const late of [0.03, 0.04, 0.049]) for (const phase of [0.001, 0.012, 0.024]) {
      const r = sending(); r.p.open('w', r.now()); r.live(LEAD_S + 0.2);
      r.set(r.now() + phase);
      r.p.realNow = () => r.now();
      expect(r.fire([1], true, false, r.now() - late)[0].ok).toBe(true);
      r.set(r.now() + F - phase - 1e-6); r.wire.push({ t: r.now(), d: [] });
      r.p.frame(r.now(), true, false); r.frames();
      expect(r.said(), `late ${late} phase ${phase}`).toEqual(['1:fired']);
    }
    const r = sending(); r.p.open('w', r.now()); r.live(LEAD_S + 0.2);
    r.p.realNow = () => r.now();
    expect(r.fire([2], true, false, r.now() - PYRO_LATE_S - 0.001)[0].why).toBe('late');
  });
  it('PZ-4: decided in time but its output frame built more than PYRO_LATE_S + PYRO_FRAME_S after its moment: "late"', () => {
    const r = sending(); r.p.open('w', r.now()); r.live(LEAD_S + 0.2);
    r.p.realNow = () => r.now();
    r.fire([1], true, false, r.now() - 0.02);
    r.set(r.now() + PYRO_LATE_S + PYRO_FRAME_S - 0.02 + 0.005);               // (the output frame came too late)
    r.p.frame(r.now(), true, false); r.frames();
    expect(r.said()).toEqual(['1:late']);
  });
  it('PZ-2: a jack another engine fired (spend / spendAll) is "again" here, until the run is forgotten', () => {
    const r = sending(); r.p.open('list:L', r.now()); r.live(LEAD_S + 0.2);
    r.p.spend('N', 1, 'list:L');
    r.p.spendAll([['N:2', 'song'], [5 as never, 'x']]);
    expect(r.fire([1], true, false, r.now(), 'cue:L:c3')[0].why).toBe('again');
    expect(r.fire([2], true, false, r.now(), 'song:p')[0].why).toBe('again');
    expect(r.p.spentNow()).toEqual([['N:1', 'list:L'], ['N:2', 'song']]);
    r.p.forget('list:L');
    expect(r.fire([1], true, false, r.now(), 'cue:L:c3')[0].ok).toBe(true);
  });
});

describe('a jack on more than one cue or moment (it fires once a run)', () => {
  it('found across cue lists and the song, with where', () => {
    const show = { cueLists: [{ id: 'L', name: 'Show', cues: [{ id: 'a', name: 'Bang', pyro: [{ fixture: 'N', jack: 1 }] }, { id: 'b', pyro: [{ fixture: 'N', jack: 2 }] }] }],
      timeline: { items: [{ id: 'p', at: 62.5, do: { do: 'pyro', shots: [{ fixture: 'N', jack: 1 }] } }, { id: 'q', at: 3, do: { do: 'goto', shots: undefined } }] } };
    const u = jackUses(show);
    expect([...u.keys()]).toEqual(['N:1']);
    expect(u.get('N:1')!.where).toEqual(['Show, cue 1 Bang', 'the song at 1:02.5']);
  });
});

describe('the run records (model/pyroRuns.ts)', () => {
  const shots = [{ fixture: 'N', jack: 1, key: 'song:a', label: '0:10.0', at: 10 }, { fixture: 'N', jack: 2, key: 'song:b', label: '0:20.0', at: 20 }, { fixture: 'N', jack: 3, key: 'song:c', label: '0:30.0', at: 30 }];
  it('fired, skipped, jumped, still due at the end, and what the jacks said after', () => {
    const r = newRun('song', 's', 'Song', shots, ['Arm is off']);
    markSkipped(r, new Set(['song:a']), 'jumped');
    applyResult(r, { key: 'song:b', fixture: 'N', jack: 2, ok: true });
    finishRun(r, 'stopped');
    expect(r.shots.map((s) => [s.state, s.why])).toEqual([['skipped', 'jumped'], ['fired', undefined], ['skipped', 'stopped']]);
    checkRun(r, (_f, j) => (j === 2 ? 'ok' : undefined));                     // (still "match ok": it didn't go off)
    expect(r.shots[1].went).toBe('no');
    expect(notOff(r).length).toBe(3);
    checkRun(r, () => 'fired'); expect(r.shots[1].went).toBe('yes'); expect(notOff(r).length).toBe(2);
  });
  it('PF-1: a shot sent to a jack that said fired before the run: refused by the node, it didn\'t go off, and why (whatever the jack says after)', () => {
    const r = newRun('song', 's', 'Song', shots, []);
    r.shots[0].before = 'fired';
    applyResult(r, { key: 'song:a', fixture: 'N', jack: 1, ok: true });
    applyResult(r, { key: 'song:b', fixture: 'N', jack: 2, ok: true });
    finishRun(r, 'stopped');
    checkRun(r, () => 'fired');
    expect(r.shots.map((s) => s.went)).toEqual(['no', 'yes', undefined]);
    expect(notOff(r).map((s) => s.jack)).toEqual([1, 3]);
    expect(refusedFired(r).map((s) => s.jack)).toEqual([1]);
    expect(shotWhy(r.shots[0])).toMatch(/^sent, but its jack had already fired before the run: the node refuses a jack that has fired until it's unplugged and plugged in again, or the node restarts \(disarming doesn't reset it\)$/);
    // (kept in a file; anything else there left out)
    const back = cleanRuns([{ ...r, shots: [r.shots[0], { ...r.shots[1], before: 'ok' }] }])![0].shots;
    expect(back[0].before).toBe('fired'); expect(back[1].before).toBeUndefined();
  });
  it('at most 20 kept, the newest; a broken record left out of a file', () => {
    const many = Array.from({ length: 25 }, (_, i) => newRun('list', 'L', `run ${i}`, [], []));
    expect(keepRuns(many).length).toBe(RUNS_MAX); expect(keepRuns(many)[0].name).toBe('run 5');
    expect(cleanRuns([{ id: 'x' }, 5, { ...newRun('list', 'L', 'ok', shots, []), shots: [{ key: 'k', fixture: 'N', jack: 99, label: '', state: 'fired' }] }])?.[0].shots).toEqual([]);
  });
});

describe('the file (1.17.0)', () => {
  const show = () => ({
    format: 'luxdmx-show', formatVersion: '1.18.0', name: 'Pyro',
    fixtureTypes: [], fixtures: [{ id: 'N', name: 'Node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0, y: 0 }],
    cueLists: [{ id: 'L', name: 'Show', end: 'stop', cues: [
      { id: 'c1', name: 'Intro', values: {}, fade: 0, advance: { mode: 'manual' } },
      { id: 'c2', name: 'Bang', values: {}, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N', jack: 1 }, { fixture: 'N', jack: 1 }, { fixture: 'N', jack: 40 }] }] }],
    effects: [], groups: [],
    timeline: { duration: 60, items: [{ id: 'p1', at: 12, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: 4 }] } }, { id: 'p2', at: 13, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: 0 }] } }] },
    pyroRuns: [newRun('list', 'L', 'Show', [{ fixture: 'N', jack: 1, key: 'cue:L:c2', label: 'Show, cue 2 Bang' }], [])],
  });
  it('mends a cue\'s and a moment\'s shots, keeps the runs, writes the current version', () => {
    const notes: string[] = [];
    const s = parseShow(JSON.stringify(show()), notes);
    expect(s.cueLists[0].cues[1].pyro).toEqual([{ fixture: 'N', jack: 1 }]);
    expect(s.timeline!.items.map((i) => i.id)).toEqual(['p1']);               // (a moment with no real jack goes)
    expect(s.pyroRuns?.length).toBe(1);
    expect(notes.some((n) => /pyro jack/.test(n))).toBe(true);
    expect(FORMAT_VERSION).toBe('1.22.0');
    const out = JSON.parse(serializeShow(s));
    expect(out.formatVersion).toBe('1.22.0'); expect(out.cueLists[0].cues[1].pyro).toEqual([{ fixture: 'N', jack: 1 }]);
  });
  it('passes the schema; a pyro cue action and an unknown protocol are left out', () => {
    const s = parseShow(JSON.stringify(show()));
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8')));
    const ok = validate(JSON.parse(serializeShow(s)));
    expect(validate.errors ?? []).toEqual([]); expect(ok).toBe(true);
    const bad = show() as any;
    bad.cueLists[0].cues[0].actions = [{ do: 'pyro', shots: [{ fixture: 'N', jack: 1 }] }];
    bad.fixtureTypes = [{ id: 'x', manufacturer: 'X', model: 'Y', source: 'user', modes: [{ name: 'm', channels: [{ name: 'a', attr: 'raw' }], pyro: 'other' }] }];
    const m = parseShow(JSON.stringify(bad));
    expect(m.cueLists[0].cues[0].actions ?? []).toEqual([]);
    expect((m.fixtureTypes[0].modes[0] as any).pyro).toBeUndefined();
  });
});

describe('one writer: nothing else puts a value on a node\'s channels', () => {
  // (the code, not its comments)
  const read = (f: string) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|<!--)/.test(l)).join('\n');
  const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : /\.(ts|svelte)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [`${d}/${e.name}`] : []));
  it('writeNode is called by engine/pyro.ts (the frame), and only ever down (safety off) by output/safe.ts and the zeros before a pyro universe is let go (output/thread.ts, output/link.ts)', () => {
    const callers = files('src').filter((f) => /\bwriteNode\(/.test(read(f)) && !f.endsWith('model/pyro.ts'));
    expect(callers.sort()).toEqual(['src/engine/pyro.ts', 'src/output/link.ts', 'src/output/safe.ts', 'src/output/thread.ts']);
    expect(read('src/output/safe.ts')).toMatch(/writeNode\(d, f\.address - 1, false, new Set\(\)\)/);
    for (const f of ['src/output/thread.ts', 'src/output/link.ts']) {
      const calls = read(f).match(/writeNode\([^)]*\)/g) ?? [];
      expect(calls).toEqual(['writeNode(b, at - 1, false, new Set()']);
    }
  });
  it('FIRE_ON and SAFETY_ON are used only by the writer', () => {
    for (const k of ['FIRE_ON', 'SAFETY_ON', 'KEY_ON']) expect(files('src').filter((f) => new RegExp(`\\b${k}\\b`).test(read(f)))).toEqual(['src/model/pyro.ts']);
  });
  it('a shot gets in only through PyroRun.fire, called from engine.ts firePyro alone', () => {
    const callers = files('src').filter((f) => /\.pyro\.fire\(/.test(read(f)));
    expect(callers).toEqual(['src/engine/engine.ts']);
    expect(read('src/engine/engine.ts').match(/\.pyro\.fire\(/g)?.length).toBe(1);
  });
});
