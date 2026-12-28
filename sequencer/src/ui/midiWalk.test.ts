import { describe, expect, it } from 'vitest';
import { answers, learnable, newSeen, nextStep, see } from './midiWalk';
import type { Widget } from '../model/types';

const cue: Widget = { id: 'c', type: 'cue', list: 'l', cue: '1' }, fader: Widget = { id: 'f', type: 'fader', target: 'grand' };
describe('learning a whole page', () => {
  it('headings and cue lists are passed over', () => {
    expect(learnable([{ id: 'h', type: 'label' } as Widget, cue, { id: 'q', type: 'cuelist', list: 'l' } as Widget, fader]).map((w) => w.id)).toEqual(['c', 'f']);
  });
  it('a pad for a button, a knob for a fader; a pad on a fader says why not', () => {
    expect(answers(cue, { kind: 'note', ch: 1, num: 36, value: 0.2 }, []).ok).toBe(true);
    expect(answers(fader, { kind: 'cc', ch: 1, num: 7, value: 0.1 }, []).ok).toBe(true);
    expect(answers(fader, { kind: 'note', ch: 1, num: 36, value: 1 }, [])).toEqual({ ok: false, why: expect.stringContaining('fader or a knob') });
  });
  it('the knob still turning and the pad hit twice never answer the next one', () => {
    expect(answers(fader, { kind: 'cc', ch: 1, num: 7, value: 0.5 }, [{ kind: 'cc', ch: 1, num: 7 }]).ok).toBe(false);
    expect(answers(cue, { kind: 'note', ch: 1, num: 36, value: 1 }, [{ kind: 'note', ch: 1, num: 36 }]).ok).toBe(false);
  });
  it('a button on a controller button (CC): pressed, not let go', () => {
    expect(answers(cue, { kind: 'cc', ch: 1, num: 20, value: 0 }, []).ok).toBe(false);
    expect(answers(cue, { kind: 'cc', ch: 1, num: 20, value: 1 }, []).ok).toBe(true);
  });
});

// R45-5: a knob brushed while reaching for a pad isn't learned; a knob never answers a pad
describe('a small controller, learned (R45-5)', () => {
  const cc = (num: number, value: number) => ({ kind: 'cc' as const, ch: 1, num, value });
  it('a fader is learned once its knob really moved, not from a nudge', () => {
    const s = newSeen(), m1 = cc(7, 0.5), m2 = cc(7, 0.52);
    see(s, m1); expect(answers(fader, m1, [], s)).toEqual({ ok: false, why: expect.stringContaining('Turn it') });
    see(s, m2); expect(answers(fader, m2, [], s).ok).toBe(false);
    const m3 = cc(7, 0.7); see(s, m3); expect(answers(fader, m3, [], s).ok).toBe(true);
    // (the next step counts the move anew)
    nextStep(s); const m4 = cc(8, 0.3); see(s, m4); expect(answers(fader, m4, [], s).ok).toBe(false);
  });
  it('a knob turned is no pad; a CC button (all or nothing) still is', () => {
    const s = newSeen(), k = cc(9, 0.6);
    see(s, k);
    const full = cc(9, 1); see(s, full);
    expect(answers(cue, full, [], s)).toEqual({ ok: false, why: expect.stringContaining("That's a knob") });
    const b = cc(20, 1); see(s, b);
    expect(answers(cue, b, [], s).ok).toBe(true);
  });
});
