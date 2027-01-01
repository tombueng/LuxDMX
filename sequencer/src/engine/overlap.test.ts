// Two lights on one channel (R63-1, engine/overlap.ts): every per-light safety limit holds for what
// goes out on the channel, whichever light's data lands there. The review's case first (PAR 2 at 5
// over PAR 1's strobe and mode channel), then each limit in turn: the strobe limit on a strobe
// channel, a shutter and a dimmer's own strobe range, a mode channel, a light's own programs, the
// fog limit, the hazer, a machine's fire while armed, a laser's gate, a winch's height, pyro last.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { emptyShow } from '../model/format';
import { overlapPlan, safetyClasses } from './overlap';
import { DEFAULT_STROBE_MAX, strobeChannelShare, limitHz } from './flashLimit';
import { GENERIC } from '../model/library';
import type { Fixture, FixtureType, Show } from '../model/types';

const fx = (id: string, typeId: string, address: number, universe = 0): Fixture => ({ id, name: id, typeId, mode: '', universe, address, x: 0, y: 0 });

function rig(fixtures: Fixture[], types: FixtureType[] = [], settings: Partial<Show['settings']> = {}) {
  const show: Show = { ...emptyShow(), fixtures, fixtureTypes: types };
  show.settings = { ...show.settings, ...settings };
  let t = 0;
  const e = new Engine(() => show, () => t);
  const at = (s: number, uni = 0) => { t = s; return [...e.tick().frames.get(uni)!.slice(0, 32)]; };
  // every frame for `secs` seconds at 40 a second from `from`
  const run = (from: number, secs: number, uni = 0) => { const out: number[][] = []; for (let k = 0; k < secs * 40; k++) out.push(at(from + k / 40, uni)); return out; };
  return { show, e, at, run };
}
// the byte the default strobe limit lets a plain 0..255 strobe channel reach
const LIMIT_BYTE = Math.round(strobeChannelShare(limitHz(DEFAULT_STROBE_MAX)) * 255);

