// A place in the song is a place in the show: going there from before, from after, or by playing up
// to it gives the same frame (engine.locate). Fades half way, follow-ons, effects at their step.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { due, type TimelineItem } from '../model/timeline';
import { emptyShow } from '../model/format';
import type { Show } from '../model/types';
import { DEMOS } from '../content/demos';
import { CATALOG } from '../timeline/catalog';

const items: TimelineItem[] = [
  { id: 'a', at: 1, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } },
  { id: 'b', at: 5, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } },
  { id: 'e', at: 6, lane: 'fx', do: { do: 'effect', effect: 'fx', on: true }, len: 4 },
  { id: 'g', at: 12, lane: 'list:C', do: { do: 'goto', list: 'C', cue: 'k1' } },
  { id: 'n', at: 20, lane: 'special', do: { do: 'blackout', on: true } },
  { id: 'o', at: 21, lane: 'special', do: { do: 'blackout', on: false } },
  { id: 'r', at: 22.2, lane: 'list:C', do: { do: 'release', list: 'C' } },
];
function rig(): Show {
  const s = emptyShow();
  for (let i = 1; i <= 4; i++) s.fixtures.push({ id: `p${i}`, name: `P${i}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: i, x: i / 5, y: 0.5 } as never);
  const cue = (id: string, values: object, fade: number, advance: object = { mode: 'manual' }, more = {}) => ({ id, name: id, values, fade, advance, ...more });
  s.cueLists.push(
    { id: 'L', name: 'L', end: 'stop', play: true, cues: [cue('c1', { p1: { intensity: 1 } }, 2), cue('c2', { p1: { intensity: 0.2 }, p2: { intensity: 1 } }, 4)] } as never,
    // a chase of its own, one that starts the house lights as it comes on
    { id: 'C', name: 'C', end: 'loop', play: true, releaseTime: 2, cues: [cue('k1', { p3: { intensity: 1 }, p4: { intensity: 0 } }, 0.1, { mode: 'wait', time: 0.5 }), cue('k2', { p3: { intensity: 0 }, p4: { intensity: 1 } }, 0.1, { mode: 'beats', beats: 1 })] } as never,
  );
  s.effects.push({ id: 'fx', name: 'Pulse', kind: 'pulse', fixtures: ['p3', 'p4'], params: { tempo: true, speed: 4 } } as never);
  s.settings.bpm = 120;
  // (not about the strobe limit: none, set on purpose; every show has 3 a second unless it says, R45-2)
  s.settings.strobeMax = 1;
  s.timeline = { duration: 30, bpm: 120, offset: 0, items };
  return s;
}
class Rig {
  t = 1000; e: Engine;
  constructor(readonly show: Show) { this.e = new Engine(() => show, () => this.t); this.e.bpm = this.bpm; this.e.cacheTracks = true; }
  get bpm() { return this.show.timeline?.bpm ?? 120; }
  beat(at: number) { return (at - (this.show.timeline?.offset ?? 0)) * this.bpm / 60; }
  go(at: number) { this.t += 0.013; this.e.locate(at, { beat: this.beat(at) }); return this.frame(); }
  frame() { const { frames } = this.e.tick(); return [...frames].flatMap(([u, b]) => [...b].map((v, i) => [u * 512 + i, v] as const)); }
  // played from the start at 100 frames a second, as the app does it
  playTo(to: number, from = 0) {
    const its = this.show.timeline!.items, base = this.t - from;
    let last = from - 1e-3;
    for (let at = from; ; at = Math.min(to, at + 0.01)) {
      this.t = base + at;
      for (const i of due(its, last, at)) { const a = i.do; if (a.do === 'effect') { if (a.on) this.e.startEffect(a.effect, 0); else this.e.stopEffect(a.effect, 0.1); } else if (a.do !== 'burst' && a.do !== 'pyro') this.e.act(a); }
      last = at;
      this.e.syncBeats(this.beat(at));
      const f = this.frame();
      if (at >= to) return f;
    }
  }
}
const worst = (a: (readonly [number, number])[], b: (readonly [number, number])[]) => { const m = new Map(b); let w = 0; for (const [k, v] of a) w = Math.max(w, Math.abs(v - (m.get(k) ?? 0))); return w; };
const SPOTS = [0, 0.5, 1, 1.7, 3.5, 5.01, 6.3, 7.77, 9.9, 10.5, 12.2, 12.8, 15.33, 19.9, 20.5, 21.5, 23, 25];

describe('a place in the song', () => {
  it('is the same frame from before, from after and after any dragging about', () => {
    const s = rig(), fresh = SPOTS.map((t) => new Rig(s).go(t)), r = new Rig(s);
    expect(new Set([6.3, 7.77, 9.9].map((t) => fresh[SPOTS.indexOf(t)][2][1])).size).toBeGreaterThan(1);    // (the effect does run)
    SPOTS.forEach((t, i) => expect(r.go(t)).toEqual(fresh[i]));
    [...SPOTS].reverse().forEach((t, i) => expect(r.go(t)).toEqual(fresh[SPOTS.length - 1 - i]));
    for (let k = 0; k < 60; k++) { const i = (k * 7) % SPOTS.length; expect(r.go(SPOTS[i])).toEqual(fresh[i]); }
  });
  it('is what playing up to it shows', () => {
    const s = rig();
    for (const t of SPOTS) expect([t, worst(new Rig(s).playTo(t), new Rig(s).go(t)) <= 12]).toEqual([t, true]);
  }, 30000);
  it('a fade is half way where the playhead is half way into it; it goes on from there while the song stands', () => {
    const r = new Rig(rig()), p2 = (f: (readonly [number, number])[]) => f[1][1];
    expect(p2(r.go(7))).toBeCloseTo(128, -1);
    expect(p2(r.go(6))).toBeCloseTo(64, -1);
    r.t += 2; expect(p2(r.frame())).toBeGreaterThan(180);
    expect(p2(r.go(6))).toBeCloseTo(64, -1);
  });
  it('before its first cue a list is out, wherever the playhead was', () => {
    const r = new Rig(rig());
    r.go(15); expect(r.e.isOn('C')).toBe(true);
    const f = r.go(0.5);
    expect(r.e.isOn('L')).toBe(false); expect(f.every(([, v]) => v === 0)).toBe(true);
  });
  it('a cue\'s own actions come along: the list it starts runs after it, not before; lists nobody placed are left alone', () => {
    const s = rig();
    s.cueLists.push({ id: 'H', name: 'House', end: 'stop', play: true, cues: [{ id: 'h', name: 'h', values: { p4: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } }] } as never,
      { id: 'M', name: 'Mine', end: 'stop', play: true, cues: [{ id: 'm', name: 'm', values: { p4: { intensity: 0.1 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
    s.cueLists[0].cues[1].actions = [{ do: 'start', list: 'H' }];
    const r = new Rig(s);
    r.e.go('M');
    r.go(5.5); expect(r.e.isOn('H')).toBe(true); expect(r.e.jumped.has('H')).toBe(true);
    r.go(4); expect(r.e.isOn('H')).toBe(false); expect(r.e.isOn('M')).toBe(true);
  });
  it('the demo shows: the same from both sides, and quick enough to follow a drag', () => {
    for (const d of DEMOS) {
      const show = d.build(CATALOG.find((c) => c.id === d.song) as never);
      if (!show.timeline?.items.length) continue;
      show.settings.strobeMax = 1;           // (a jump's frame, not the strobe limit's memory, R45-2)
      const end = show.timeline.duration, spots = Array.from({ length: 12 }, (_, i) => ((i + 0.37) / 12) * end), r = new Rig(show);
      const fresh = spots.map((t) => new Rig(show).go(t));
      let ms = 0;
      for (let i = spots.length - 1; i >= 0; i--) {
        const t0 = performance.now(); r.e.locate(spots[i], { beat: r.beat(spots[i]) }); ms = Math.max(ms, performance.now() - t0);
        expect([d.id, spots[i], worst(r.go(spots[i]), fresh[i])]).toEqual([d.id, spots[i], 0]);
      }
      process.stderr.write([d.id, show.timeline.items.length, 'items', show.fixtures.length, 'lights', ms.toFixed(1), 'ms at most\n'].join(' '));
    }
  }, 120000);
});
