// The fixture list's filter (R46-6): a light's place written the ways people write it
import { describe, expect, it } from 'vitest';
import { fixtureMatches, parseFixtureQuery } from './fixtureFilter';

describe('the fixture filter', () => {
  it('reads a place, a universe, a number or text', () => {
    for (const q of ['2.17', '2/17', '2:17', 'u2 17', 'U2 17', 'u2.17', 'u2/17', 'U2 · 17', 'u2·17', ' 2 . 17 '])
      expect(parseFixtureQuery(q), q).toEqual({ kind: 'address', universe: 2, address: 17 });
    expect(parseFixtureQuery('17')).toEqual({ kind: 'address', address: 17 });
    expect(parseFixtureQuery('u2')).toEqual({ kind: 'universe', universe: 2 });
    expect(parseFixtureQuery('U 2')).toEqual({ kind: 'universe', universe: 2 });
    expect(parseFixtureQuery('#17')).toEqual({ kind: 'number', num: 17 });
    expect(parseFixtureQuery('# 5')).toEqual({ kind: 'number', num: 5 });
    expect(parseFixtureQuery('PAR 3')).toEqual({ kind: 'text', text: 'par 3' });
    expect(parseFixtureQuery('  ')).toEqual({ kind: 'all' });
  });
  it('matches a light anywhere in its channels', () => {
    const f = { universe: 2, address: 10, num: 7 }, w = () => 'Spot 1 Moving head Spots';
    const m = (q: string) => fixtureMatches(parseFixtureQuery(q), f, 16, w);
    expect([m('2.10'), m('2.25'), m('2.26'), m('2.9'), m('1.10')]).toEqual([true, true, false, false, false]);
    expect([m('17'), m('u2'), m('u3'), m('#7'), m('#17'), m('spots'), m('wash'), m('')]).toEqual([true, true, false, true, false, true, false, true]);
    // (a light with no number, a light 0 wide)
    expect(fixtureMatches(parseFixtureQuery('#7'), { universe: 0, address: 1 }, 1, w)).toBe(false);
    expect(fixtureMatches(parseFixtureQuery('0.5'), { universe: 0, address: 5 }, 0, w)).toBe(true);
  });
});
