import { describe, expect, it } from 'vitest';
import { newNote, slotByName, swapLines, wheelSlot, wheelOnly } from './swapFit';
import { moveOnto } from './portCheck';
import type { Channel } from './types';

const wheel = (labels: string[], attr: Channel['attr'] = 'gobo'): Channel => ({ name: 'Gobo', attr, ranges: [{ from: 0, to: 7, label: 'Open', kind: 'open' }, ...labels.map((label, i) => ({ from: 8 + i * 8, to: 15 + i * 8, label, kind: 'slot' as const }))] });
const A = wheel(['Dots', 'Star', 'Ring', 'Triangle', 'Breakup']), B = wheel(['Star', 'Breakup', 'Dots', 'Cone', 'Flower', 'ring']);

describe('gobos by name (R57-1)', () => {
  it('a slot found on the other wheel by its name, case and spaces folded', () => {
    expect(slotByName(A, B, 0)).toEqual({ x: 0.4, label: 'Dots', found: true, now: 'Dots' });
    expect(slotByName(A, B, 0.5)).toEqual({ x: 1, label: 'Ring', found: true, now: 'ring' });
    expect(slotByName(A, B, 1)).toMatchObject({ x: 0.2, label: 'Breakup', found: true });
  });
  it('none of that name: the value stays, and what it is there now', () => {
    expect(slotByName(A, B, 0.75)).toEqual({ x: 0.75, label: 'Triangle', found: false, now: 'Flower' });
  });
  it('no slots on one side: nothing to do', () => {
    expect(slotByName({ name: 'Gobo', attr: 'gobo' }, B, 0.5)).toBeUndefined();
    expect(slotByName(A, undefined, 0.5)).toBeUndefined();
  });
  it('a macro channel goes by all its ranges', () => {
    const m1: Channel = { name: 'Macro', attr: 'effectMacro', ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 99, label: 'Rainbow' }, { from: 100, to: 255, label: 'Fire' }] };
    const m2: Channel = { name: 'Macro', attr: 'effectMacro', ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 99, label: 'Fire' }, { from: 100, to: 199, label: 'Water' }, { from: 200, to: 255, label: 'Rainbow' }] };
    expect(slotByName(m1, m2, 1)).toMatchObject({ found: true, x: +(1 / 3).toFixed(6) });
  });
});

describe('colours on a wheel', () => {
  const w = (slots: [string, string][]): Channel => ({ name: 'Colour', attr: 'colorWheel', ranges: slots.map(([label, color], i) => ({ from: i * 10, to: i * 10 + 9, label, color, kind: 'slot' as const })) });
  it('the slot a colour lands on, by its label', () => {
    const b = w([['Open', '#ffffff'], ['Red', '#ff0000'], ['UV', '#8000ff'], ['CTO', '#ffb070']]);
    expect(wheelSlot(b, { r: 1, g: 0, b: 1 })).toBe('UV');
    expect(wheelSlot(b, { r: 1, g: 0.5, b: 0 })).toBe('CTO');
    expect(wheelOnly({ name: 'm', channels: [b] })).toBe(true);
    expect(wheelOnly({ name: 'm', channels: [b, { name: 'R', attr: 'red' }] })).toBe(false);
  });
});

describe('the lines a swap says (R57-7)', () => {
  it('gobos, colours, channels by number, positions, effects', () => {
    const n = newNote();
    n.model = 'Other Spot 630';
    n.gobosFound = new Set(['dots', 'star', 'ring', 'breakup']);
    n.gobos.set('Triangle', { now: 'Flower', cues: new Set(['a', 'b']) });
    n.colours.set('Orange', { now: 'CTO', cues: new Set(['a']), gone: true });
    n.rawDropped.set('Lamp', new Set(['c'])); n.rawDropped.set('Macro', new Set(['c', 'd']));
    n.beyond = 1;
    n.effects = { lights: new Set(['s1', 's2']), pct: new Set([17]), model: 'Other Spot 630' };
    expect(swapLines(n, (ids) => ids.join('+')).map((l) => l.text)).toEqual([
      "Gobos: 4 found by name; Triangle isn't on Other Spot 630 (now Flower) (2 cues)",
      'Orange: no slot on Other Spot 630, now CTO (1 cue)',
      '2 channels set by number had no match on Other Spot 630: Lamp and Macro (2 cues)',
      '1 position in the looks is past what the new head can reach: it goes as far as it can',
      'Effects on s1+s2 move by a part of their range: 17 % bigger on Other Spot 630',
    ]);
  });
  it('nothing changed: nothing said', () => { expect(swapLines(newNote())).toEqual([]); });
});

describe('universes no box plays onto ones it does (R57-10)', () => {
  it('each onto the lowest free one it plays, in order', () => {
    expect(moveOnto([6, 5, 5], [0, 1, 2, 3], new Set())).toEqual(new Map([[5, 0], [6, 1]]));
    expect(moveOnto([5, 6], [0, 1, 2, 3], new Set([0]))).toEqual(new Map([[5, 1], [6, 2]]));
    expect(moveOnto([5, 6, 7], [0, 1], new Set())).toBeUndefined();
  });
});
