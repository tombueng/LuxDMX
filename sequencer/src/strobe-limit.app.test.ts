// @vitest-environment happy-dom
// The strobe limit as a promise on the wire (R41-2): no light starts a flash sooner than 1 / limit
// after its last one, whatever made it, after an hour of running and with the tempo moving.
import { describe, expect, it } from 'vitest';
import { Engine, OUT_FPS } from './engine/engine';
import { FlashGate, blinkFloor, limitHz, strobeChannelShare, SAFE_HZ, strobeMaxOf } from './engine/flashLimit';
import { emptyShow } from './model/format';
import type { Show } from './model/types';
import { DJ_STROBE_MAX } from './ui/myRigStart';
import { QUIET_STROBE_MAX } from './content/quiet';

function rig(max: number | undefined, effects: Show['effects'], n = 1, values: Record<string, { intensity: number }> = {}) {
  const show: Show = { ...emptyShow(),
    fixtures: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `p${i}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: i + 1, x: i / 4, y: 0 })) as Show['fixtures'],
    effects,
    cueLists: [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values, effects: effects.map((e) => e.id), fade: 0, advance: { mode: 'manual' } }] }] as Show['cueLists'] };
  show.settings.bpm = 120;
  if (max !== undefined) show.settings.strobeMax = max;
  let t = 0;
  const e = new Engine(() => show, () => t);
  e.bpm = 120; e.go('L');
  return { e, show, at: (s: number) => { t = s; return [...e.tick().frames.get(0)!.slice(0, n)]; } };
}
const strobe = (speed: number): Show['effects'][number] => ({ id: 'st', name: 'Strobe', kind: 'strobe', fixtures: ['p0'], params: { speed, tempo: true, size: 1, spread: 0, level: 1 } } as Show['effects'][number]);
// flash onsets (a rise over half) of channel `ch`, sampled at 40 fps from `from` for `secs`
function onsets(r: ReturnType<typeof rig>, from: number, secs: number, ch = 0, during?: (k: number) => void) {
  const out: number[] = []; let on = false;
  for (let k = 0; k < secs * OUT_FPS; k++) {
    during?.(k);
    const t = from + k / OUT_FPS, v = r.at(t)[ch];
    if (v > 127 && !on) out.push(t);
    on = v > 127;
  }
  return out;
}
const minGap = (o: number[]) => Math.min(...o.slice(1).map((t, i) => t - o[i]));

describe('R41-2 strobe limit: a hard gap between flashes', () => {
  // the review's cases: an hour in, then the tempo moves the ways it does live
  const scenarios: [string, (r: ReturnType<typeof rig>, k: number) => void][] = [
    ['steady', () => {}],
    ['follower ramp 120 to 126 in 0.1 steps', (r, k) => { r.e.bpm = Math.round((120 + Math.min(6, k * 0.025 * 0.2)) * 10) / 10; }],
    ['smooth DJ ramp', (r, k) => { r.e.bpm = 120 + Math.min(6, k * 0.025 * 0.2); }],
    ['tempo wobbling by hundredths', (r, k) => { r.e.bpm = 120 + Math.sin(k * 1.7) * 0.02; }],
    ['FX speed moved', (r, k) => { r.e.fxSpeed = k % 200 < 100 ? 1 : 1.37; }],
  ];
  for (const [max, speed] of [[0.2, 0.25], [0.5, 0.125], [0.15, 0.125]] as const) for (const [name, move] of scenarios) {
    it(`limit ${max * 20}/s, strobe 1/${1 / speed} beat, ${name}: no gap under 1 / limit`, () => {
      const r = rig(max, [strobe(speed)], 1, { p0: { intensity: 1 } });
      for (let s = 0; s < 3600; s += 1) r.at(s);           // an hour, quickly
      const o = onsets(r, 3600, 60, 0, (k) => move(r, k));
      expect(o.length).toBeGreaterThan(60);                // it does flash
      expect(minGap(o)).toBeGreaterThanOrEqual(1 / (max * 20) - 1e-6);
      expect(o.length / 60).toBeLessThanOrEqual(max * 20);
    });
  }
  it('a strobe faster than the limit flashes evenly at it, on a grid of time (stateless)', () => {
    const a = rig(0.15, [strobe(0.125)], 1, { p0: { intensity: 1 } }), b = rig(0.15, [strobe(0.125)], 1, { p0: { intensity: 1 } });
    for (let s = 0; s < 600; s += 1) a.at(s);
    b.e.bpm = 140; for (let s = 0; s < 600; s += 7) b.at(s); b.e.bpm = 120;   // other frames, another tempo before
    const oa = onsets(a, 600, 10), ob = onsets(b, 600, 10);
    expect(oa).toEqual(ob);
    expect(minGap(oa)).toBeGreaterThanOrEqual(1 / 3);
  });
  it('a fast chase on two lights is held to the limit per light', () => {
    const chase = { id: 'ch', name: 'Chase', kind: 'chase', fixtures: ['p0', 'p1'], params: { speed: 0.25, tempo: true, size: 1, spread: 1, level: 1 } } as Show['effects'][number];
    const free = rig(1, [chase], 2), held = rig(0.15, [chase], 2), dflt = rig(undefined, [chase], 2);
    const fo = onsets(free, 10, 20), ho = onsets(held, 10, 20);
    expect(minGap(fo)).toBeLessThan(1 / 3);              // control: 4 a second each
    expect(minGap(ho)).toBeGreaterThanOrEqual(1 / 3 - 1e-6);
    expect(minGap(onsets(held, 30, 20, 1))).toBeGreaterThanOrEqual(1 / 3 - 1e-6);
    // (a show that says nothing: the same 3 a second, the default for every show, R45-2)
    expect(minGap(onsets(dflt, 10, 20))).toBeGreaterThanOrEqual(1 / 3 - 1e-6);
  });
  it('Blackout tapped on and off fast: the lights come back no sooner than the limit allows', () => {
    const r = rig(0.15, [], 1, { p0: { intensity: 1 } });
    for (let k = 0; k < 40; k++) r.at(1 + k / OUT_FPS);
    const o = onsets(r, 2, 10, 0, (k) => { r.e.blackout = k % 6 < 3; });     // 6.7 taps a second
    expect(minGap(o)).toBeGreaterThanOrEqual(1 / 3 - 1e-6);
  });
  it('a flash held back comes on once the gap is over (nothing is lost for good)', () => {
    const r = rig(0.15, [], 1, { p0: { intensity: 1 } });
    for (let k = 0; k < 40; k++) r.at(1 + k / OUT_FPS);
    r.e.blackout = true; r.at(2); r.e.blackout = false;
    // it came on at 1.0 (its first flash), went dark at 2.0, back on at once (1 s later: allowed)
    expect(r.at(2.025)[0]).toBe(255);
    r.e.blackout = true; r.at(2.05); r.e.blackout = false;
    expect(r.at(2.075)[0]).toBe(0);                     // 50 ms after: too soon
    expect(r.at(2.025 + 1 / 3 + 0.01)[0]).toBe(255);    // then on
  });
  it('without a limit (1, set on purpose) nothing is held (control)', () => {
    const r = rig(1, [], 1, { p0: { intensity: 1 } });
    for (let k = 0; k < 40; k++) r.at(1 + k / OUT_FPS);
    r.e.blackout = true; r.at(2); r.e.blackout = false;
    expect(r.at(2.025)[0]).toBe(255);
    r.e.blackout = true; r.at(2.05); r.e.blackout = false;
    expect(r.at(2.075)[0]).toBe(255);
  });
  it('the limit in flashes a second, the strobe channel share, the blink floor', () => {
    expect(limitHz(undefined)).toBe(Infinity);
    expect(limitHz(0.15)).toBeCloseTo(3);
    expect(limitHz(1)).toBe(Infinity);
    expect(limitHz(undefined, 0.25)).toBeCloseTo(5);
    expect(limitHz(strobeMaxOf(undefined))).toBeCloseTo(3);   // (a show's own: not set is 3 a second, R45-2)
    expect(limitHz(strobeMaxOf(1))).toBe(Infinity);
    expect(strobeChannelShare(3)).toBeCloseTo(2 / 24);
    expect(strobeChannelShare(Infinity)).toBe(1);
    expect(strobeChannelShare(0)).toBe(0);
    expect(blinkFloor(3, 40)).toBe(7);                  // 7 on, 7 off: 2.86 a second
    expect(40 / (2 * blinkFloor(3, 40))).toBeLessThanOrEqual(3);
  });
  it('a light with a strobe channel: the rate at most the part that flashes 3 a second', () => {
    const show: Show = { ...emptyShow(), fixtures: [{ id: 's', name: 's', typeId: 'gen-strobe', mode: '', universe: 0, address: 1, x: 0, y: 0 }] as Show['fixtures'],
      cueLists: [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: { s: { intensity: 1, strobe: 1 } }, fade: 0, advance: { mode: 'manual' } }] }] as Show['cueLists'] };
    show.settings.strobeMax = 0.15;
    const e = new Engine(() => show, () => 1); e.go('L');
    const [, rate] = e.tick().frames.get(0)!;
    expect(rate).toBeLessThanOrEqual(Math.round(255 * strobeChannelShare(3)) + 1);
    expect(rate).toBeGreaterThan(0);
  });
  it('defaults: a DJ show 3 a second (photosensitivity guidance), a quiet room 2', () => {
    expect(DJ_STROBE_MAX * 20).toBeCloseTo(SAFE_HZ);
    expect(QUIET_STROBE_MAX * 20).toBeCloseTo(2);
  });
  it('the gate starts afresh when the clock goes back or jumps far on', () => {
    const g = new FlashGate(), s = { p: { intensity: 0 } } as Record<string, { intensity: number }>;
    g.apply(s, 3, 0); s.p.intensity = 1; g.apply(s, 3, 0.1); expect(s.p.intensity).toBe(1);
    s.p.intensity = 0; g.apply(s, 3, 0.15); s.p.intensity = 1; g.apply(s, 3, 0.2); expect(s.p.intensity).toBe(0);
    s.p.intensity = 1; g.apply(s, 3, 0.05); expect(s.p.intensity).toBe(1);     // back in time: fresh
  });
});
