import { describe, expect, it } from 'vitest';
import { Moments, type Moment } from './moments';
const m = (cue: string, o: Partial<Moment> = {}): Moment => ({ lists: cue ? [{ list: 'l', cue, exact: false, history: [cue] }] : [], fx: [], programmer: {}, gm: 1, autoGo: 0, blackout: false, ...o });
describe('how the stage was before', () => {
  it('goes back press by press, over the ones that changed nothing', () => {
    const s = new Moments();
    s.push(m('a')); s.push(m('a')); s.push(m('b')); s.push(m('c'));
    expect(s.pop(m('c'))?.lists[0].cue).toBe('b');
    expect(s.pop(m('b'))?.lists[0].cue).toBe('a');
    expect(s.pop(m('a'))).toBeUndefined();
  });
  it('keeps the last twelve', () => {
    const s = new Moments();
    for (let i = 0; i < 20; i++) s.push(m(`${i}`));
    let n = 0; while (s.pop(m('x'))) n++;
    expect(n).toBe(12);
  });
});
