import { describe, expect, it } from 'vitest';
import { partialOf } from './partial';
import { emptyShow } from './format';
import type { Cue, Show } from './types';

const cue = (id: string, on: string[], more: Partial<Cue> = {}): Cue => ({ id, name: id, values: Object.fromEntries(on.map((f) => [f, { intensity: 1 }])), fade: 0, advance: { mode: 'manual' }, ...more });
function show(cues: Cue[], play?: boolean): Show {
  const s = emptyShow();
  s.fixtures = ['a', 'b', 'c', 'fog'].map((id, i) => ({ id, name: id, typeId: 'gen-rgb', mode: '', universe: 0, address: 1 + i * 3, x: 0, y: 0 }));
  s.effects = [{ id: 'e', name: 'e', kind: 'wave', fixtures: ['c'], params: {} }];
  s.cueLists = [{ id: 'l', name: 'l', cues, end: 'stop', ...(play ? { play } : {}) }];
  return s;
}
const lamp = (id: string) => id !== 'fog';
const of = (s: Show) => [...partialOf(s, s.cueLists[0], lamp)].map(([id, p]) => [id, p.has, p.left]);

describe('looks that leave lights out', () => {
  it('says which lights a look leaves; smoke never counts, an effect\'s lights are in it', () => {
    expect(of(show([cue('all', ['a', 'b', 'c', 'fog']), cue('two', ['a', 'b']), cue('fx', ['a', 'b'], { effects: ['e'] })]))).toEqual([['two', 2, ['c']]]);
  });
  it('a light the others only keep dark can\'t stay on', () => {
    const dark = cue('dark', ['a']); dark.values.b = { intensity: 0 };
    expect(of(show([dark, cue('y', ['a'])]))).toEqual([]);
  });
  it('a light no look has, a deleted one, a play, a single look: nothing to say', () => {
    expect(of(show([cue('x', ['a']), cue('y', ['a', 'gone'])]))).toEqual([]);
    expect(of(show([cue('x', ['a']), cue('y', ['a', 'b'])], true))).toEqual([]);
    expect(of(show([cue('x', ['a'])]))).toEqual([]);
  });
});
