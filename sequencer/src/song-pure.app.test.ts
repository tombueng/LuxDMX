// @vitest-environment happy-dom
// Round 60 (R59-1, the owner's rule: the whole state is deterministic at every moment). Round 59 made a
// take's replay a function of the song's time; this is the rest: a programmed song's bursts (light and
// machines), a take's tempo moments, the haze fader, an effect bar with curves and FX speed moved on it,
// a list's level lane; a song followed from a MIDI clock or timecode (same clock, same output); and a
// cue list with follow and wait cues (same time since GO, same frame). Each played with the page's
// frames 25 ms apart, 20 to 700 ms apart and frozen for 2 s, and the output thread's frames compared
// at equal times (its tap, output/thread.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App } from './app.harness';
import { between, compare, replay, rnd, T0, type Opts } from './replay.testkit';

afterEach(() => { vi.useRealTimers(); });

const r = rnd(7);
const RANDOM = () => 20 + Math.floor(r() * 680);
const FREEZE = (_n: number, t: number) => (t >= 30 && t < 30.02 ? { until: 32 } : 25);

// 8 PARs (universe 0, a chase on them that counts on the beat and one on seconds), a fog machine, a
// hazer and a flame on universe 1; a list of looks with a follow and a wait cue
async function songShow(o: { bpm?: number; items?: (ids: Record<string, string>) => unknown[]; levels?: boolean; duration?: number } = {}) {
  const { Builder } = await import('./content/templates');
  const b = new Builder('Song');
  const ids = b.add('gen-drgb', 8, 'PAR', 0.5);
  const fog = b.add('gen-fog', 1, 'Fog', 0.8, { universe: 1 });
  const hz = b.add('gen-hazer', 1, 'Haze', 0.8, { universe: 1, from: 20 });
  const fl = b.add('gen-flame', 1, 'Flame', 0.8, { universe: 1, from: 40 });
  void fog; void hz; void fl;
  const gr = b.group('PARs', ids);
  const chase = b.effect('Chase', 'chase', gr, { speed: 1 });
  const beat = b.effect('Beat', 'chase', gr, { speed: 1, tempo: true });
  const l = b.list('Looks');
  const colours = [{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }, { r: 0, g: 1, b: 0 }, { r: 1, g: 1, b: 1 }];
  const cues: string[] = [];
  for (let k = 0; k < 4; k++) cues.push(b.cue(l, `Look ${k + 1}`, [[ids, { intensity: 0.4 + k * 0.2, color: colours[k] }]], { fade: 1, ...(k === 1 ? { advance: { mode: 'follow', time: 1.5 } } : k === 2 ? { advance: { mode: 'wait', time: 4 } } : {}) }).id);
  const s = b.done();
  const dur = o.duration ?? 70;
  s.timeline = { duration: dur, items: (o.items?.({ list: l.id, chase, beat, group: gr, c0: cues[0], c1: cues[1] }) ?? []) as any, ...(o.bpm ? { bpm: o.bpm } : {}), ...(o.levels ? { levels: { [l.id]: [[0, 1], [20, 0.3], [40, 1], [60, 0.5]] } } : {}) } as any;
  return s;
}
let n = 0;
const it_ = (at: number, lane: string, a: unknown, extra: Record<string, unknown> = {}) => ({ id: `i${++n}`, at, lane, do: a, ...extra });
// a programmed song (not a take): cues, bursts of the lights and the machines, the take's tempo moments
// and haze fader, an effect bar with Speed and Size curves and FX speed moved on it, a level lane
const PROGRAMMED = (x: Record<string, string>) => [
  it_(0.5, `list:${x.list}`, { do: 'goto', list: x.list, cue: x.c0 }),
  it_(3, 'special', { do: 'burst', attr: 'blinder', seconds: 1 }),
  it_(6, 'special', { do: 'burst', attr: 'strobe', seconds: 1.5 }),
  it_(9, 'special', { do: 'burst', attr: 'fog', seconds: 2 }),
  it_(12, 'special', { do: 'burst', attr: 'flame', seconds: 0.5 }),
  it_(14, 'tempo', { do: 'tempo', bpm: 140, beat: 30 }),
  it_(15, 'fx', { do: 'effect', effect: x.beat, on: true }, { len: 8 }),
  it_(19, 'tempo', { do: 'tempo', bpm: 96, beat: 40.25, one: 0 }),
  it_(21, 'faders', { do: 'fader', fader: 'haze', v: 0.6 }),
  it_(24, 'fx', { do: 'effect', effect: x.chase, on: true }, { len: 20, curves: [{ knob: 'speed', pts: [[0, 2], [1, 0.5]] }, { knob: 'size', pts: [[0, 0.3], [1, 1]] }] }),
  it_(29, 'faders', { do: 'fader', fader: 'fxSpeed', v: 2 }),
  it_(36.3, 'faders', { do: 'fader', fader: 'fxSpeed', v: 1 }),
  it_(46, `list:${x.list}`, { do: 'goto', list: x.list, cue: x.c1 }),
  it_(58, 'faders', { do: 'fader', fader: 'haze', v: 0.2 }),
];

