// R51-4: a cue's delay and its up and down times, short on the rows and cards, in words for a screen reader
import { describe, expect, it } from 'vitest';
import { fadeSaid, timeShort } from './cueSaid';
import type { Cue } from './types';

const cue = (more: Partial<Cue>): Cue => ({ id: 'c', name: 'C', values: {}, fade: 2, advance: { mode: 'manual' }, ...more } as Cue);

describe('a cue\'s times', () => {
  it('short', () => {
    expect(timeShort(cue({}))).toBe('2 s');
    expect(timeShort(cue({ fadeOut: 6 }))).toBe('2/6 s');
    expect(timeShort(cue({ fadeOut: 2 }))).toBe('2 s');
    expect(timeShort(cue({ fadeOut: 6, delay: 1 }))).toBe('1 + 2/6 s');
    expect(timeShort(cue({ fadeBeats: 4 }))).toBe('4 b');
    expect(timeShort(cue({ fadeBeats: 4, delay: 1 }))).toBe('1 s + 4 b');
  });
  it('in words', () => {
    expect(fadeSaid(cue({}))).toBe('fade 2 s');
    expect(fadeSaid(cue({ fadeOut: 6, delay: 1 }))).toBe('fade up 2 s, down 6 s, after a delay of 1 s');
    expect(fadeSaid(cue({ fadeBeats: 4 }))).toBe('fade 4 beats');
  });
});
