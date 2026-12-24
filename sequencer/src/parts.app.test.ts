// @vitest-environment happy-dom
// Part cues (R30-7): "the side light 3 s slower" as a cue that starts with the one before it (wait 0),
// with a fade and delay of its own. One GO runs both, side by side.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';

afterEach(() => { vi.useRealTimers(); });

async function play() {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await freshApp();
  const { app } = r;
  for (let i = 1; i <= 3; i++) app.show.fixtures.push({ id: 'p' + i, name: 'P' + i, typeId: 'gen-dimmer', mode: '', universe: 0, address: i, x: 0.2 * i, y: 0.2 } as any);
  app.show.cueLists.push({ id: 'Q', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
    { id: 'q0', name: 'Dark', values: { p1: { intensity: 0 }, p2: { intensity: 0 }, p3: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q1', name: 'Sunset', values: { p1: { intensity: 1 }, p2: { intensity: 1 } }, fade: 4, advance: { mode: 'manual' } },
    { id: 'q2', name: 'Night', values: { p3: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
  ] } as any);
  app.currentList = 'Q';
  app.checkpoint();
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 40); i++) { vi.advanceTimersByTime(25); r.tick(); } };
  const out = () => { run(0.025); const last = [...r.sent].reverse().find((x) => x.uni === 0); return last ? last.data.slice(0, 3) : []; };
  const go = () => { app.lastGo = { id: '', at: -1e9 }; app.go('Q'); };
  const list = () => app.show.cueLists.find((l: any) => l.id === 'Q');
  return { ...r, run, out, go, list };
}

describe('R30-7 Make a part cue', () => {
  it('the side light moves into a part with its own fade and delay; one GO runs both side by side', async () => {
    const { app, run, out, go, list } = await play();
    app.selected = ['p2'];
    const r = app.makePart('Q', 'q1', 1, 1);
    expect(r.ok).toBe(true);
    expect(r.said).toBe('Part cue 2.5 made: 1 light with a 1 s fade after 1 s, started by "Sunset" (it goes on at once)');
    const [q0, q1, part, q2] = list().cues;
    expect([q0.id, q1.id, q2.id]).toEqual(['q0', 'q1', 'q2']);
    expect(q1.values).toEqual({ p1: { intensity: 1 } });
    expect(q1.advance).toEqual({ mode: 'wait', time: 0 });
    expect(part).toMatchObject({ name: 'Sunset (part)', values: { p2: { intensity: 1 } }, fade: 1, delay: 1, advance: { mode: 'manual' } });
    go(); run(0.2);
    expect(out()).toEqual([0, 0, 0]);
    go();                                                      // Sunset: P1 over 4 s, the part's P2 1 s after, over 1 s
    run(1);
    const a = out();
    expect(a[0]).toBeGreaterThan(40); expect(a[0]).toBeLessThan(90);
    expect(a[1]).toBe(0);
    run(0.5);
    const b = out();
    expect(b[1]).toBeGreaterThan(90); expect(b[1]).toBeLessThan(170);
    expect(b[0]).toBeGreaterThan(a[0]);                       // (still fading: the part didn't stop it)
    run(1);
    expect(out()[1]).toBe(255);
    expect(out()[0]).toBeLessThan(255);
    run(2);
    expect(out()).toEqual([255, 255, 0]);
    expect(app.engine.status('Q').cue).toBe(part.id);         // (it waits on the part for the next GO)
    go(); run(0.2);
    expect(out()).toEqual([255, 255, 255]);
  });
  it('asks for lights the cue sets, and not all of them', async () => {
    const { app, list } = await play();
    app.selected = ['p3'];
    expect(app.makePart('Q', 'q1', 2).said).toBe('Select the lights for the part first: lights "Sunset" sets (2)');
    app.selected = ['p1', 'p2'];
    expect(app.makePart('Q', 'q1', 2).said).toBe('That\'s every light in "Sunset": select only the ones for the part');
    expect(list().cues.length).toBe(3);
  });
  it('one Undo takes it back', async () => {
    const { app, list } = await play();
    app.selected = ['p2'];
    app.makePart('Q', 'q1', 2);
    expect(list().cues.length).toBe(4);
    app.undo();
    expect(list().cues.length).toBe(3);
    expect(list().cues[1].values).toEqual({ p1: { intensity: 1 }, p2: { intensity: 1 } });
    expect(list().cues[1].advance).toEqual({ mode: 'manual' });
  });
  it('made on the cue on stage: nothing changes on stage', async () => {
    const { app, run, out, go } = await play();
    go(); run(0.1); go(); run(5);
    expect(out()).toEqual([255, 255, 0]);
    app.selected = ['p2'];
    app.makePart('Q', 'q1', 3);
    for (let i = 0; i < 10; i++) expect(out()).toEqual([255, 255, 0]);
  });
});