const play = (show: unknown, o: Partial<Opts>) => replay(show, { unis: [0, 1], n: 64, to: 66, ...o, gap: o.gap ?? (() => 25) });
async function differs(show: unknown, o: Partial<Opts> = {}) {
  const a = await play(show, o);
  const out: Record<string, { n: number; same: number; runs: string[] }> = {};
  for (const [name, gap] of [['random', RANDOM], ['freeze', FREEZE]] as const) out[name] = compare(a, await play(show, { ...o, gap }));
  return out;
}

describe('R59-1 a programmed song: the same frame at the same song time', () => {
  it('bursts, tempo moments, the haze fader, a curved bar with FX speed moved on it, a level lane', async () => {
    const show = await songShow({ items: PROGRAMMED, levels: true });
    const d = await differs(show, { setup: (app: App) => { app.armed = true; app.hazeOn = true; } });
    console.log(JSON.stringify(d, null, 1));
    for (const k of Object.keys(d)) { expect(d[k].n).toBeGreaterThan(2000); expect(d[k].runs, k).toEqual([]); }
  }, 300_000);
});

describe('R59-1 a programmed song: the output thread\'s own frames late', () => {
  it('each of its frames late by up to 300 ms lies between the on-time replay\'s two around it', async () => {
    const show = await songShow({ items: PROGRAMMED, levels: true });
    const setup = (app: App) => { app.armed = true; app.hazeOn = true; };
    const a = await play(show, { setup });
    const q = rnd(11);
    const b = await play(show, { setup, gap: RANDOM, late: () => Math.floor(q() * 300) });
    const c = between(a, b);
    expect(c.n).toBeGreaterThan(150);
    // (the curved chase near its bar's end steps faster than the strobe limit lets a light blink: its
    // backstop holds lights there in the on-time replay too, about one frame in ten here)
    expect(c.gated).toBeLessThan(c.n / 4);
    expect(c.off).toEqual([]);
  }, 300_000);
});

describe('R59-1 a cue list on its own: the same frame at the same time since GO', () => {
  it('follow and wait cues', async () => {
    const show = await songShow({});
    const d = await differs(show, { key: 'clock', to: 20, start: (app: App) => app.go(app.show.cueLists[0].id) });
    console.log(JSON.stringify(d, null, 1));
    for (const k of Object.keys(d)) { expect(d[k].n).toBeGreaterThan(500); expect(d[k].runs, k).toEqual([]); }
  }, 300_000);
});