describe('the review\'s case: PAR 2 patched at 5 over PAR 1 (7 ch, strobe at 5, mode at 6)', () => {
  it('PAR 2 at full: channel 5 never strobes and channel 6 stays at 0 (DMX control), every frame', () => {
    const r = rig([fx('p1', 'gen-drgbsms', 1), fx('p2', 'gen-drgbsms', 5)]);
    r.e.programmer = { p2: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    for (const f of r.run(0, 3)) { expect(f[4]).toBe(0); expect(f[5]).toBe(0); }
  });
  it('PAR 2 strobing at full while PAR 1 is lit: still nothing on 5 and 6', () => {
    const r = rig([fx('p1', 'gen-drgbsms', 1), fx('p2', 'gen-drgbsms', 5)]);
    r.e.programmer = { p1: { intensity: 1, color: { r: 1, g: 0, b: 0 } }, p2: { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 1 } };
    for (const f of r.run(0, 3)) { expect(f[4]).toBe(0); expect(f[5]).toBe(0); expect(f[0]).toBe(255); }
  });
  it('PAR 1 strobing itself: channel 5 is PAR 1\'s strobe, within the limit, not PAR 2\'s dimmer', () => {
    const r = rig([fx('p1', 'gen-drgbsms', 1), fx('p2', 'gen-drgbsms', 5)]);
    r.e.programmer = { p1: { intensity: 1, strobe: 1 }, p2: { intensity: 1 } };
    for (const f of r.run(0, 2)) { expect(f[4]).toBeGreaterThan(0); expect(f[4]).toBeLessThanOrEqual(LIMIT_BYTE); }
  });
  it('the other order (PAR 2 earlier in the list): the same on the wire', () => {
    const r = rig([fx('p2', 'gen-drgbsms', 5), fx('p1', 'gen-drgbsms', 1)]);
    r.e.programmer = { p2: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    for (const f of r.run(0, 1)) { expect(f[4]).toBe(0); expect(f[5]).toBe(0); }
  });
  it('with the limit taken away on purpose, a strobe channel still carries its own light\'s strobe only', () => {
    const r = rig([fx('p1', 'gen-drgbsms', 1), fx('p2', 'gen-drgbsms', 5)], [], { strobeMax: 1 });
    r.e.programmer = { p2: { intensity: 1 } };
    expect(r.at(0.1)[4]).toBe(0);
  });
  it('where nothing of safety is shared (colour on colour, program speed) the light patched last goes out, as before', () => {
    const r = rig([fx('p1', 'gen-drgbsms', 1), fx('p2', 'gen-drgbsms', 5)]);
    r.e.programmer = { p2: { intensity: 1, color: { r: 0, g: 1, b: 0 } } };
    // ch 7 is PAR 1's program speed (class 0) under PAR 2's green: PAR 2's
    expect(r.at(0.1)[6]).toBe(255);
    // a light without a dimmer: its colours are its level (class 1). b's dimmer on a's green: both
    // levels, the last patched (b); b's red on a's blue: a's level wins, a is dark there
    const s2 = rig([fx('a', 'gen-rgb', 1), fx('b', 'gen-drgb', 2)]);
    s2.e.programmer = { b: { intensity: 1, color: { r: 1, g: 0, b: 0 } } };
    expect(s2.at(0.1).slice(0, 3)).toEqual([0, 255, 0]);
  });
  it('two identical lights at one address (on purpose) send what the one patched last sends, as before', () => {
    const r = rig([fx('a', 'gen-drgbsms', 1), fx('b', 'gen-drgbsms', 1)]);
    r.e.programmer = { a: { intensity: 0.2 }, b: { intensity: 1, color: { r: 0, g: 0, b: 1 } } };
    expect(r.at(0.1).slice(0, 7)).toEqual([255, 0, 0, 255, 0, 0, 0]);
  });
  it('a plain dimmer on PAR 1\'s red (nothing of safety there for PAR 1): the dimmer\'s level, as before', () => {
    const r = rig([fx('p1', 'gen-drgb', 1), fx('d', 'gen-dimmer', 2)]);
    r.e.programmer = { p1: { intensity: 1, color: { r: 0, g: 0, b: 1 } }, d: { intensity: 0.5 } };
    expect(r.at(0.1)[1]).toBe(128);
  });
  it('a dimmer under another light\'s colour: the dimmer\'s light wins, whichever is patched last', () => {
    // p2 at 2: its dimmer (class 1) sits on p1's red (class 0); p1 patched last would have put its red there
    const r = rig([fx('p2', 'gen-drgb', 2), fx('p1', 'gen-drgb', 1)]);
    r.e.programmer = { p1: { intensity: 0.2, color: { r: 1, g: 0, b: 0 } }, p2: { intensity: 0.4, color: { r: 1, g: 1, b: 1 } } };
    expect(r.at(0.1).slice(0, 2)).toEqual([51, 102]);
  });
});

describe('each limit on a shared channel', () => {
  const shutterPar: FixtureType = { id: 'shp', manufacturer: 'T', model: 'Shutter PAR', source: 'user', modes: [{ name: '5 ch', channels: [
    { name: 'Dimmer', attr: 'intensity' }, { name: 'Red', attr: 'red' }, { name: 'Green', attr: 'green' }, { name: 'Blue', attr: 'blue' },
    { name: 'Shutter', attr: 'shutter', ranges: [{ from: 0, to: 9, label: 'Closed', kind: 'closed' }, { from: 10, to: 19, label: 'Open', kind: 'open' }, { from: 20, to: 255, label: 'Strobe slow..fast', kind: 'strobe' }] }] }] };
  const dimStrobe: FixtureType = { id: 'dst', manufacturer: 'T', model: 'Dimmer with strobe', source: 'user', modes: [{ name: '4 ch', channels: [
    { name: 'Dimmer / strobe', attr: 'intensity', ranges: [{ from: 0, to: 7, label: 'Closed', kind: 'closed' }, { from: 8, to: 134, label: 'Dimmer' }, { from: 135, to: 255, label: 'Strobe', kind: 'strobe' }] },
    { name: 'Red', attr: 'red' }, { name: 'Green', attr: 'green' }, { name: 'Blue', attr: 'blue' }] }] };
  const autoPar: FixtureType = { id: 'apar', manufacturer: 'T', model: 'Auto PAR', source: 'user', modes: [{ name: '4 ch', channels: [
    { name: 'Red', attr: 'red' }, { name: 'Green', attr: 'green' }, { name: 'Blue', attr: 'blue' },
    { name: 'Program', attr: 'raw', ranges: [{ from: 0, to: 9, label: 'No function' }, { from: 10, to: 127, label: 'Auto programs' }, { from: 128, to: 255, label: 'Sound active' }] }] }] };

  it('a shutter: PAR 2\'s dimmer on it never opens the strobe range', () => {
    const r = rig([fx('s', 'shp', 1), fx('p', 'gen-drgb', 5)], [shutterPar]);
    r.e.programmer = { s: { intensity: 1 }, p: { intensity: 1 } };
    for (const f of r.run(0, 1)) expect(f[4]).toBeLessThan(20);
  });
  it('a dimmer with a strobe range of its own: a colour landing on it never reaches the strobe range', () => {
    const r = rig([fx('d', 'dst', 4), fx('p', 'gen-drgb', 1)], [dimStrobe]);
    r.e.programmer = { p: { intensity: 1, color: { r: 0, g: 0, b: 1 } } };
    for (const f of r.run(0, 1)) expect(f[3]).toBeLessThan(135);
  });
  it('a light\'s own programs (auto, sound active) stay at their off under another light\'s data', () => {
    const r = rig([fx('a', 'apar', 1), fx('p', 'gen-drgb', 4)], [autoPar]);
    r.e.programmer = { p: { intensity: 1 } };
    expect(r.at(0.1)[3]).toBe(0);
  });
  it('the fog limit: a fog machine under a PAR never fogs from the PAR, and its own fog stops when its share is used up', () => {
    const r = rig([fx('fog', 'gen-fog', 2), fx('p', 'gen-drgb', 1)], [], { fogDuty: { on: 10, per: 300 } });
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    for (const f of r.run(0, 1)) expect(f[1]).toBe(0);
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } }, fog: { fog: 1 } };
    expect(r.at(2)[1]).toBe(255);
    const late = r.run(2, 14);
    expect(late.slice(-40).every((f) => f[1] === 0)).toBe(true);     // (10 s used up: held at 0)
  });
  it('a hazer under a PAR: no haze from the PAR', () => {
    const r = rig([fx('hz', 'gen-haze1', 3), fx('p', 'gen-drgb', 1)]);
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    expect(r.at(0.1)[2]).toBe(0);
  });
  it('a flame projector under a PAR, armed: the PAR lighting up never fires it', () => {
    const r = rig([fx('fl', 'gen-flame', 2), fx('p', 'gen-drgb', 1)]);
    r.e.armed = true; r.at(0);
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    for (const f of r.run(0.1, 1)) expect(f[1]).toBe(0);
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } }, fl: { flame: 1 } };
    expect(r.at(2)[1]).toBe(255);                  // (its own shot still fires, armed)
  });
  it('a laser under a PAR: its mode stays at Laser off, armed or not, unless its own look runs it armed', () => {
    const r = rig([fx('lz', 'gen-laser', 1), fx('p', 'gen-drgb', 1)]);
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    expect(r.at(0.1)[0]).toBe(0);
    r.e.armed = true;
    for (const f of r.run(0.2, 1)) expect(f[0]).toBe(0);
  });
  it('a winch under a PAR: its height is held where it was, its enable shut while safe', () => {
    const r = rig([fx('w', 'gen-winch', 1), fx('p', 'gen-drgb', 1)]);
    r.e.heldSeed = { 'w:hoist': 100, 'w:hoist:fine': 0 };
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    const f = r.at(0.1);
    expect(f[0]).toBe(100); expect(f[1]).toBe(0); expect(f[3]).toBe(0);
  });
  it('pyro: a PAR patched over a node never gets past writeNode (all 0 while the safety is off)', () => {
    const r = rig([fx('n', 'ofw-node24', 1, 100), fx('p', 'gen-drgb', 1, 100)]);
    r.e.pyro.enabled = true;
    r.e.programmer = { p: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    expect(r.at(0.1, 100).slice(0, 26).every((v) => v === 0)).toBe(true);
  });
});

describe('the plan', () => {
  const mode = (id: string) => GENERIC.find((t) => t.id === id)!.modes[0];
  it('classes: strobe 2, mode 3, dimmer 1, colours under a dimmer 0, colours without one 1', () => {
    expect([...safetyClasses(mode('gen-drgbsms'))]).toEqual([1, 0, 0, 0, 2, 3, 0]);
    expect([...safetyClasses(mode('gen-rgb'))]).toEqual([1, 1, 1]);
    expect([...safetyClasses(mode('gen-fog'))]).toEqual([3]);
  });
  it('lists only the channels whose value isn\'t the last patched light\'s', () => {
    const ls = [{ id: 'a', universe: 0, address: 1 }, { id: 'b', universe: 0, address: 5 }];
    const p = overlapPlan(ls, () => mode('gen-drgbsms'));
    expect(p.wins).toEqual([{ uni: 0, at: 4, fi: 0, ch: 4 }, { uni: 0, at: 5, fi: 0, ch: 5 }]);
    expect(p.lights).toEqual([0]);
    expect(overlapPlan([ls[0], { id: 'c', universe: 0, address: 8 }], () => mode('gen-drgbsms')).wins).toEqual([]);
  });
});
