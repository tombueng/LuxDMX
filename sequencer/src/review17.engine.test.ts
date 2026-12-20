// Review 17 (engine level): busking a show live, effects changed while they run.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine/engine';
import { emptyShow } from './model/format';
import type { Show } from './model/types';

// one 8-ch mover (pan at ch 1), a circle effect running in a cue
function rig(tempo: boolean) {
  const show: Show = {
    ...emptyShow(),
    fixtures: [{ id: 'h', name: 'h', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0, y: 0 }],
    effects: [{ id: 'ci', name: 'Circle', kind: 'circle', fixtures: ['h'], params: { speed: 4, tempo, size: 0.5, spread: 0, level: 1 } }],
    cueLists: [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: { h: { intensity: 1, pan: 0.5, tilt: 0.5 } }, effects: ['ci'], fade: 0, advance: { mode: 'manual' } }] }],
  };
  show.settings.bpm = 120;
  let t = 0;
  const e = new Engine(() => show, () => t);
  e.bpm = 120;
  e.go('L');
  const pan = (s: number) => { t = s; return e.tick().frames.get(0)![0]; };
  return { show, e, pan, setT: (s: number) => { t = s; } };
}

describe('R17 effect speed changed while it runs', () => {
  for (const tempo of [true, false]) {
    it(`a speed change goes on from where the heads are (tempo ${tempo})`, () => {
      const r = rig(tempo);
      // run 5.1 s at 40 Hz, note the biggest frame-to-frame step of pan
      let was = r.pan(0), maxStep = 0;
      for (let k = 1; k <= 204; k++) { const v = r.pan(k * 0.025); maxStep = Math.max(maxStep, Math.abs(v - was)); was = v; }
      // speed 4 -> 2 (a click in the editor's "beats per cycle" select), next frame
      r.show.effects[0].params = { ...r.show.effects[0].params, speed: 2 };
      const after = r.pan(205 * 0.025);
      const jump = Math.abs(after - was);
      console.log(`tempo=${tempo}: biggest normal step ${maxStep} DMX, step on the speed change ${jump} DMX`);
      expect(jump).toBeLessThanOrEqual(maxStep * 2.5);      // twice as fast, from where it was
    });
  }
});

describe('R17 tap tempo re-phases the running effects', () => {
  it('a tap off the grid glides the circle onto the beat, no jump', () => {
    const r = rig(true);
    let was = r.pan(0), maxStep = 0;
    for (let k = 1; k <= 51; k++) { const v = r.pan(k * 0.025); maxStep = Math.max(maxStep, Math.abs(v - was)); was = v; }
    // at 1.275 s the beat counter is at 2.55; the tap (what app.tap() does after the 2nd tap)
    r.e.alignBeat(); r.e.syncBeats(r.e.beatCount);
    const after = r.pan(52 * 0.025);
    console.log(`tap: normal step ${maxStep}, step on the tap ${Math.abs(after - was)}`);
    expect(Math.abs(after - was)).toBeLessThanOrEqual(maxStep * 1.6);   // glided, not snapped
  });
});

describe('R17 FX speed and size faders', () => {
  it('FX speed twice as fast goes on from where the heads are; FX size makes the circle bigger', () => {
    const r = rig(true);
    let was = r.pan(0), maxStep = 0;
    for (let k = 1; k <= 120; k++) { const v = r.pan(k * 0.025); maxStep = Math.max(maxStep, Math.abs(v - was)); was = v; }
    r.e.fxSpeed = 2;
    const after = r.pan(121 * 0.025);
    expect(Math.abs(after - was)).toBeLessThanOrEqual(maxStep * 2.5);
    // over a whole cycle the pan swings wider with FX size up
    const swing = () => { let lo = 255, hi = 0; for (let k = 0; k < 80; k++) { const v = r.pan(5 + k * 0.025); lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
    const normal = swing();
    r.e.fxSize = 1.8;
    expect(swing()).toBeGreaterThan(normal * 1.4);
  });
});