// A MIDI clock at the song's tempo from Start, and timecode: each tick (each place) to the page at its
// own moment, between the page's frames (a page whose frames come late, a tab in the background,
// still gets its events)
const ms = (t: number) => T0 + t * 1000;
const ticks = (bpm: number, to: number) => Array.from({ length: Math.floor(to * bpm / 60 * 24) + 1 }, (_, k) => k * 60 / bpm / 24);
// MIDI timecode at 30 fps: quarter frame q (120 a second), the eight of a round saying the frame
// that round started on
function quarter(q: number) {
  const piece = q % 8, f = 2 * Math.floor(q / 8), fr = f % 30, sec = Math.floor(f / 30) % 60, min = Math.floor(f / 1800) % 60;
  const v = [fr & 15, fr >> 4, sec & 15, sec >> 4, min & 15, min >> 4, 0, 3 << 1][piece];
  return (piece << 4) | v;
}
describe('R59-1 a song on a clock from outside: the same clock, the same frame', () => {
  it('a MIDI clock', async () => {
    const show = await songShow({ items: PROGRAMMED, bpm: 120 });
    const d = await differs(show, { setup: (app: App) => { app.armed = true; app.hazeOn = true; }, start: (app: App) => (app as any).songFromClock('start', 0, performance.now()), events: ticks(120, 41), onEvent: (app, k, t) => (app as any).chaseClock(k, ms(t)), to: 40 });
    console.log(JSON.stringify(d, null, 1));
    for (const k of Object.keys(d)) { expect(d[k].n).toBeGreaterThan(1000); expect(d[k].runs, k).toEqual([]); }
  }, 300_000);
  it('timecode', async () => {
    const show = await songShow({ items: PROGRAMMED, bpm: 120 });
    const { MIDI_TC } = await import('./store/kept');
    const d = await differs(show, { setup: (app: App) => { app.armed = true; app.hazeOn = true; MIDI_TC.set(true); }, start: () => {}, events: Array.from({ length: 41 * 120 }, (_, q) => q / 120), onEvent: (app, q, t) => app.tc.in([0xf1, quarter(q)], ms(t)), to: 40 });
    console.log(JSON.stringify(d, null, 1));
    for (const x of Object.keys(d)) { expect(d[x].n).toBeGreaterThan(1000); expect(d[x].runs, x).toEqual([]); }
  }, 300_000);
});

// R60-2a: a song on a MIDI clock whose tempo is the clock's (tempoSource 'clock': the clock's ticks
// through clockIn, so the tempo is read off them). The beat was glided onto the clock's by the page
// (alignBeat at each beat tick, a glide from the page's frame), and the output thread steered onto the
// page's once a second: a tempo chase stepped where the page's frames fell. Now the beat is the clock's
// count (the DAW's beat from its bar 1) run on from its last tick, page and thread alike.
describe('R60-2a a song on a MIDI clock, the tempo the clock\'s: the beat a function of the clock', () => {
  // (126 BPM, pushed to 134 at 12 s and let back to 118 at 26 s, each tick up to a ms off as USB has
  // it: the page's glide onto a beat that keeps moving)
  const clockTicks = (to: number) => { const j = rnd(5), out: number[] = []; let t = 0, k = 0; while (t <= to) { out.push(k ? t + (j() - 0.5) / 1000 : 0); k++; t += 60 / (t < 12 ? 126 : t < 26 ? 134 : 118) / 24; } return out; };
  const clockOpts = async (): Promise<Partial<Opts>> => {
    const { MIDI_CLOCK } = await import('./store/kept');
    return {
      setup: (app: App) => { app.armed = true; app.hazeOn = true; MIDI_CLOCK.set(true); },
      start: (app: App) => app.clockIn(0xfa, performance.now()),
      events: clockTicks(41), onEvent: (app, _k, t) => app.clockIn(0xf8, ms(t)), to: 40,
    };
  };
  it('the tempo chase on the clock\'s beat, with the page\'s frames anywhere', async () => {
    // (a bar on the beat from 2 s, the rest of the programmed song as it is)
    const show = await songShow({ items: (x) => [it_(2, 'fx', { do: 'effect', effect: x.beat, on: true }, { len: 30 }), ...PROGRAMMED(x)], bpm: 120 });
    const o = await clockOpts();
    const a = await play(show, o);
    expect(a.app.tempoSource).toBe('clock');
    const d: Record<string, ReturnType<typeof compare>> = {};
    for (const [name, gap] of [['random', RANDOM], ['freeze', FREEZE]] as const) { const b = await play(show, { ...o, gap }); d[name] = compare(a, b); }
    console.log(JSON.stringify(d, null, 1));
    for (const k of Object.keys(d)) { expect(d[k].n).toBeGreaterThan(1000); expect(d[k].runs, k).toEqual([]); }
  }, 300_000);
});
