// Move in black (R22-6): a head that's dark in a cue already moves to where it comes up later, so it
// never swings in while it fades up. Off by default, a pure function of the list (GO, Back, a jump
// and a GO during a fade land on the same look), never a light that's lit.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { markedLook, trackedLook } from './player';
import { markPlan, marksAt, markPart } from './markMoves';
import { emptyShow } from '../model/format';
import type { Cue, CueList, Fixture, Show } from '../model/types';

const fx = (id: string, typeId: string, address: number): Fixture => ({ id, name: id, typeId, mode: '', universe: 0, address, x: 0, y: 0 });
const cue = (id: string, values: Cue['values'], extra: Partial<Cue> = {}): Cue => ({ id, name: id, values, fade: 0, advance: { mode: 'manual' }, ...extra });
const red = { r: 1, g: 0, b: 0 };
// two 8-channel heads (pan 1, tilt 2, dimmer 3, red 4 ...) at 1 and 9, a dimmer at 17
// q1: A dark at pan .2, B up at pan .5 / q2: B fades out over 2 s, the dimmer up / q3: A up at pan .8
// in red, B up at pan .9 (3 s) / q4: only the dimmer changes
function play(extra: Partial<CueList> = {}): CueList {
  return { id: 'P', name: 'Act 1', end: 'stop', play: true, markMoves: true, cues: [
    cue('q1', { A: { intensity: 0, pan: 0.2, tilt: 0.2 }, B: { intensity: 1, pan: 0.5, tilt: 0.5 } }),
    cue('q2', { B: { intensity: 0 }, D: { intensity: 1 } }, { fade: 2 }),
    cue('q3', { A: { intensity: 1, pan: 0.8, color: red }, B: { intensity: 1, pan: 0.9 } }, { fade: 3 }),
    cue('q4', { D: { intensity: 0.5 } }, { fade: 1 }),
  ], ...extra };
}
function rig(lists: CueList[], check = true) {
  const show: Show = { ...emptyShow(), fixtures: [fx('A', 'gen-mover8', 1), fx('B', 'gen-mover8', 9), fx('D', 'gen-dimmer', 17)], cueLists: lists };
  let t = 0;
  const e = new Engine(() => show, () => t);
  const frame = () => [...e.tick().frames.get(0)!.slice(0, 17)];
  const head = (f: number[], at: number) => ({ pan: f[at - 1], tilt: f[at], dim: f[at + 1], red: f[at + 2] });
  // run on to time s, every frame checked: a head never moves (pan, tilt, colour) while it's lit
  const frames: number[][] = [];
  const to = (s: number) => {
    while (t < s - 1e-9) {
      t = Math.round((t + 0.025) * 1000) / 1000;
      const f = frame(), was = frames.at(-1);
      if (was && check) for (const at of [1, 9]) {
        const a = head(was, at), b = head(f, at);
        if (a.dim > 0 && b.dim > 0) expect([b.pan, b.tilt, b.red], `head at ${at} moved while lit at ${t} s`).toEqual([a.pan, a.tilt, a.red]);
      }
      frames.push(f);
    }
    return frames.at(-1)!;
  };
  return { show, e, to, A: (f: number[]) => head(f, 1), B: (f: number[]) => head(f, 9), now: () => t };
}

