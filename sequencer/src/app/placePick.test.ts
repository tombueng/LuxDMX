// R51-1: which kept record a start goes by after the browser was killed, and when it can't be sure
import { describe, expect, it } from 'vitest';
import { cuesStillThere, pickPlace, placeKey, type Kept } from './placePick';

const rec = (at: number, ...lists: [string, number][]): Kept => ({ id: 'show', at, lists: lists.map(([l, i]) => [l, i, 1]) });

describe('picking where the show was', () => {
  it('a reload of the tab goes by its own copy', () => {
    const tab = rec(1000, ['L', 4]);
    expect(pickPlace({ tab, local: rec(900, ['L', 3]), idb: rec(1200, ['L', 4]), durable: true })).toMatchObject({ rec: tab, from: 'tab', cold: false, sure: true });
  });
  it('a tab copy brought back from an old session loses to a clearly newer durable record somewhere else', () => {
    const idb = rec(9000, ['L', 9]);
    expect(pickPlace({ tab: rec(1000, ['L', 4]), idb, durable: true })).toMatchObject({ rec: idb, from: 'durable', cold: true, sure: true });
  });
  it('localStorage lost the last cues (the killed browser): the durable record wins', () => {
    const idb = rec(5000, ['L', 7]);
    expect(pickPlace({ local: rec(2000, ['L', 4]), idb, durable: true })).toMatchObject({ rec: idb, from: 'durable', sure: true });
  });
  it('the same place in both: the newer one (it has the song and the masters of the last seconds)', () => {
    const local = rec(5000, ['L', 7]);
    expect(pickPlace({ local, idb: rec(4000, ['L', 7]), durable: true })).toMatchObject({ rec: local, from: 'local', sure: true });
  });
  it('no durable record, or one older than a different localStorage copy: not sure', () => {
    expect(pickPlace({ local: rec(5000, ['L', 7]), idb: undefined, durable: true })).toMatchObject({ from: 'local', sure: false });
    expect(pickPlace({ local: rec(5000, ['L', 7]), idb: 'failed', durable: true })).toMatchObject({ from: 'local', sure: false });
    expect(pickPlace({ local: rec(5000, ['L', 7]), idb: rec(3000, ['L', 5]), durable: true })).toMatchObject({ from: 'local', sure: false });
  });
  it('only the durable record (localStorage had nothing yet, a crash in the first minute)', () => {
    const idb = rec(5000, ['L', 2]);
    expect(pickPlace({ local: null, idb, durable: true })).toMatchObject({ rec: idb, from: 'durable', sure: true });
  });
  it('a browser without IndexedDB goes by localStorage as before', () => {
    expect(pickPlace({ local: rec(5000, ['L', 7]), durable: false })).toMatchObject({ from: 'local', sure: true });
    expect(pickPlace({ durable: true })).toBeNull();
  });
  it('the key names every list and its cue', () => {
    expect(placeKey([['L', 4, 1], ['H', 0, 1]])).toBe('L:4,H:0');
  });
});

describe('the cues a record names', () => {
  it('found by their ids when they moved, false when one is gone', () => {
    const r = { ...rec(1, ['L', 1]), pc: ['c3'] };
    expect(cuesStillThere(r, () => ['c1', 'c2', 'c3'])).toBe(true);
    expect(r.lists[0][1]).toBe(2);
    expect(cuesStillThere({ ...rec(1, ['L', 1]), pc: ['cX'] }, () => ['c1', 'c2'])).toBe(false);
    expect(cuesStillThere(rec(1, ['L', 5]), () => ['c1', 'c2'])).toBe(false);
    expect(cuesStillThere(rec(1, ['gone', 5]), () => undefined)).toBe(true);
  });
});
