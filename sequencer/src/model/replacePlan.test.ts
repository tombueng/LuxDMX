import { describe, expect, it } from 'vitest';
import { planAddresses } from './replacePlan';

const four = [1, 8, 15, 22].map((a, i) => ({ id: `p${i}`, universe: 0, address: a }));
describe('several lights swapped at once', () => {
  it('the same size or smaller: each keeps its address', () => {
    expect(planAddresses(four, [], 7)).toEqual({ p0: 1, p1: 8, p2: 15, p3: 22 });
  });
  it('bigger: the ones that would run into the next one or a light that stays get the next free run', () => {
    // a head at 29 stays: 10-channel lights don't fit at 1/8/15/22 side by side
    expect(planAddresses(four, [{ universe: 0, address: 29, channels: 16 }], 10)).toEqual({ p0: 1, p1: 11, p2: 45, p3: 55 });
  });
  it('in a row from an address, and -1 for what runs past 512', () => {
    expect(planAddresses(four, [], 10, 100)).toEqual({ p0: 100, p1: 110, p2: 120, p3: 130 });
    expect(planAddresses(four, [], 10, 495)).toEqual({ p0: 495, p1: -1, p2: -1, p3: -1 });
  });
  it('lights not here tonight are not in the way (R57-4): 6 PARs into 8 channels from 1, the 2 absent ones at 25 and 29', () => {
    const six = [1, 5, 9, 13, 17, 21].map((a, i) => ({ id: `p${i}`, universe: 0, address: a }));
    const absent = [25, 29].map((address) => ({ universe: 0, address, channels: 4, absent: true }));
    expect(planAddresses(six, absent, 8, 1)).toEqual({ p0: 1, p1: 9, p2: 17, p3: 25, p4: 33, p5: 41 });
    // (here they'd block: the same lights present)
    expect(planAddresses(six, absent.map((k) => ({ ...k, absent: false })), 8, 1).p3).toBe(-1);
  });
});
