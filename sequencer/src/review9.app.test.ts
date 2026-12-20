// @vitest-environment happy-dom
// What review 9 ran into: a theatre volunteer inserting a cue at tech.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

describe('Record in a play', () => {
  it('a card picked that is not on stage: the new cue goes after it, the play stays where it is', async () => {
    const { app } = await freshApp();
    const s = app.show;
    s.fixtures.push({ id: 'a', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    const cues = Array.from({ length: 14 }, (_, i) => ({ id: `c${i + 1}`, name: `Q${i + 1}`, values: { a: { intensity: (i + 1) / 20 } }, fade: 0, advance: { mode: 'manual' }, note: 'standby' }));
    s.cueLists.push({ id: 'P', name: 'The play', end: 'stop', play: true, cues } as never);
    app.goList = 'P'; app.currentList = 'P';
    app.jump('P', 2);                                     // cue 3 on stage
    app.cueSel = ['c12'];                                 // card 12 picked
    app.selected = ['a']; app.set({ intensity: 1 });
    expect(app.record('P')).toBe(true);
    const l = s.cueLists.find((x: { id: string }) => x.id === 'P')!;
    const k = l.cues.findIndex((c: { id: string }) => !/^c\d+$/.test(c.id));
    expect(k).toBe(12);
    expect(l.cues[k].num).toBe(12.5);
    expect(app.engine.status('P').index).toBe(2);
  });
});
