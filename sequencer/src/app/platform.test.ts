// Which device this is, for the texts that differ by it (R42-1, R42-3, R42-9): an iPad asks for the
// desktop site and says "Macintosh", its touch points give it away; Chrome on an iPad is Safari too.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioForPlayback, boxPageIsTab, how, kindOf, HOW, SIDE_BY_SIDE } from './platform';

const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPAD_CHROME = 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.1 Mobile/15E148 Safari/604.1';
const MAC = IPAD;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

afterEach(() => vi.unstubAllGlobals());

describe('kindOf', () => {
  it('an iPad saying Macintosh, with touch: apple; a Mac without touch: desktop', () => {
    expect(kindOf({ userAgent: IPAD, maxTouchPoints: 5 })).toBe('apple');
    expect(kindOf({ userAgent: MAC, maxTouchPoints: 0 })).toBe('desktop');
  });
  it('Chrome on an iPad and an iPhone: apple (Safari underneath)', () => {
    expect(kindOf({ userAgent: IPAD_CHROME, maxTouchPoints: 5 })).toBe('apple');
    expect(kindOf({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe('apple');
  });
  it('Android: android; Windows, with a touch screen or not: desktop', () => {
    expect(kindOf({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe('android');
    expect(kindOf({ userAgent: WIN, maxTouchPoints: 10 })).toBe('desktop');
    expect(kindOf({ userAgent: WIN })).toBe('desktop');
  });
  it('the box page is a tab on a tablet or phone, a window on a computer (R42-1)', () => {
    expect(boxPageIsTab({ userAgent: IPAD, maxTouchPoints: 5 })).toBe(true);
    expect(boxPageIsTab({ userAgent: ANDROID })).toBe(true);
    expect(boxPageIsTab({ userAgent: WIN, maxTouchPoints: 10 })).toBe(false);
  });
});

describe('help per platform (R42-9)', () => {
  it('pop-ups: an iPad gets Settings, Safari; Android the bottom bar; a computer the address bar icon', () => {
    expect(how('popups', { userAgent: IPAD, maxTouchPoints: 5 })).toMatch(/Settings, Apps, Safari.*Block Pop-ups/);
    expect(how('popups', { userAgent: ANDROID })).toMatch(/Always show/);
    expect(how('popups', { userAgent: WIN })).toMatch(/right end of the address bar.*Always allow/);
  });
  it('MIDI on an iPad: no browser has it, and the way round it; never "Chrome and Edge do" there', () => {
    const t = how('midi', { userAgent: IPAD_CHROME, maxTouchPoints: 5 });
    expect(t).toMatch(/no MIDI in any browser/);
    expect(t).toMatch(/computer/);
    expect(t).not.toMatch(/^This browser has no MIDI: Chrome and Edge/);
  });
  it('every topic says something for every kind, with no em dash', () => {
    for (const t of Object.values(HOW)) for (const k of ['apple', 'android', 'desktop'] as const) { expect(t[k].length).toBeGreaterThan(20); expect(t[k]).not.toContain('\u2014'); }
    for (const s of Object.values(SIDE_BY_SIDE)) expect(s).toMatch(/Split/);
  });
  it('R52-8 Android: the box page is a tab of the same Chrome window, so it gets a window of its own first', () => {
    const t = SIDE_BY_SIDE.android;
    expect(t).toMatch(/same Chrome window/);
    expect(t).toMatch(/Move to other window/);
    expect(t.indexOf('window of its own')).toBeLessThan(t.indexOf('Split screen'));
  });
});

describe('audio session (R42-3)', () => {
  it('set to playback where the browser has one; false where it has none', () => {
    const session = { type: 'auto' };
    vi.stubGlobal('navigator', { userAgent: IPAD, audioSession: session });
    expect(audioForPlayback()).toBe(true);
    expect(session.type).toBe('playback');
    vi.stubGlobal('navigator', { userAgent: IPAD });
    expect(audioForPlayback()).toBe(false);
  });
});