describe('markedLook (pure)', () => {
  const presets = new Map();
  it('a head dark in a cue carries the position and colour of the cue it comes up in', () => {
    const l = play();
    expect(markedLook(l, 0, presets).A).toMatchObject({ intensity: 0, pan: 0.8, tilt: 0.2, color: red });
    expect(markedLook(l, 1, presets).A).toMatchObject({ pan: 0.8, color: red });
    expect(markedLook(l, 1, presets).B).toMatchObject({ intensity: 0, pan: 0.9 });
    // one that's up isn't touched, nor the cue it comes up in
    expect(markedLook(l, 0, presets).B).toEqual(trackedLook(l, 0, presets).B);
    expect(markedLook(l, 2, presets)).toEqual(trackedLook(l, 2, presets));
    // the levels are never marked
    expect(markedLook(l, 1, presets).D).toEqual(trackedLook(l, 1, presets).D);
  });
  it('off (unset, false, or a list that is no play): exactly the tracked look', () => {
    for (const x of [{ markMoves: undefined }, { markMoves: false }, { play: false }]) {
      const l = play(x);
      for (let i = 0; i < l.cues.length; i++) expect(markedLook(l, i, presets)).toEqual(trackedLook(l, i, presets));
      expect(markPlan(l, presets).every((m) => !Object.keys(m).length)).toBe(true);
    }
  });
  it('the plan for the cards says the same as each cue on its own: which lights, for which cue', () => {
    const l = play(), plan = markPlan(l, presets);
    expect(Object.fromEntries(Object.entries(plan[0]).map(([id, m]) => [id, m.cue]))).toEqual({ A: 2 });
    expect(Object.fromEntries(Object.entries(plan[1]).map(([id, m]) => [id, m.cue]))).toEqual({ A: 2, B: 2 });
    expect(plan[2]).toEqual({}); expect(plan[3]).toEqual({});
    for (let i = 0; i < l.cues.length; i++) expect(plan[i]).toEqual(marksAt(l, i, presets, trackedLook(l, i, presets)));
  });
  it('a light under one of the cue\'s effects, a winch, raw channels and a light that never comes up are left alone', () => {
    const l = play();
    l.cues[1].effects = ['e1'];
    expect(marksAt(l, 1, presets, trackedLook(l, 1, presets), (e) => (e === 'e1' ? ['B'] : [])).B).toBeUndefined();
    expect(markPart({ intensity: 0 }, { intensity: 1, hoist: 0.7, raw: { 3: 255 }, strobe: 0.5, fog: 1, pan: 0.3 })).toEqual({ pan: 0.3 });
    l.cues[2].values.A = { intensity: 0, pan: 0.8 };       // A never comes up now
    expect(markedLook(l, 0, presets).A.pan).toBe(0.2);
  });
  it('a light that comes up later than the next cue: every dark cue before it carries it', () => {
    const l = play();
    l.cues.splice(2, 0, cue('q2.5', { D: { intensity: 0.7 } }));
    expect(markedLook(l, 0, presets).A.pan).toBe(0.8);
    expect(markedLook(l, 2, presets).A.pan).toBe(0.8);
    expect(markedLook(l, 2, presets).A.intensity).toBe(0);
  });
});

