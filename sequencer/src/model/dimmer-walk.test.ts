// R44-2 (SAFETY): the channel wizard's dimmer walk. Gentle mode put the dimmer at 40 % (102 at the
// top), so the strobe half of a "0-127 dimmer, 128-255 strobe" channel was never seen and the type
// was saved as a plain dimmer. Now the dimmer gets one walk over its whole range at its real value
// (the colours stay gentle), and what was found on the way is kept as ranges.
import { describe, expect, it } from 'vitest';
import { DIM_START, dimWalked, gentle, plainDimmer, startRange } from './typeCheck';
import { rangeSpan } from './library';
import type { Channel } from './types';

const chs: Channel[] = [{ name: 'Dimmer', attr: 'intensity' }, { name: 'Red', attr: 'red' }, { name: 'Green', attr: 'green' }];
describe('the dimmer walk (R44-2)', () => {
  it('gentle: the dimmer at 40 % unless it is the one walked, the colours gentle either way', () => {
    expect(gentle([255, 255, 255], chs, 0)).toEqual([102, 102, 102]);
    expect(gentle([255, 255, 255], chs, 0, false, 0)).toEqual([255, 102, 102]);
    expect(gentle([200, 255, 255], chs, 0, true, 0)).toEqual([200, 255, 255]);
  });
  it('a dimmer is walked (not its fine channel, not a cell\'s)', () => {
    expect(dimWalked({ name: 'D', attr: 'intensity' })).toBe(true);
    expect(dimWalked({ name: 'D', attr: 'intensity', fine: true })).toBe(false);
    expect(dimWalked({ name: 'D', attr: 'intensity', cell: 2 })).toBe(false);
  });
  it('nothing found on the way: a plain dimmer; "flashing starts at 128": a dimmer part and a strobe, the span is the dimmer part', () => {
    expect(plainDimmer(DIM_START)).toBe(true);
    const rs = startRange(DIM_START, 128, { kind: 'strobe', label: 'Strobe' });
    expect(rs).toEqual([{ from: 0, to: 127, label: 'Dimmer', kind: 'other' }, { from: 128, to: 255, label: 'Strobe', kind: 'strobe' }]);
    expect(plainDimmer(rs)).toBe(false);
    expect(rangeSpan({ name: 'Dimmer', attr: 'intensity', ranges: rs })).toEqual([0, 127]);
    // the Lixada's: 0-7 dark, 8-134 dims, 135-239 flashes, 240-255 full
    let lx = startRange(DIM_START, 8, { kind: 'other', label: 'Dimmer' });
    lx = [{ ...lx[0], kind: 'closed', label: 'Closed' }, lx[1]];
    lx = startRange(lx, 135, { kind: 'strobe', label: 'Strobe' });
    lx = startRange(lx, 240, { kind: 'open', label: 'Open' });
    expect(lx.map((r) => [r.from, r.to, r.kind])).toEqual([[0, 7, 'closed'], [8, 134, 'other'], [135, 239, 'strobe'], [240, 255, 'open']]);
    expect(rangeSpan({ name: 'Dimmer', attr: 'intensity', ranges: lx })).toEqual([8, 134]);
  });
});
