// R51-4: a cue's delay and its up and down times, short on the rows and cards, in words for a screen reader
import { describe, expect, it } from 'vitest';
import { fadeSaid, fadeTitle, timeShort } from './cueSaid';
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
  it('as hover help: a sentence, the same on the card and the Live row (R56-2)', () => {
    expect(fadeTitle(cue({}))).toBe('Fade 2 s');
    expect(fadeTitle(cue({ fadeBeats: 4 }))).toBe('Fade 4 beats (at the tempo)');
    expect(fadeTitle(cue({ fade: 0, spread: { delay: 1.5 } }))).toBe('Fade 0 s, the lights one after the other after 0 to 1.5 s');
  });
  it('a delay fanned over the lights (R55-5)', () => {
    expect(timeShort(cue({ spread: { delay: 2 } }))).toBe('0>2 + 2 s');
    expect(timeShort(cue({ delay: 1, spread: { delay: 2 }, fadeOut: 6 }))).toBe('1>3 + 2/6 s');
    expect(fadeSaid(cue({ spread: { delay: 2 } }))).toBe('fade 2 s, the lights one after the other after 0 to 2 s');
  });
});
