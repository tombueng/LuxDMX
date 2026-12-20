// A jump by hand, Back and a quiet list's follow-on land quietly: no machine fires from them (review 13).
import { describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { emptyShow } from '../model/format';
import type { Cue, CueList, Fixture, Show } from '../model/types';

const fx = (id: string, typeId: string, address: number): Fixture => ({ id, name: id, typeId, mode: '', universe: 0, address, x: 0, y: 0 });
let n = 0;
const cue = (values: Cue['values'], extra: Partial<Cue> = {}): Cue => ({ id: `c${++n}`, name: `c${n}`, values, fade: 0, advance: { mode: 'manual' }, ...extra });
const list = (id: string, cues: Cue[], extra: Partial<CueList> = {}): CueList => ({ id, name: id, cues, end: 'stop', ...extra });
function rig(lists: CueList[]) {
  const show: Show = { ...emptyShow(), fixtures: [fx('p', 'gen-dimmer', 1), fx('fl', 'gen-flame', 10), fx('sp', 'gen-sparks', 11), fx('cf', 'gen-confetti', 12)], cueLists: lists };
  let t = 0;
  const e = new Engine(() => show, () => t);
  const at = (s: number) => { t = s; const f = e.tick().frames.get(0)!; return { p: f[0], fl: f[9], sp: f[10], cf: f[11] }; };
  return { show, e, at };
}

describe('quiet jumps', () => {
  it('Back onto a cue with a flame: engine.back says "no machine fires going back"', () => {
    const L = list('L', [cue({ p: { intensity: 1 }, fl: { flame: 1 } }), cue({ p: { intensity: 0.5 } })]);
    const r = rig([L]);
    r.e.armed = true;
    r.at(0);
    r.e.go('L'); expect(r.at(0.1).fl).toBe(255);         // GO fires it (as it should)
    r.e.go('L'); expect(r.at(10).fl).toBe(0);            // next cue: off
    r.e.back('L');
    expect(r.at(10.1).fl).toBe(0);                        // Back: should stay quiet
  });

  it('a jump by hand (safe) to the finale whose own values hold sparks', () => {
    const L = list('L', [cue({ p: { intensity: 1 } }), cue({ p: { intensity: 0.4 } }), cue({ p: { intensity: 1 }, sp: { sparks: 1 } }, { name: 'Finale' })]);
    const r = rig([L]);
    r.e.armed = true;
    r.at(0); r.e.go('L'); r.at(0.1);
    r.e.jumpTo('L', 2, undefined, 'safe');                // app.jump(): "the cue's states, no confetti or sparks from it"
    expect(r.at(0.2).sp).toBe(0);
  });

  it('a safe jump whose cue starts a mixed list (a wash look plus sparks) fires the sparks', () => {
    const FX = list('FX', [cue({ p: { intensity: 1 }, sp: { sparks: 1 } })]);
    const L = list('L', [cue({ p: { intensity: 0.3 } }), cue({ p: { intensity: 1 } }, { actions: [{ do: 'start', list: 'FX' }] })]);
    const r = rig([L, FX]);
    r.e.armed = true;
    r.at(0); r.e.go('L'); r.at(0.1);
    r.e.jumpTo('L', 1, undefined, 'safe');
    expect(r.at(0.2).sp).toBe(0);
  });

  it('a list the timeline jumped onto (quiet) follows on into a cue that starts the confetti list', () => {
    const S = list('S', [cue({ cf: { confetti: 1 } })]);
    const A = list('A', [cue({ p: { intensity: 1 } }, { advance: { mode: 'wait', time: 1 } }), cue({ p: { intensity: 0.8 } }, { actions: [{ do: 'start', list: 'S' }] })]);
    const r = rig([A, S]);
    r.e.armed = true;
    r.at(0);
    r.e.jumpQuiet('A', 0, 0, false);
    r.at(0.5);
    r.at(1.2);                                            // A follows on by itself, still quiet (tick keeps `jumped`)
    expect(r.e.jumped.has('A')).toBe(true);
    expect(r.at(1.3).cf).toBe(0);                         // but the list its cue starts isn't: confetti
  });
});
