import { describe, expect, it } from 'vitest';
import { answers, learnable } from './midiWalk';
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
