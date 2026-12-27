// @vitest-environment happy-dom
// FX speed on the beat (R41-3, R41-8): doublings only (1/4, 1/2, 1, 2, 4), phase-continuous when it
// moves, and back on the grid by the next bar line; a free speed stays off the beat and says so.
import { describe, expect, it } from 'vitest';
import { Engine, musicalFx } from './engine/engine';
import { emptyShow, parseShow, serializeShow } from './model/format';
import type { Show } from './model/types';
import { freshApp, smallShow } from './app.harness';
import { buskingPage } from './content/busking';
import { fxSpeedSaid } from './ui/widgetFace';

function chaseRig() {
  const show: Show = { ...emptyShow(),
    fixtures: [0, 1, 2, 3].map((i) => ({ id: `d${i}`, name: `d${i}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: i + 1, x: i / 4, y: 0 })) as Show['fixtures'],
    effects: [{ id: 'ch', name: 'Chase', kind: 'chase', fixtures: ['d0', 'd1', 'd2', 'd3'], params: { speed: 4, tempo: true, size: 1, spread: 1, level: 1 } }] as Show['effects'],
    cueLists: [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'q', values: {}, effects: ['ch'], fade: 0, advance: { mode: 'manual' } }] }] as Show['cueLists'] };
  show.settings.bpm = 120;
  let t = 0;
  const e = new Engine(() => show, () => t);
  e.bpm = 120; e.go('L');
  const frame = (s: number) => { t = s; return [...e.tick().frames.get(0)!.slice(0, 4)]; };
  return { e, frame };
}
// the beats at which the leading light changes, sampled at 40 fps over [from, to)
function steps(r: ReturnType<typeof chaseRig>, from: number, to: number) {
  let lead = -1; const out: number[] = [];
  for (let k = Math.round(from / 0.025); k * 0.025 < to; k++) {
    const f = r.frame(k * 0.025), m = f.indexOf(Math.max(...f));
    if (lead >= 0 && m !== lead) out.push(r.e.beatCount);
    lead = m;
  }
  return out;
}
const off = (b: number[]) => b.map((x) => Math.abs(x - Math.round(x)));

describe('R41-3 FX speed keeps tempo effects on the beat', () => {
  it('2x for a build and back: on the beat again from the next bar line (it was 0.2 beat ahead for good)', () => {
    const r = chaseRig();
    steps(r, 0, 8.3);
    r.e.fxSpeed = 2; steps(r, 8.3, 9.4);
    r.e.fxSpeed = 1;
    const back = steps(r, 9.4, 12.05);                // the bar the glide takes (bar lines every 2 s at 120)
    const after = steps(r, 12.05, 20);
    expect(Math.max(...off(after))).toBeLessThan(0.03);
    expect(back.length).toBeGreaterThan(0);
    expect(r.e.fxBeat).toBe('on');
  });
  it('half and back, and 4x and back: the same', () => {
    for (const x of [0.5, 4, 0.25]) {
      const r = chaseRig();
      steps(r, 0, 8.3); r.e.fxSpeed = x; steps(r, 8.3, 9.1); r.e.fxSpeed = 1;
      steps(r, 9.1, 12.05);
      expect(Math.max(...off(steps(r, 12.05, 20))), `x${x}`).toBeLessThan(0.03);
    }
  });
  it('at 2x the steps fall on half beats from the next bar line', () => {
    const r = chaseRig();
    steps(r, 0, 8.3); r.e.fxSpeed = 2; steps(r, 8.3, 10.05);
    const at2 = steps(r, 10.05, 16).map((b) => Math.abs(b * 2 - Math.round(b * 2)));
    expect(Math.max(...at2)).toBeLessThan(0.06);
  });
  it('no jump when it moves: the leader moves on by at most one step in the frame it changes', () => {
    const r = chaseRig();
    let was = r.frame(8.3); r.e.fxSpeed = 2;
    const now = r.frame(8.325);
    const lead = (f: number[]) => f.indexOf(Math.max(...f));
    expect([0, 1, 3].includes((lead(now) - lead(was) + 4) % 4)).toBe(true);
    was = now; r.e.fxSpeed = 1;
    expect([0, 1, 3].includes((lead(r.frame(8.35)) - lead(was) + 4) % 4)).toBe(true);
  });
  it('a free speed (1.395) stays off the beat and says so; back to x1 it finds the beat at the bar', () => {
    const r = chaseRig();
    steps(r, 0, 8.3); r.e.fxSpeed = 1.395; steps(r, 8.3, 10);
    expect(r.e.fxBeat).toBe('off');
    r.e.fxSpeed = 1; steps(r, 10, 10.1);
    expect(r.e.fxBeat).toBe('gliding');
    steps(r, 10.1, 12.05);
    expect(Math.max(...off(steps(r, 12.05, 18)))).toBeLessThan(0.03);
    expect(r.e.fxBeat).toBe('on');
  });
  it('musical speeds', () => {
    expect([0.25, 0.5, 1, 2, 4].every(musicalFx)).toBe(true);
    expect(musicalFx(1.4)).toBe(false);
  });
});

describe('R41-8 the FX speed fader: doublings, said as music', () => {
  it('snaps to 1/4, 1/2, 1, 2, 4; a free one goes anywhere; the face says x2, half, off the beat', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.effects.push({ id: 'e1', name: 'Chase', kind: 'chase', fixtures: ['p1', 'p2'], params: { speed: 2, tempo: true } });
    const sp = buskingPage(app.show).widgets.find((w) => w.id === 'fx-speed')! as any;
    const at = (v: number) => { app.setFader(sp, v); return app.fxSpeed; };
    expect([at(0), at(0.2), at(0.5), at(0.62), at(0.7), at(1)]).toEqual([0.25, 0.5, 1, 1, 2, 4]);
    expect(fxSpeedSaid(2)).toBe('x2');
    expect(fxSpeedSaid(0.5)).toBe('half');
    expect(fxSpeedSaid(0.25)).toBe('quarter');
    expect(fxSpeedSaid(1)).toBe('x1');
    expect(fxSpeedSaid(1.395)).toBe('x1.4');
    sp.free = true;
    expect(at(0.62)).toBeCloseTo(4 ** (2 * 0.62 - 1), 6);
  });
  it('the free mark is kept in the file, only on an FX speed fader', () => {
    const s = emptyShow();
    (s as any).pages = [{ id: 'p', name: 'P', widgets: [{ id: 'a', type: 'fader', target: 'fxSpeed', free: true }, { id: 'b', type: 'fader', target: 'grand', free: true }] }];
    const back = parseShow(serializeShow(s));
    const w = (back as any).pages[0].widgets as any[];
    expect(w[0].free).toBe(true);
    expect(w[1].free).toBeUndefined();
  });
});
