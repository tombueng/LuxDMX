// @vitest-environment happy-dom
// The playhead on a moment: a strobe or a blinder is on wherever the playhead came from, and stays
// on while it stands there; a flame shows in the pictures and never on the wire; off again a step
// further or back. Pausing in the middle keeps the stage as the song has it there.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from '../app.harness';
import type { TimelineItem } from '../model/timeline';

const goto = (id: string, at: number, cue: string): TimelineItem => ({ id, at, lane: 'list:L', do: { do: 'goto', list: 'L', cue } });
const moment = (id: string, at: number, attr: 'blinder' | 'flame' | 'fog', seconds: number): TimelineItem => ({ id, at, lane: 'special', do: { do: 'burst', attr, seconds } });

async function setup() {
  const h = await freshApp();
  const { app } = h;
  smallShow(app);
  app.show.fixtures.push({ id: 'fl', name: 'Flame', typeId: 'gen-flame', mode: '', universe: 0, address: 10, x: 0.3, y: 0.9 });
  app.show.timeline = { duration: 20, bpm: 120, offset: 0, items: [goto('a', 1, 'c2'), moment('b', 5, 'blinder', 2), moment('c', 10, 'flame', 1), moment('d', 14, 'fog', 2)], levels: { L: [[0, 0.5], [20, 0.5]] } };
  app.show.settings.strobeMax = 1;        // (not about the strobe limit: none, on purpose; 3 a second is every show's default, R45-2)
  app.checkpoint();
  app.armMachines(true);
  const at = (t: number) => { app.timeline.scrub(t); app.timeline.scrubEnd(t); h.tick(2); return h.sent.at(-1)?.data ?? []; };
  return { ...h, at };
}

describe('the playhead on a moment', () => {
  it('a blinder is on from both sides, and goes on while the playhead stands there', async () => {
    const { at, tick, sent } = await setup();
    const look = at(4)[0];
    expect(look).toBe(64);                                   // the cue's half, at the list's level there
    expect(at(6)[0]).toBe(255);                              // from before
    expect(at(8)[0]).toBe(look);
    expect(at(6)[0]).toBe(255);                              // from after
    await new Promise((r) => setTimeout(r, 1200)); tick(2);
    expect(sent.at(-1)!.data[0]).toBe(255);                  // (its last second is over, the playhead isn't)
    expect(at(4)[0]).toBe(look);
  }, 30000);          // (the first one loads the whole app: slow on a busy machine)
  it('a flame and fog show in the pictures, never on the wire, armed or not', async () => {
    const { app, at, sent, tick } = await setup();
    for (const [t, id, ch, attr] of [[10.5, 'fl', 9, 'flame'], [15, 'fg', 2, 'fog']] as const) {
      const n = sent.length;
      for (const from of [0, 19]) { at(from); at(t); tick(3); expect(app.stageNow[id][attr]).toBe(1); }
      expect(Math.max(0, ...sent.slice(n).map((s) => s.data[ch]))).toBe(0);
      at(0); expect(app.stageNow[id]?.[attr] ?? 0).toBe(0);
    }
  });
  it('another song up, or Stop: nothing of it goes on', async () => {
    const { app, at, tick, sent } = await setup();
    at(6); app.timeline.reset(); tick(2);
    expect(sent.at(-1)!.data[0]).toBe(128);                  // (the cue stays, at its list's own level)
  });
});
