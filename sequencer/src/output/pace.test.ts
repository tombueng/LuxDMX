import { describe, expect, it } from 'vitest';
import { Pace, PACE_MAX, pixelOnly } from './pace';

describe('pixel universes give way when a box falls behind (review 28)', () => {
  it('a universe is pixel-only when only LED lights play it', () => {
    const lights = [
      { universes: [0], pixel: false },          // the PARs and the house lights
      { universes: [0], pixel: true },           // a pixel bar next to them: keeps their pace
      { universes: [1, 2], pixel: true },        // a strip over two universes
      { universes: [3], pixel: true }, { universes: [3], pixel: false },
    ];
    expect([...pixelOnly(lights)].sort()).toEqual([1, 2]);
    // a box's own pixel port: its universe goes to the pixels only
    expect([...pixelOnly(lights, [0, 9])].sort()).toEqual([0, 1, 2, 9]);
  });
  it('halves on replaced frames, steps back up after calm, and waits longer after a see-saw', () => {
    const p = new Pace();
    p.said(800, 0);
    expect(p.every).toBe(1);
    p.said(300, 2);                              // (a couple replaced: not behind)
    expect(p.every).toBe(1);
    p.said(300, 80); expect(p.every).toBe(2);
    p.said(300, 80); expect(p.every).toBe(4);
    for (let i = 0; i < 4; i++) p.said(300, 80);
    expect(p.every).toBe(PACE_MAX);              // (once a second: 1, 2, 4, 8, 16, 32, 40)
    const calm = (n: number) => { for (let i = 0; i < n; i++) p.said(900, 0); };
    calm(2); expect(p.every).toBe(PACE_MAX);
    calm(1); expect(p.every).toBe(PACE_MAX / 2);
    p.said(300, 80);                             // (the step up was too much)
    expect(p.every).toBe(PACE_MAX);
    calm(3); expect(p.every).toBe(PACE_MAX);     // now it waits 6
    calm(3); expect(p.every).toBe(PACE_MAX / 2);
    calm(6); expect(p.every).toBe(PACE_MAX / 4);
    p.reset(); expect(p.every).toBe(1);
  });
  it('a few frames replaced out of many is jitter, not falling behind', () => {
    const p = new Pace();
    p.said(60, 5, 40, 16);                       // (5 of 65 given: under a tenth)
    expect(p.every).toBe(1);
    p.said(60, 30, 40, 16);
    expect(p.every).toBe(PACE_MAX);
    // in between (7 of 67): it stays where it is, however long
    for (let i = 0; i < 20; i++) p.said(60, 7, 40, 16);
    expect(p.every).toBe(PACE_MAX);
    for (let i = 0; i < 3; i++) p.said(60, 2, 40, 16);
    expect(p.every).toBe(PACE_MAX / 2);
  });
  it('behind: the pixel universes go as often as what the box managed leaves room for', () => {
    const p = new Pace();
    // 16 pixel universes, the box sent 500 of the 720 a second, 80 of them plain: room for 345, every 2nd
    p.said(500, 200, 80, 16);
    expect(p.every).toBe(2);
    // a starved window: 60 a second, 40 of them plain: once a second (every 40th)
    p.reset(); p.said(60, 50, 40, 16);
    expect(p.every).toBe(PACE_MAX);
    // still behind at what should fit: half as often again
    p.reset(); p.said(500, 200, 80, 16); p.said(500, 100, 80, 16);
    expect(p.every).toBe(4);
  });
  it('every pixel universe goes once in n frames, spread over the frames', () => {
    const p = new Pace();
    p.said(0, 9); p.said(0, 9);                  // every 4th
    const per = new Map<number, number>(), onFrame = new Map<number, number>();
    for (let f = 0; f < 40; f++) for (let i = 0; i < 8; i++) if (p.lets(f, i)) { per.set(i, (per.get(i) ?? 0) + 1); onFrame.set(f, (onFrame.get(f) ?? 0) + 1); }
    expect([...per.values()]).toEqual(Array(8).fill(10));
    expect(new Set(onFrame.values())).toEqual(new Set([2]));
  });
});
