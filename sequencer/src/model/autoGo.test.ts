import { describe, expect, it } from 'vitest';
import { autoCount, autoNext } from './autoGo';
import type { CueList } from './types';
const list = (...auto: boolean[]) => ({ id: 'l', name: 'L', end: 'stop', cues: auto.map((a, i) => ({ id: `${i}`, name: `${i}`, values: {}, fade: 0, advance: { mode: 'manual' }, ...(a ? {} : { auto: false }) })) }) as CueList;

describe('the looks Auto GO goes through', () => {
  it('in turn and round again, the ones left out skipped', () => {
    const l = list(true, false, true, false);
    expect(autoNext(l, -1)).toBe(0); expect(autoNext(l, 0)).toBe(2); expect(autoNext(l, 2)).toBe(0);
    expect(autoNext(l, 1)).toBe(2); expect(autoNext(l, 3)).toBe(0); expect(autoCount(l)).toBe(2);
  });
  it('nowhere to go: one ticked and on, or none', () => {
    expect(autoNext(list(false, true), 1)).toBe(-1); expect(autoNext(list(false, true), 0)).toBe(1);
    expect(autoNext(list(false, false), 0)).toBe(-1); expect(autoNext(list(), -1)).toBe(-1);
  });
});
