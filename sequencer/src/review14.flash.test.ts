// Review 14: the strobe limit (and the living room cap) hold back effects that flash the level too.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine/engine';
import { emptyShow } from './model/format';
import type { Show } from './model/types';

function rig(strobeMax?: number) {
  const show: Show = { ...emptyShow(), fixtures: [{ id: 'p', name: 'p', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0, y: 0 }],
    effects: [{ id: 'st', name: 'Strobe', kind: 'strobe', fixtures: ['p'], params: { speed: 0.125, tempo: true, level: 1, high: 1, low: 0, width: 0.2 } }],
    cueLists: [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: {}, effects: ['st'], fade: 0, advance: { mode: 'manual' } }] }] };
  show.settings.bpm = 120;
  if (strobeMax !== undefined) show.settings.strobeMax = strobeMax;
  let t = 0;
  const e = new Engine(() => show, () => t);
  e.go('L');
  // flashes (dark to lit) in two seconds, sampled every 5 ms
  const flashes = () => { let n = 0, was = 0; for (let k = 0; k < 400; k++) { t = 1 + k * 0.005; const v = e.tick().frames.get(0)![0]; if (v > 40 && was <= 40) n++; was = v; } return n; };
  return { e, flashes };
}

describe('R14 strobe limit on flashing effects', () => {
  it('without a limit the Strobe effect flashes fast (control)', () => {
    expect(rig(1).flashes()).toBeGreaterThan(10);
  });
  it('a show that says no limit gets 3 a second, the default (R45-2)', () => {
    expect(rig().flashes()).toBeLessThanOrEqual(7);
    expect(rig().flashes()).toBeGreaterThan(0);
  });
  it('with the limit at 0 it doesn\'t flash at all', () => {
    expect(rig(0).flashes()).toBe(0);
  });
  it('with the limit at 10 % it flashes at most 2 times a second', () => {
    expect(rig(0.1).flashes()).toBeLessThanOrEqual(5);
  });
  it('in Living room mode it flashes at most 5 times a second', () => {
    const r = rig(); r.e.gentle = 0.5;
    expect(r.flashes()).toBeLessThanOrEqual(11);
  });
});
