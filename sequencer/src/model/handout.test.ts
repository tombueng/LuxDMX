// A class handout (R63-3, model/handout.ts): the file leaves the boxes out and locks the limits;
// the limits that hold are never looser than the lock, whatever the show's own settings say.
import { describe, expect, it } from 'vitest';
import { emptyShow, serializeShow } from './format';
import { fogDutyIn, handoutFile, handoutOf, lockFrom, looserFog, looserStrobe, mendHandout, strobeMaxIn } from './handout';
import { DEFAULT_STROBE_MAX } from '../engine/flashLimit';
import { pinMatches } from './pin';
import { Engine } from '../engine/engine';
import type { Show } from './types';

describe('the lock', () => {
  it('takes the show\'s limits, never looser than the defaults, and the PIN as a hash', () => {
    const s = emptyShow().settings;
    const h = lockFrom({ ...s, strobeMax: 1, fogDuty: { on: 0, per: 300 } }, '4711');
    expect(h.strobeMax).toBe(DEFAULT_STROBE_MAX);
    expect(h.fogDuty).toEqual({ on: 30, per: 300 });
    expect(h.pin).not.toContain('4711');
    expect(pinMatches(h.pin, '4711')).toBe(true);
    // a stricter show keeps its own
    expect(lockFrom({ ...s, strobeMax: 0.05, fogDuty: { on: 10, per: 600 } }, '123')).toMatchObject({ strobeMax: 0.05, fogDuty: { on: 10, per: 600 } });
  });
  it('the limits that hold: the stricter of the show\'s and the lock; no lock, the show\'s own', () => {
    const handout = lockFrom(emptyShow().settings, '123');
    expect(strobeMaxIn({ strobeMax: 1, handout })).toBe(DEFAULT_STROBE_MAX);
    expect(strobeMaxIn({ strobeMax: 0.05, handout })).toBe(0.05);
    expect(strobeMaxIn({ strobeMax: 1 })).toBe(1);
    expect(fogDutyIn({ fogDuty: { on: 0, per: 300 }, handout })).toEqual({ on: 30, per: 300 });
    expect(fogDutyIn({ fogDuty: { on: 0, per: 300 } })).toBeNull();
    expect(looserStrobe({ handout }, 0.5)).toBe(true);
    expect(looserStrobe({ handout }, 0.1)).toBe(false);
    expect(looserFog({ handout }, null)).toBe(true);
    expect(looserFog({ handout }, { on: 20, per: 300 })).toBe(false);
    expect(looserStrobe({}, 1)).toBe(false);
  });
  it('a broken lock is no lock (mend drops it); a good one holds the show\'s own limits to it', () => {
    const s = { ...emptyShow().settings, strobeMax: 1, fogDuty: { on: 0, per: 300 }, handout: lockFrom(emptyShow().settings, '123') };
    mendHandout(s);
    expect(s.strobeMax).toBe(DEFAULT_STROBE_MAX);
    expect(s.fogDuty).toEqual({ on: 30, per: 300 });
    const bad = { ...emptyShow().settings, handout: { pin: '123', strobeMax: 0.15, fogDuty: { on: 30, per: 300 } } };
    expect(handoutOf(bad)).toBeUndefined();
    mendHandout(bad);
    expect(bad.handout).toBeUndefined();
  });
});

describe('the file', () => {
  it('leaves the boxes out, carries the lock and the locked limits themselves; the show here unchanged', () => {
    const show: Show = { ...emptyShow(), outputs: { devices: [{ host: 'localhost:8404' }] } };
    show.settings.strobeMax = 1;
    const json = serializeShow(show);
    const out = JSON.parse(handoutFile(json, '2468'));
    expect(out.outputs.devices).toEqual([]);
    expect(out.settings.strobeMax).toBe(DEFAULT_STROBE_MAX);
    expect(handoutOf(out.settings)).toBeTruthy();
    expect(show.outputs.devices).toHaveLength(1);
    expect(show.settings.handout).toBeUndefined();
  });
  it('the engine holds the lock on the wire even with the show\'s own limit taken away', () => {
    const show: Show = { ...emptyShow(), fixtures: [{ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0, y: 0 }] };
    show.settings.strobeMax = 1;
    show.settings.handout = lockFrom(emptyShow().settings, '123');
    let t = 0;
    const e = new Engine(() => show, () => t);
    e.live = { d: { intensity: 1, strobe: 1 } };
    // a flash on a light without a strobe channel: on/off in whole frames, under the lock at most 3 a second
    const on: number[] = [];
    let was = 0;
    for (let k = 0; k < 200; k++) { t = k / 40; const v = e.tick().frames.get(0)![0]; if (v > 127 && was <= 127) on.push(t); was = v; }
    expect(on.length).toBeGreaterThan(3);
    for (let i = 1; i < on.length; i++) expect(on[i] - on[i - 1]).toBeGreaterThanOrEqual(1 / 3 - 1e-6);
  });
});
