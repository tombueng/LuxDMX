// R44-1 (SAFETY): a channel's span follows the named ranges it came from. The Lixada's "Dimmer /
// Strobe" (8-134 dimmer, 135-239 strobe) put right by hand to "8-127 dimmer, 128-255 strobe": full
// sent 134, inside the new strobe range, every look at full strobed.
import { describe, expect, it } from 'vitest';
import { respan, withSpans } from './library';
import type { Channel, FixtureType } from './types';

const lixada = (): Channel => ({ name: 'Dimmer / Strobe', attr: 'intensity', span: [8, 134], ranges: [
  { from: 0, to: 7, label: 'Closed', kind: 'closed' }, { from: 8, to: 134, label: 'Intensity', kind: 'other' },
  { from: 135, to: 239, label: 'Strobe slow..fast', kind: 'strobe' }, { from: 240, to: 255, label: 'Open', kind: 'open' }] });
const type = (c: Channel): FixtureType => ({ id: 'u', manufacturer: 'x', model: 'y', source: 'user', modes: [{ name: 'm', channels: [c] }] });

describe('the span follows the ranges (R44-1)', () => {
  it('ranges edited: the span is worked out again, full never lands in the strobe', () => {
    const was = lixada(), c = lixada();
    c.ranges = [{ from: 0, to: 7, label: 'Closed', kind: 'closed' }, { from: 8, to: 127, label: 'Intensity', kind: 'other' }, { from: 128, to: 255, label: 'Strobe slow..fast', kind: 'strobe' }];
    respan(c, was);
    expect(c.span).toEqual([8, 127]);
  });
  it('through withSpans, as Save does, with the type it was made from', () => {
    const before = type(lixada()), t = type(lixada());
    t.modes[0].channels[0].ranges![1].to = 99; t.modes[0].channels[0].ranges![2].from = 100;
    withSpans(t, before);
    expect(t.modes[0].channels[0].span).toEqual([8, 99]);
  });
  it('all ranges taken away: a span that came from them goes too', () => {
    const was = lixada(), c = lixada();
    delete c.ranges;
    respan(c, was);
    expect(c.span).toBeUndefined();
  });
  it('ranges that no longer name a dimmer part but reach into a strobe: the span goes (never into the strobe)', () => {
    const was = lixada(), c = lixada();
    c.ranges = [{ from: 0, to: 99, label: 'Level', kind: 'other' }, { from: 100, to: 255, label: 'Strobe', kind: 'strobe' }];
    respan(c, was);
    // ("Level" names the dimmer part: 0..99)
    expect(c.span).toEqual([0, 99]);
    const d = lixada();
    d.ranges = [{ from: 0, to: 99, label: 'Something', kind: 'other' }, { from: 100, to: 255, label: 'Flash', kind: 'strobe' }];
    respan(d, was);
    expect(d.span).toBeUndefined();
  });
  it('ranges as they were (a name changed): the span stays as it was', () => {
    const was = lixada(), c = lixada();
    c.name = 'Dim';
    respan(c, was);
    expect(c.span).toEqual([8, 134]);
  });
  it('a span set on purpose (not from the ranges) stays when an unrelated range changes, unless a strobe comes into it', () => {
    const was: Channel = { name: 'Iris', attr: 'iris', span: [0, 191], ranges: [{ from: 0, to: 191, label: 'Open..closed', kind: 'other' }, { from: 192, to: 255, label: 'Pulse', kind: 'other' }] };
    const c: Channel = JSON.parse(JSON.stringify(was));
    c.ranges![1].label = 'Pulse fast';
    respan(c, was);
    expect(c.span).toEqual([0, 191]);
  });
  it('a new type (nothing before): a span from its ranges, kept unless it reaches into a strobe', () => {
    const c: Channel = { name: 'Dimmer', attr: 'intensity', ranges: [{ from: 0, to: 127, label: 'Dimmer', kind: 'other' }, { from: 128, to: 255, label: 'Strobe', kind: 'strobe' }] };
    respan(c);
    expect(c.span).toEqual([0, 127]);
    const d: Channel = { name: 'Dimmer', attr: 'intensity', span: [8, 134], ranges: [{ from: 0, to: 127, label: 'Dimmer', kind: 'other' }, { from: 128, to: 255, label: 'Strobe', kind: 'strobe' }] };
    respan(d);
    expect(d.span).toEqual([0, 127]);
  });
});
