// R51-7: the track sheet, a light's level at every cue: set here or tracked, up or down
import { describe, expect, it } from 'vitest';
import { pct, trackFrom, trackSheet } from './trackSheet';
import type { CueList, Resolved } from './types';

const list = { id: 'L', name: 'Play', end: 'stop', cues: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, values: {}, fade: 0, advance: { mode: 'manual' } })) } as unknown as CueList;
list.cues[0].values = { f: { intensity: 0.6 } };
list.cues[2].values = { f: { intensity: 0.3 } };
const looks: Record<string, Resolved>[] = [{ f: { intensity: 0.6 } as Resolved }, { f: { intensity: 0.6 } as Resolved }, { f: { intensity: 0.3 } as Resolved }, { f: { intensity: 0.3 } as Resolved }];

describe('a track sheet', () => {
  it('marks where the light is set and where it only tracks', () => {
    const [t] = trackSheet(list, looks, ['f']);
    expect(t.cells.map((c) => [pct(c.level), c.own, c.move])).toEqual([['60', true, 'up'], ['60', false, ''], ['30', true, 'down'], ['30', false, '']]);
    expect(trackFrom(t, 1)).toEqual({ from: 0, next: 2 });
    expect(trackFrom(t, 3)).toEqual({ from: 2, next: -1 });
  });
  it('a light nothing has set yet has no level', () => {
    const [t] = trackSheet(list, looks, ['g']);
    expect(t.cells.every((c) => c.level === null && !c.own)).toBe(true);
    expect(trackFrom(t, 2)).toEqual({ from: -1, next: -1 });
  });
});