describe('playback', () => {
  it('straight through: the dark head moves at once, the one fading out only once it is out (and a second later), both come up in place', () => {
    const r = rig([play()]);
    r.to(0.5);
    r.e.go('P');
    let f = r.to(0.6);
    expect(r.A(f)).toMatchObject({ dim: 0, pan: 204, red: 255 });      // dark: already where q3 has it
    expect(r.B(f)).toMatchObject({ dim: 255, pan: 128 });
    r.to(2);
    r.e.go('P');                                                        // q2: B fades out over 2 s
    f = r.to(3); expect(r.B(f).pan).toBe(128); expect(r.B(f).dim).toBeGreaterThan(0);
    f = r.to(4.9); expect(r.B(f)).toMatchObject({ dim: 0, pan: 128 }); // out, the mark delay not over yet
    f = r.to(5.5);                                                       // 2 s fade + 1 s, then the fade's 2 s
    expect(r.B(f).dim).toBe(0); expect(r.B(f).pan).toBeGreaterThan(128); expect(r.B(f).pan).toBeLessThan(230);
    f = r.to(7.5); expect(r.B(f)).toMatchObject({ dim: 0, pan: 230 });
    r.e.go('P');                                                        // q3: both come up, no move (checked every frame)
    f = r.to(11);
    expect(r.A(f)).toMatchObject({ dim: 255, pan: 204, red: 255 });
    expect(r.B(f)).toMatchObject({ dim: 255, pan: 230 });
  });

  it('GO, a jump, Back and a GO in the middle of a fade all land on the same look as playing straight through', () => {
    const settled: number[][] = [];
    { const r = rig([play()]); r.e.go('P'); r.to(2); r.e.go('P'); settled[1] = r.to(9); r.e.go('P'); settled[2] = r.to(14); }
    // a jump straight to q2
    { const r = rig([play()]); r.e.jumpTo('P', 1); expect(r.to(8)).toEqual(settled[1]); }
    // a jump at 0 (a reload of a cue that was there already)
    { const r = rig([play()]); r.e.jumpTo('P', 1, 0); expect(r.to(2)).toEqual(settled[1]); }
    // Back from q3
    { const r = rig([play()]); r.e.jumpTo('P', 2); r.to(4); r.e.back('P'); expect(r.to(12)).toEqual(settled[1]); }
    // GO, GO, GO in quick succession (the second and third in the middle of fades: B is still lit when
    // q3 takes it on to its new place, as without move in black, so no frame check here)
    { const r = rig([play()], false); r.e.go('P'); r.to(0.4); r.e.go('P'); r.to(1); r.e.go('P'); expect(r.to(8)).toEqual(settled[2]); }
    // GO into q2 and on into q3 while B is still fading out (before its mark): it comes up in place
    { const r = rig([play()], false); r.e.go('P'); r.to(1); r.e.go('P'); r.to(2); r.e.go('P'); expect(r.to(8)).toEqual(settled[2]); }
  });

  it('a head another list lights at the GO is not moved; the list says who lights it', () => {
    const house: CueList = { id: 'H', name: 'House lights', end: 'stop', cues: [cue('h1', { A: { intensity: 0.5, pan: 0.2, tilt: 0.2 } })] };
    const r = rig([play(), house]);
    r.e.go('H'); r.to(0.5);
    r.e.go('P');
    const f = r.to(2);
    expect(r.A(f).pan).toBe(51);                                         // still at q1's 0.2
    const p = (r.e as unknown as { players: Map<string, { markHeld: Record<string, string>; markedIds(): string[] }> }).players.get('P')!;
    expect(p.markHeld).toEqual({ A: 'House lights' });
    expect(p.markedIds()).not.toContain('A');
  });

  it('switched on in the middle of a cue: the same check, a head another list lights stays put', () => {
    const house: CueList = { id: 'H', name: 'House lights', end: 'stop', cues: [cue('h1', { A: { intensity: 0.5, pan: 0.2, tilt: 0.2 } })] };
    const l = play({ markMoves: undefined }), r = rig([l, house]);
    r.e.go('H'); r.to(0.5); r.e.go('P'); r.to(1);
    l.markMoves = true; r.e.refresh('P');
    expect(r.A(r.to(3)).pan).toBe(51);
    expect(r.e.markHeld('P')).toEqual({ A: 'House lights' });
    // House lights let go, the next GO: now it's dark, q2 moves it at once (over q2's 2 s)
    r.e.stop('H'); r.to(3.5); r.e.go('P');
    expect(r.A(r.to(4)).pan).toBeGreaterThan(51);
    expect(r.A(r.to(5.6)).pan).toBe(204);
    expect(r.e.markHeld('P')).toEqual({});
  });

  it('off: the same list without markMoves plays as tracked, the dark head waits and swings in with the fade', () => {
    const r = rig([play({ markMoves: undefined })]);
    r.e.go('P'); let f = r.to(1);
    expect(r.A(f).pan).toBe(51);
    r.e.go('P'); r.to(5); r.e.go('P');
    f = r.to(6);                                                          // q3 lights it where it is: no move in black
    expect(r.A(f).pan).toBe(204);
  });

  it('an edit to the cue a head comes up in moves it again in the dark (the cue on stage is refreshed)', () => {
    const l = play(), r = rig([l]);
    r.e.go('P'); r.to(1);
    l.cues[2].values.A = { intensity: 1, pan: 0.6, color: red };
    r.e.refresh('P');
    expect(r.A(r.to(1.5))).toMatchObject({ dim: 0, pan: 153 });
  });

  it('Record never takes a marked position: the settled look of a marked head is its own cue\'s', () => {
    const r = rig([play()]);
    r.e.go('P'); r.to(1);
    expect(r.A(r.to(1)).pan).toBe(204);
    expect(r.e.settled(['A']).A.pan).toBeCloseTo(0.2, 5);
  });
});
