// A video for a Picture (R39-8): how much of it is kept and at what size and pace, its frame times
// written as runs, and the same frame for the same moment after a round trip through the show.
import { describe, expect, it } from 'vitest';
import { VIDEO, framesTimes, pictureOf, unpackPicture, writeTimes } from './custom';
import { packVideo, videoPlan } from './video';
import { packPicture } from './gif';

describe('what a video keeps', () => {
  it('a small wall: the whole minute at the output\'s rate', () => {
    expect(videoPlan(1920, 1080, 60, { w: 32, h: 16 })).toEqual({ w: 28, h: 16, fps: 40, n: 2400, seconds: 60, cut: false });
  });
  it('the biggest picture: 25 a second, as much as 32 MB of frames hold, and says it is cut', () => {
    const p = videoPlan(1920, 1080, 120);
    expect([p.w, p.h, p.fps]).toEqual([160, 90, 25]);
    expect(p.n * p.w * p.h * 3).toBeLessThanOrEqual(VIDEO.bytes);
    expect(p.seconds).toBeGreaterThan(30);
    expect(p.cut).toBe(true);
  });
  it('longer than a minute: the first minute', () => {
    const p = videoPlan(64, 48, 300, { w: 8, h: 8 });
    expect(p.seconds).toBe(60);
    expect(p.cut).toBe(true);
  });
  it('a short clip: all of it, not cut', () => {
    const p = videoPlan(64, 48, 2.2, { w: 16, h: 16 });
    expect([p.fps, p.n, p.cut]).toEqual([40, 88, false]);
  });
});

describe('frame times as runs (format 1.16.0)', () => {
  it('runs only past 64 frames; read back the same', () => {
    expect(writeTimes([40, 40, 80])).toBe('40,40,80');
    const many = [...Array(1500).fill(40), 80, 80];
    expect(writeTimes(many)).toBe('40*1500,80*2');
    expect(framesTimes('40*1500,80*2')).toEqual(many);
  });
  it('a run past the most frames, or a broken one, is not a picture', () => {
    expect(framesTimes(`40*${VIDEO.frames + 1}`)).toBeUndefined();
    expect(framesTimes('40**2')).toBeUndefined();
    expect(framesTimes('40*0')).toBeUndefined();
    const big = packPicture(2, 2, [new Uint8Array(12)], [0]).replace(':0:', `:40*${VIDEO.frames + 1}:`);
    expect(() => unpackPicture(big)).toThrow('not a picture');
  });
  it('more frames than 32 MB unpacked is not a picture (memory stays bounded)', () => {
    const s = `pic1:160x120:${40}*${Math.floor(VIDEO.bytes / (160 * 120 * 3)) + 1}:eJwDAAAAAAE=`;
    expect(() => unpackPicture(s)).toThrow('not a picture');
  });
});

describe('a packed video', () => {
  it('300 frames at 25 a second: 12 s, every second exactly a second, the frame for a moment the same after the round trip', () => {
    const plan = videoPlan(64, 48, 12, { w: 16, h: 12 });
    expect(plan.fps).toBe(40);
    const frames = Array.from({ length: plan.n }, (_, i) => { const f = new Uint8Array(plan.w * plan.h * 3); f.fill(i % 256); return f; });
    const r = packVideo(plan, frames, { w: 64, h: 48 }, 12);
    expect(r.ms).toBe(12_000);
    const pic = pictureOf({ picture: r.packed } as any)!;
    expect(pic.frames.length).toBe(480);
    expect(pic.total).toBe(12_000);
    // 6.01 s in: frame 240 (25 ms each)
    const at = (ms: number) => pic.ends.findIndex((e) => e > ms);
    expect(at(6010)).toBe(240);
    expect(pic.frames[at(6010)][0]).toBe(240);
  });
  it('too much for the show\'s text: fewer frames a second, not a smaller picture than the lights', () => {
    const plan = videoPlan(320, 240, 60, { w: 40, h: 30 });
    // noise packs badly
    const frames = Array.from({ length: plan.n }, () => crypto.getRandomValues(new Uint8Array(plan.w * plan.h * 3)));
    const r = packVideo(plan, frames, { w: 320, h: 240 }, 60);
    expect(r.packed.length).toBeLessThanOrEqual(VIDEO.chars);
    expect([r.w, r.h]).toEqual([plan.w, plan.h]);
    expect(r.fps).toBeLessThan(plan.fps);
    expect(r.seconds).toBeCloseTo(plan.seconds, 0);
  });
});
