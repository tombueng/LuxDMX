// @vitest-environment happy-dom
// What three more people ran into (review 6): the school play on show night, a light nobody knows.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { gentle } from './model/typeCheck';
import type { Channel } from './model/types';

describe('show night', () => {
  it('with no list chosen for GO, a list run as a play comes before the moods made for the room', async () => {
    const { app } = await freshApp(), { emptyShow } = await import('./model/format');
    const s = emptyShow('S');
    s.cueLists = [{ id: 'looks', name: 'Looks', cues: [{ id: 'a', name: 'A', values: {}, fade: 0, advance: { mode: 'manual' } }], end: 'stop' },
      { id: 'play', name: 'Play', play: true, cues: [{ id: 'b', name: 'B', values: {}, fade: 0, advance: { mode: 'manual' } }], end: 'stop' }] as never;
    app.replaceShow(s);
    app.goList = '';
    expect(app.liveList?.id).toBe('play');
    app.chooseLiveList('looks');
    expect(app.liveList?.id).toBe('looks');
  });
});

describe('a light nobody knows', () => {
  const ch = (attr: Channel['attr'], p: Partial<Channel> = {}): Channel => ({ name: attr, attr, ...p });
  it('is tried gently: light at 40 %, a channel not known yet too, a strobe slow; pan and the fine byte as they are', () => {
    const chs = [ch('intensity'), ch('red'), ch('strobe'), ch('pan'), ch('pan', { fine: true }), undefined];
    expect(gentle([255, 255, 255, 178, 255, 255], chs, 5)).toEqual([102, 102, 50, 178, 255, 102]);
    expect(gentle([255, 255, 255, 178, 255, 255], chs, 5, true)).toEqual([255, 255, 255, 178, 255, 255]);
  });
});

describe('Tap', () => {
  it('one tap handled late or early leaves the tempo where it is; a pause starts afresh', async () => {
    const { app } = await freshApp();
    let t = 100; const at = [0, 0.474, 3.475, 3.949, 4.807, 5.277, 5.748, 6.219];   // (one 3 s late, one 860 ms)
    for (const x of at) app.tap(t + x);
    expect(app.show.settings.bpm).toBeGreaterThanOrEqual(126); expect(app.show.settings.bpm).toBeLessThanOrEqual(129);
    t = 200; for (let i = 0; i < 8; i++) app.tap(t + i * 0.46875 + (i === 4 ? 0.39 : 0));
    expect(app.show.settings.bpm).toBe(128);
    t = 300; for (let i = 0; i < 4; i++) app.tap(t + i * 0.6);
    expect(app.show.settings.bpm).toBe(100);
  });
});
