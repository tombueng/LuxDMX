// Review 13: engine output edge cases (strobe limit on raw channels, a flash GO'd for real).
import { describe, expect, it } from 'vitest';
import { Engine } from './engine/engine';
import { emptyShow } from './model/format';
import type { Cue, CueList, Fixture, Show } from './model/types';

const fx = (id: string, typeId: string, address: number): Fixture => ({ id, name: id, typeId, mode: '', universe: 0, address, x: 0, y: 0 });
let n = 0;
const cue = (values: Cue['values'], extra: Partial<Cue> = {}): Cue => ({ id: `c${++n}`, name: `c${n}`, values, fade: 0, advance: { mode: 'manual' }, ...extra });
const list = (id: string, cues: Cue[], extra: Partial<CueList> = {}): CueList => ({ id, name: id, cues, end: 'stop', ...extra });
function rig(fixtures: Fixture[], lists: CueList[]) {
  const show: Show = { ...emptyShow(), fixtures, cueLists: lists };
  let t = 0;
  const e = new Engine(() => show, () => t);
  const at = (s: number) => { t = s; return [...e.tick().frames.get(0)!.slice(0, 8)]; };
  return { show, e, at };
}

describe('R13 engine', () => {
  it('the show\'s strobe limit (photosensitive audience) also holds for a strobe channel set in All channels', () => {
    // gen-strobe: [intensity, strobe rate]
    const L = list('L', [cue({ s: { intensity: 1, raw: { 1: 255 } } })]);
    const r = rig([fx('s', 'gen-strobe', 1)], [L]);
    r.show.settings.strobeMax = 0.2;
    r.e.go('L');
    const [, rate] = r.at(0.1);
    expect(rate).toBeLessThanOrEqual(Math.round(0.2 * 255));
  });

  it('a list GO\'d while its flash button is held keeps playing when the button is let go', () => {
    const L = list('L', [cue({ p: { intensity: 1 } }), cue({ p: { intensity: 0.5 } })]);
    const r = rig([fx('p', 'gen-dimmer', 1)], [L]);
    r.at(0);
    r.e.flash('L', true);                 // a flash tile held
    r.e.go('L');                          // GO on the same list meanwhile (or a cue action starts it)
    expect(r.e.status('L').index).toBe(1);
    r.e.flash('L', false);                // flash let go
    expect(r.e.isOn('L')).toBe(true);     // the list that was GO'd should still be playing
    expect(r.at(0.2)[0]).toBe(128);
  });

  it('a list GO\'d while its flash is held follows on by itself', () => {
    const L = list('L', [cue({ p: { intensity: 1 } }, { advance: { mode: 'wait', time: 1 } }), cue({ p: { intensity: 0.5 } }, { advance: { mode: 'wait', time: 1 } }), cue({ p: { intensity: 0.2 } })]);
    const r = rig([fx('p', 'gen-dimmer', 1)], [L]);
    r.at(0);
    r.e.flash('L', true);
    r.e.go('L');                          // cue 2 of 3, waits 1 s then goes on
    r.at(1.5); r.at(2.5);
    expect(r.e.status('L').index).toBe(2);
  });
});
