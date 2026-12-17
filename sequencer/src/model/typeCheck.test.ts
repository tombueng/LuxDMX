import { describe, expect, it } from 'vitest';
import { evenRanges, neverTried, restValues, startFrom, startRange, STARTS, startTypes, tryAt } from './typeCheck';
import type { Channel } from './types';

const ch = (attr: Channel['attr'], p: Partial<Channel> = {}): Channel => ({ name: attr, attr, ...p });
describe('trying a type\'s channels', () => {
  it('every layout to start from is there, as a copy', () => {
    for (const g of STARTS) expect(startTypes(g.ids).length).toBe(g.ids.length);
    const a = startFrom('gen-drgb')!; a.channels[0].name = 'x';
    expect(startFrom('gen-drgb')!.channels[0].name).not.toBe('x');
  });
  it('there is light to see a channel by: dimmer up, white on, the shutter open; a colour alone', () => {
    const t = [ch('pan'), ch('pan', { fine: true }), ch('intensity'), ch('shutter', { ranges: [{ from: 0, to: 9, label: 'Closed', kind: 'closed' }, { from: 10, to: 19, label: 'Open', kind: 'open' }] }), ch('red'), ch('white'), ch('gobo'), ch('control', { default: 0 })];
    expect(restValues(t, 6)).toEqual([128, 0, 255, 15, 255, 255, 0, 0]);
    expect(restValues(t, 4)).toEqual([128, 0, 255, 15, 0, 0, 0, 0]);
  });
  it('machines, smoke and winches get nothing, a mode channel starts at 0', () => {
    for (const a of ['flame', 'confetti', 'sparks', 'co2', 'enable', 'hoist', 'fog', 'haze'] as const) {
      expect(neverTried(a)).toBe(true); expect(tryAt(ch(a, { default: 200 }))).toBe(0);
      expect(restValues([ch(a, { default: 200 }), ch('red')], 1)[0]).toBe(0);
    }
    expect(tryAt(ch('control'))).toBe(0);
  });
  it('a wheel found step by step: each new one ends the one before it', () => {
    const s = { kind: 'slot' as const };
    let r = startRange([], 0, { ...s, label: 'Open' });
    r = startRange(r, 20, { ...s, label: 'B' }); r = startRange(r, 10, { ...s, label: 'A' });
    expect(r.map((x) => [x.from, x.to, x.label])).toEqual([[0, 9, 'Open'], [10, 19, 'A'], [20, 255, 'B']]);
    expect(startRange(r, 10, { ...s, label: 'again' })).toHaveLength(3);
    expect(evenRanges(3, 10, 'Gobo').map((x) => [x.from, x.to, x.label])).toEqual([[0, 9, 'Open'], [10, 19, 'Gobo 1'], [20, 29, 'Gobo 2']]);
    expect(evenRanges(50, 10, 'Gobo').at(-1)!.to).toBeLessThanOrEqual(255);
  });
});
