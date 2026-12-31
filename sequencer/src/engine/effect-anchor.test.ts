// Same t, same frame (DESIGN.md, the determinism rule) for effects: an effect's clock starts at the
// moment its cue or its button came on, not at the first frame that sees it (R39-1). The page's
// engine and the output thread tick at other moments, a jump on the timeline gets there without the
// frames in between, a render ticks on its own clock: all of them must give the same frame for the
// same moment. Also the tempo set with its moment (R39-9) and an effect bar whose Speed changes
// along it (R39-2: the phase is the curve's sum from the bar's start, not added up frame by frame).
import { describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { Builder } from '../content/templates';
import { pixelShape } from '../model/library';
import { curvePhase, curvesAt, due, isCueAction, type Curve, type TimelineItem } from '../model/timeline';
import { beatAnchor, phasesAt } from '../model/tempomap';
import { ShowAt } from '../render/showAt';
import { emptyShow } from '../model/format';
import type { Fixture, Show } from '../model/types';

type Frames = Map<number, Uint8Array>;
const copy = (f: Frames): Frames => new Map([...f].map(([u, d]) => [u, d.slice()]));
// channels that differ between two frames (and the biggest step)
function diff(a: Frames, b: Frames) {
  let n = 0, max = 0;
  for (const u of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(u) ?? new Uint8Array(512), y = b.get(u) ?? new Uint8Array(512);
    for (let i = 0; i < 512; i++) { const d = Math.abs(x[i] - y[i]); if (d) { n++; max = Math.max(max, d); } }
  }
  return { n, max };
}

// 8 PARs, a chase over them in a cue (tempo or seconds)
function chaseShow(params: Record<string, unknown>, fade = 0): Show {
  const b = new Builder('anchor');
  const ids = b.add('gen-drgb', 8, 'PAR', 0.5);
  const g = b.group('PARs', ids);
  const e = b.effect('Chase', 'chase', g, params);
  const l = b.list('L');
  b.cue(l, 'C', [[ids, { intensity: 0 }]], { fade, effects: [e] } as never);
  return b.done();
}
// A rig with everything that has a clock: heads, strips, a zigzag wall, tempo and seconds effects,
// three looks that follow on with fades
function rig(): Show {
  const b = new Builder('rig');
  const s = (b as unknown as { s: Show }).s;
  s.fixtureTypes.push(pixelShape('t-wall', 'Wall 16x8', { kind: 'matrix', cols: 16, rows: 8, zigzag: true }));
  const H = b.add('gen-mover16', 12, 'Head', 0.2);
  const S = [0, 1, 2].flatMap((k) => b.add('gen-strip60', 1, `Strip ${k + 1}`, 0.4 + k * 0.05, { universe: 2 + k }));
  s.fixtures.push({ id: 'wall', name: 'Wall', typeId: 't-wall', mode: '', universe: 5, address: 1, x: 0.5, y: 0.9 } as Fixture);
  const gH = b.group('Heads', H), gS = b.group('Strips', S), gW = b.group('Wall', ['wall']);
  const fx = {
    circle: b.effect('Circle', 'circle', gH, { spread: 1 }),
    tempo: b.effect('Beat chase', 'chase', gH, { tempo: true, speed: 1 }),
    rainbow: b.effect('Rainbow', 'rainbow', gS, { pixels: true }),
    fire: b.effect('Fire', 'fire2012', gS, {}),
    text: b.effect('Text', 'scrollText', gW, { text: 'HELLO' }),
    plasma: b.effect('Plasma', 'plasma', gW, {}),
  };
  const all = s.fixtures.map((f) => f.id);
  const l = b.list('Main', { end: 'loop' } as never);
  b.cue(l, 'One', [[all, { intensity: 1, color: { r: 1, g: 0, b: 0 }, pan: 0.3, tilt: 0.4 }]], { fade: 2, advance: { mode: 'wait', time: 3 }, effects: [fx.circle, fx.rainbow, fx.plasma] } as never);
  b.cue(l, 'Two', [[all, { intensity: 0.8, color: { r: 0, g: 0, b: 1 }, pan: 0.7, tilt: 0.6 }]], { fade: 1.5, advance: { mode: 'wait', time: 3 }, effects: [fx.tempo, fx.fire, fx.text] } as never);
  b.cue(l, 'Three', [[all, { intensity: 1, color: { r: 0, g: 1, b: 0 } }]], { fade: 1, advance: { mode: 'wait', time: 3 }, effects: [fx.circle, fx.text] } as never);
  return b.done();
}

// An engine ticking at `times` (its own frames), told `go` at `goAt` (with that moment, as the output
// thread is told: the command carries it), then one frame at `at`
function runAt(s: Show, times: number[], goAt: number, at: number, opts: { list?: string; before?: (e: Engine, t: number) => void } = {}) {
  let t = 0;
  const e = new Engine(() => s, () => t);
  // (the beat clock on the same line in both: the thread's is steered onto the page's)
  e.bpm = 120; e.syncBeats(0);
  let gone = false;
  for (const x of times) {
    if (x >= at) break;
    if (!gone && x >= goAt) { t = goAt; e.go(opts.list ?? s.cueLists[0].id); gone = true; }
    t = x; opts.before?.(e, t); e.tick();
  }
  if (!gone) { t = goAt; e.go(opts.list ?? s.cueLists[0].id); }
  t = at; opts.before?.(e, t);
  return { e, f: copy(e.tick().frames) };
}
const grid = (phase: number, step = 0.025, n = 1200) => Array.from({ length: n }, (_, i) => phase + i * step);
function jitter(seed: number, to = 30) {
  const out: number[] = [];
  let x = 0;
  while (x < to) { seed = (seed * 16807) % 2147483647; x += 0.012 + (seed / 2147483647) * 0.05; out.push(x); }
  return out;
}

describe('an effect counts from when it came on (R39-1)', () => {
  it('GO a few ms before the beat: the page and the wire light the same PAR at every moment', () => {
    for (const params of [{ tempo: true, speed: 4 }, { tempo: false, speed: 1 }])
      for (const fade of [0, 2])
        for (const goAt of [5.99, 5.995, 6.0, 6.01]) {
          for (const at of [6.2, 7.3, 9.05, 12.4]) {
            // the page from 0, the thread 20 ms later, a busy page's uneven frames
            const page = runAt(chaseShow(params, fade), grid(0), goAt, at).f;
            const wire = runAt(chaseShow(params, fade), grid(0.02), goAt, at).f;
            const busy = runAt(chaseShow(params, fade), jitter(7), goAt, at).f;
            expect(diff(page, wire).n, `${JSON.stringify(params)} fade ${fade} GO ${goAt} t ${at}`).toBe(0);
            expect(diff(page, busy).n, `${JSON.stringify(params)} fade ${fade} GO ${goAt} t ${at} busy`).toBe(0);
          }
        }
  });
  it('a GO aimed at the beat and a few ms early counts from that beat; one well after it from the beat it came in', () => {
    expect(beatAnchor(11.98)).toBe(12);       // 10 ms early at 120 BPM
    expect(beatAnchor(11.85)).toBe(11);       // 75 ms early: the beat before
    expect(beatAnchor(12.02)).toBe(12);
    expect(beatAnchor(12.999)).toBe(13);
    // on the wire: a 4-beat chase on 8 PARs, GO 10 ms before beat 12: the first PAR is lit on the beat
    const { f } = runAt(chaseShow({ tempo: true, speed: 4 }), grid(0.003), 5.99, 6.01);
    const lit = [...Array(8).keys()].map((i) => f.get(0)![i * 4]);
    expect(lit[0]).toBeGreaterThan(200);
    expect(Math.max(...lit.slice(2))).toBe(0);
  });
  it('the whole rig at two frame phases and on uneven frames: the same frame at the same moment', () => {
    for (const at of [1.0, 2.6, 4.4, 7.3, 11.1]) {
      const a = runAt(rig(), grid(0.025), 0.0137, at).f, b = runAt(rig(), grid(0.0137), 0.0137, at).f, c = runAt(rig(), jitter(3), 0.0137, at).f;
      expect(diff(a, b), `t ${at}`).toEqual({ n: 0, max: 0 });
      expect(diff(a, c), `t ${at} busy`).toEqual({ n: 0, max: 0 });
    }
  });
  it('an effect started by hand counts from the press, not from the next frame', () => {
    const s = chaseShow({ tempo: false, speed: 1 });
    const fx = s.effects[0].id;
    const run = (phase: number) => {
      let t = 0;
      const e = new Engine(() => s, () => t);
      e.syncBeats(0);
      for (const x of grid(phase)) { if (x > 3) break; if (x > 1.003 && !e.isEffectLive(fx)) { t = 1.003; e.startEffect(fx, 0); } t = x; e.tick(); }
      t = 3.31; return copy(e.tick().frames);
    };
    expect(diff(run(0), run(0.011)).n).toBe(0);
  });
});

// a song: cues of the rig's list and effect bars placed on it
function song(s: Show, items: TimelineItem[], bpm = 120) {
  for (const c of s.cueLists[0].cues) c.advance = { mode: 'manual' } as never;
  s.timeline = { duration: 60, bpm, offset: 0, items };
  return s;
}
const songItems = (at2: number, at3: number): TimelineItem[] => [
  { id: 'i1', at: 0, lane: 'list:L', do: { do: 'goto', list: '', cue: '' } },
  { id: 'i2', at: at2, lane: 'list:L', do: { do: 'goto', list: '', cue: '' } },
  { id: 'i3', at: at3, lane: 'list:L', do: { do: 'goto', list: '', cue: '' } },
] as TimelineItem[];
function songRig(at2: number, at3: number, extra: (s: Show) => TimelineItem[] = () => []) {
  const s = rig(), l = s.cueLists[0];
  const its = songItems(at2, at3);
  its.forEach((i, k) => { (i.do as { list: string; cue: string }).list = l.id; (i.do as { list: string; cue: string }).cue = l.cues[k].id; i.lane = `list:${l.id}`; });
  return song(s, [...its, ...extra(s)]);
}
// Played as the app plays it: frames at `step`, each item done at its own moment (engine.atMoment,
// app.doTimeline), the beat the song's, the curves where the song is
function playTo(s: Show, to: number, step = 0.025, phase = 0) {
  const T0 = 100;
  let t = T0;
  const e = new Engine(() => s, () => t);
  e.bpm = 120; e.tick();
  const tl = s.timeline!;
  let last = -1e-3;
  for (let pos = phase; ; pos = Math.min(to, pos + step)) {
    t = T0 + pos;
    // (a take's FX speed fader as the app plays it: the value, and the moment it moved, R54-4; every
    // move, with the bars' places then, R54-1)
    for (const i of due(tl.items, last, pos)) e.atMoment(T0 + i.at, () => { const a = i.do; if (a.do === 'effect') { if (a.on) e.startEffect(a.effect, 0); else e.stopEffect(a.effect, 0.1); } else if (a.do === 'fader') { if (a.fader === 'fxSpeed') { e.fxSpeed = a.v; e.fxSpeedAt = e.now(); e.fxMoves = [...e.fxMoves, { n: e.fxMoves.length + 1, at: e.now(), v: a.v, ph: phasesAt(tl, i.at, 120) }]; } } else if (isCueAction(a)) e.act(a); });
    last = pos;
    e.syncBeats(pos * (tl.bpm ?? 120) / 60);
    e.fxOver = curvesAt(tl.items, pos); e.fxPhase = phasesAt(tl, pos, 120);
    const f = copy(e.tick().frames);
    if (pos >= to) return f;
  }
}
// Jumped to (the app's putTimelineState): straight there, or from somewhere else
function jumpTo(s: Show, at: number, via?: number) {
  let t = 100;
  const e = new Engine(() => s, () => t);
  e.bpm = 120; e.tick();
  const tl = s.timeline!;
  if (via !== undefined) { e.locate(via, { beat: via * 2 }); t += 0.5; e.tick(); }
  t += 0.013;
  e.locate(at, { beat: at * 2, tempo: [{ at: 0, beat: 0, bpm: 120 }] });
  e.fxOver = curvesAt(tl.items, at); e.fxPhase = phasesAt(tl, at, 120);
  return copy(e.tick().frames);
}

describe('a moment of the song is one frame, played or jumped to (R39-1)', () => {
  for (const [at2, at3] of [[3.325, 8.7], [3.33, 8.71]])
    it(`cues at ${at2} and ${at3} s with scrolling text and tempo effects`, () => {
      // (not inside a crossfade that takes over a light an effect is moving: see the note at the end)
      for (const at of [4.2, 6.5, 10.2, 12.0]) {
        const played = playTo(songRig(at2, at3), at), other = playTo(songRig(at2, at3), at, 0.0217, 0.004);
        const jumped = jumpTo(songRig(at2, at3), at), back = jumpTo(songRig(at2, at3), at, 30);
        expect(diff(played, jumped), `played vs jumped, t ${at}`).toEqual({ n: 0, max: 0 });
        expect(diff(played, other), `two frame rates, t ${at}`).toEqual({ n: 0, max: 0 });
        expect(diff(jumped, back), `jumped from after, t ${at}`).toEqual({ n: 0, max: 0 });
      }
    });
});

describe('the tempo set with its moment (R39-9)', () => {
  it('a change at 6.01 s: the same beat and the same frame at two frame phases', () => {
    const tempo = (e: Engine, t: number) => { if (t >= 6.01 && e.bpm !== 140) e.setBpm(140, 6.01); };
    for (const at of [7.3, 8.6, 11.1]) {
      const a = runAt(rig(), grid(0.025), 0.0137, at, { before: tempo }), b = runAt(rig(), grid(0.0137), 0.0137, at, { before: tempo });
      expect(a.e.beatCount).toBeCloseTo(b.e.beatCount, 9);
      // (12.02 beats by 6.01 s at 120, then on at 140)
      expect(a.e.beatCount).toBeCloseTo(0.0137 * 0 + 6.01 * 2 + (at - 6.01) * 140 / 60, 9);
      expect(diff(a.f, b.f), `t ${at}`).toEqual({ n: 0, max: 0 });
    }
  });
  it('a nudge (a tap, the thread steered onto the page) glides the same way whatever the frames', () => {
    const run = (times: number[], to: number) => {
      let t = 0;
      const e = new Engine(() => emptyShow(), () => t);
      e.bpm = 128; e.syncBeats(0);
      let steered = false;
      for (const x of times) { if (x >= to) break; if (!steered && x >= 2.001) { t = 2.001; e.steerBeats(e.beatTarget + 0.3); steered = true; } t = x; e.tick(); }
      t = to; e.tick();
      return e.beatCount;
    };
    for (const to of [2.1, 3.4]) {
      expect(run(grid(0), to)).toBeCloseTo(run(grid(0.0091), to), 9);
      expect(run(grid(0), to)).toBeCloseTo(run(jitter(11), to), 9);
    }
    // half a beat per beat: 0.099 s after the steer it has glided 0.1056 of the 0.3
    expect(run(grid(0), 2.1)).toBeCloseTo(2.1 * 128 / 60 + 0.5 * 0.099 * 128 / 60, 9);
    expect(run(grid(0), 3.4)).toBeCloseTo(3.4 * 128 / 60 + 0.3, 9);
  });
});

describe('an effect bar whose Speed changes along it (R39-2)', () => {
  it('the curve sum is the closed form of 1/speed along the bar', () => {
    const c: Curve = { knob: 'speed', pts: [[0, 4], [0.5, 1], [1, 0.5]] };
    const numeric = (f0: number, f1: number) => { let s = 0; const n = 20000; for (let i = 0; i < n; i++) { const f = f0 + (f1 - f0) * (i + 0.5) / n; const k = f <= 0.5 ? 4 + (1 - 4) * f / 0.5 : 1 + (0.5 - 1) * (f - 0.5) / 0.5; s += (f1 - f0) / n / k; } return s; };
    for (const [a, b] of [[0, 1], [0, 0.3], [0.2, 0.7], [0.5, 1], [0.9, 1]]) expect(curvePhase(c, a, b)).toBeCloseTo(numeric(a, b), 6);
    // flat before the first point and after the last
    expect(curvePhase({ knob: 'speed', pts: [[0.2, 2], [0.8, 2]] }, 0, 1)).toBeCloseTo(0.5, 9);
    // (never below the slowest an effect runs)
    expect(Number.isFinite(curvePhase({ knob: 'speed', pts: [[0, 1], [1, 0]] }, 0, 1))).toBe(true);
  });
  const curved = (s: Show): TimelineItem[] => s.effects.filter((e) => e.kind === 'rainbow' || e.kind === 'chase').map((e, k) => ({
    id: `b${k}`, at: 1, lane: 'fx', len: 12, do: { do: 'effect', effect: e.id, on: true },
    curves: [{ knob: 'speed', pts: [[0, 4], [1, 0.5]] }],
  }));
  const curvedShow = () => {
    const s = songRig(30, 40, curved);
    // (no cue effects: the bars' own effects are what's looked at)
    for (const c of s.cueLists[0].cues) c.effects = [];
    s.settings.strobeMax = 1;          // (the chase at 4x flashes fast: the frames, not the strobe limit's memory, R45-2)
    return s;
  };
  it('played to t, jumped to t, jumped from later and two frame rates: the same frame', () => {
    for (const at of [1.5, 4, 7, 10, 12.9, 13.2]) {
      const played = playTo(curvedShow(), at), other = playTo(curvedShow(), at, 0.031, 0.007);
      const jumped = jumpTo(curvedShow(), at), back = jumpTo(curvedShow(), at, 20);
      expect(diff(played, jumped), `played vs jumped, t ${at}`).toEqual({ n: 0, max: 0 });
      expect(diff(played, other), `two frame rates, t ${at}`).toEqual({ n: 0, max: 0 });
      expect(diff(jumped, back), `from later, t ${at}`).toEqual({ n: 0, max: 0 });
    }
  });
  it('a render started in the middle of the bar gives the frames the show played', () => {
    for (const from of [0, 5.5]) {
      const s = curvedShow();
      const host = { show: s, burstValues: () => ({}), shown: (st: never) => st };
      const r = new ShowAt(host, { lists: [], fx: [], blackout: false, grandMaster: 1, groupMasters: {} }, from, s.timeline!, from === 0);
      let fr: Frames | undefined;
      for (let t = from; t <= 9.0001; t += 1 / 30) { r.step(t); fr = copy(r.engine.tick().frames); }
      const t = r.now;
      const played = playTo(curvedShow(), t);
      expect(diff(fr!, played), `render from ${from} at ${t.toFixed(3)}`).toEqual({ n: 0, max: 0 });
    }
  });
  it('the song stopped on the bar: the effect runs on from where the bar has it, no jump', () => {
    const s = curvedShow();
    let t = 100;
    const e = new Engine(() => s, () => t);
    e.bpm = 120; e.tick();
    e.locate(6, { beat: 12 });
    const tl = s.timeline!;
    e.fxOver = curvesAt(tl.items, 6);
    e.fxPhase = Object.fromEntries(Object.entries(phasesAt(tl, 6, 120)).map(([k, v]) => [k, { ...v, held: true }]));
    const first = copy(e.tick().frames);
    expect(diff(first, jumpTo(curvedShow(), 6)).n).toBe(0);
    // and it keeps running
    t += 0.4;
    expect(diff(copy(e.tick().frames), first).n).toBeGreaterThan(0);
  });
});

// R54-4: a replay on a loaded machine. Its frames come 0.3 to 0.5 s apart (a starved CPU, the e2e's
// clock steps on top): a thing due between two frames was done as of its moment only a quarter second
// back (a cue's fade, a chase's start, a follow-on late by the rest for good), and the FX speed fader
// of a take moved the effects from the frame that saw it, so two replays of the same busk differed
// (record-set.spec R49-1, 74 ms off under load). Now the same frame at the same moment at any rate.
describe('a loaded machine replays the same (R54-4)', () => {
  const fader = (id: string, at: number, v: number): TimelineItem => ({ id, at, lane: 'hand', do: { do: 'fader', fader: 'fxSpeed', v } } as unknown as TimelineItem);
  it('cues with effects and follow-ons: frames 0.37 and 0.45 s apart give the frames 25 ms apart give', () => {
    for (const at of [4.2, 6.5, 10.2, 12.0]) {
      const fine = playTo(songRig(3.325, 8.7), at);
      for (const [step, phase] of [[0.37, 0.004], [0.45, 0.1], [0.61, 0.2]] as const)
        expect(diff(fine, playTo(songRig(3.325, 8.7), at, step, phase)), `t ${at}, a frame every ${step} s`).toEqual({ n: 0, max: 0 });
    }
  });
  // a chase on a bar of the song, or in a cue (by time or on the beat), FX speed 2x at 5 s and back at 9 s
  const chaseSong = (params: Record<string, unknown>, bar: boolean) => {
    const s = chaseShow(params);
    const fx = s.effects[0].id;
    if (bar) s.cueLists[0].cues[0].effects = [];
    return song(s, [
      ...(bar ? [{ id: 'bar', at: 1, lane: 'fx', len: 20, do: { do: 'effect', effect: fx, on: true } } as TimelineItem] : []),
      { id: 'go', at: 0.5, lane: `list:${s.cueLists[0].id}`, do: { do: 'goto', list: s.cueLists[0].id, cue: s.cueLists[0].cues[0].id } } as TimelineItem,
      fader('f1', 5, 2), fader('f2', 9, 1),
    ]);
  };
  for (const [name, params, bar] of [['by time, on a bar', { tempo: false, speed: 6 }, true], ['on the beat, on a bar', { tempo: true, speed: 4 }, true], ['by time, in a cue', { tempo: false, speed: 6 }, false], ['on the beat, in a cue', { tempo: true, speed: 4 }, false]] as const)
    it(`FX speed from a take, ${name}: as of its moment, whatever frame sees it`, () => {
      for (const at of [5.61, 6.13, 6.67, 7.21, 8.33, 9.62, 13.41]) {   // (off the chase's step lines: a place on one is float noise)
        const fine = playTo(chaseSong(params, bar), at);
        for (const [step, phase] of [[0.031, 0.007], [0.2, 0.013], [0.37, 0.004], [0.45, 0.1]] as const)
          expect(diff(fine, playTo(chaseSong(params, bar), at, step, phase)), `t ${at}, a frame every ${step} s`).toEqual({ n: 0, max: 0 });
      }
    });
  it('FX speed with no moment said (a hand on the engine): from the frame that sees it, as before', () => {
    const s = chaseShow({ tempo: false, speed: 6 });
    let t = 0;
    const e = new Engine(() => s, () => t);
    e.syncBeats(0); e.go(s.cueLists[0].id);
    for (let x = 0; x <= 5; x += 0.025) { t = x; e.tick(); }
    const before = copy(e.tick().frames);
    e.fxSpeed = 2; t = 5.0; const same = copy(e.tick().frames);
    expect(diff(before, same).n).toBe(0);                 // (no jump: on from where it is)
  });
});

// R54-1: a fader dragged on a take (FX speed from 1 to 3 over a second and back) and played on a
// loaded machine: several moves land between two frames. Each one counts from its own moment, so
// the frames 0.2 to 0.6 s apart are the frames 25 ms apart; and an effect bar with a Speed curve
// takes its place at each move from the curve, not from a straight line through two frames.
describe('a fader dragged on a take replays the same at any frame rate (R54-1)', () => {
  const drag = (from: number, to: number, a: number, b: number, n: number): TimelineItem[] => Array.from({ length: n + 1 }, (_, k) => ({ id: `d${from}-${k}`, at: from + (to - from) * k / n, lane: 'hand', do: { do: 'fader', fader: 'fxSpeed', v: +(a + (b - a) * k / n).toFixed(3) } } as unknown as TimelineItem));
  const dragSong = (params: Record<string, unknown>, bar: boolean, curve: boolean) => {
    const s = chaseShow(params);
    const fx = s.effects[0].id;
    if (bar) s.cueLists[0].cues[0].effects = [];
    s.settings.strobeMax = 1;
    return song(s, [
      ...(bar ? [{ id: 'bar', at: 1, lane: 'fx', len: 20, do: { do: 'effect', effect: fx, on: true }, ...(curve ? { curves: [{ knob: 'speed', pts: [[0, 4], [1, 0.5]] }] } : {}) } as TimelineItem] : []),
      { id: 'go', at: 0.5, lane: `list:${s.cueLists[0].id}`, do: { do: 'goto', list: s.cueLists[0].id, cue: s.cueLists[0].cues[0].id } } as TimelineItem,
      ...drag(5, 6, 1, 3, 25), ...drag(9, 9.5, 3, 1, 12),
    ]);
  };
  for (const [name, params, bar, curve] of [['by time, on a bar', { tempo: false, speed: 6 }, true, false], ['on the beat, on a bar', { tempo: true, speed: 4 }, true, false], ['by time, on a bar with a Speed curve', { tempo: false, speed: 6 }, true, true], ['by time, in a cue', { tempo: false, speed: 6 }, false, false], ['on the beat, in a cue', { tempo: true, speed: 4 }, false, false]] as const)
    it(`${name}: frames 0.2 to 0.6 s apart give the frames 25 ms apart give`, () => {
      for (const at of [5.53, 6.13, 6.67, 8.33, 9.31, 9.62, 13.41]) {
        const fine = playTo(dragSong(params, bar, curve), at);
        for (const [step, phase] of [[0.2, 0.013], [0.37, 0.004], [0.45, 0.1], [0.6, 0.2]] as const)
          expect(diff(fine, playTo(dragSong(params, bar, curve), at, step, phase)), `t ${at}, a frame every ${step} s`).toEqual({ n: 0, max: 0 });
      }
    });
});
