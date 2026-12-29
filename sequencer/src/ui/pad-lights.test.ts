// @vitest-environment happy-dom
// The pads' lights (R49-9): three states and armed, by the controller's own values; a program change
// gets nothing back
import { describe, expect, it } from 'vitest';
import { GENERIC, padKey, padValue, styleFor } from './padLights';

describe('pad lights', () => {
  it('empty, has something, on, armed: generic pads by velocity', () => {
    const s = GENERIC;
    expect(padValue({ on: false, missing: true }, false, s, true)).toBe(0);
    expect(padValue({ on: false, missing: false }, false, s, true)).toBe(16);
    expect(padValue({ on: true, missing: false }, false, s, true)).toBe(127);
    expect([true, false].map((b) => padValue({ on: false, missing: false }, true, s, b))).toEqual([127, 16]);
    expect(padValue({ on: true, missing: true }, true, s, true)).toBe(0);
  });
  it('an APC mini gets its colours (and blinks itself), a Launchpad its palette', () => {
    const apc = styleFor('APC MINI'), lp = styleFor('Launchpad Mini MK3 LPMiniMK3 MIDI'), mk2 = styleFor('APC mini mk2');
    expect([padValue({ on: false, missing: true }, false, apc, true), padValue({ on: false, missing: false }, false, apc, true), padValue({ on: true, missing: false }, false, apc, true), padValue({ on: false, missing: false }, true, apc, false)]).toEqual([0, 5, 1, 2]);
    expect(lp).toBe(mk2);
    expect(new Set([0, 1, 21]).has(padValue({ on: true, missing: false }, false, lp, true))).toBe(true);
    expect(styleFor(undefined)).toBe(GENERIC); expect(styleFor('nanoPAD2')).toBe(GENERIC);
  });
  it('a note lights its note, a CC its CC, a program change nothing', () => {
    expect(padKey({ kind: 'note', ch: 1, num: 36 })).toBe(`${0x90}:36`);
    expect(padKey({ kind: 'cc', ch: 2, num: 7 })).toBe(`${0xb1}:7`);
    expect(padKey({ kind: 'pc', ch: 1, num: 3 })).toBe(null);
  });
});
