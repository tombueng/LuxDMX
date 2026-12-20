// Review 13: hand-written show files: cue actions, timeline moments and timetable entries are mended.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine/engine';
import { parseShow } from './model/format';

const file = (actions: unknown[], items?: unknown[]) => JSON.stringify({
  format: 'luxdmx-show', formatVersion: '1.2.0', minReaderVersion: '1.0.0', requiredFeatures: [],
  fixtures: [{ id: 'p', name: 'P', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }],
  cueLists: [
    { id: 'A', name: 'Show', end: 'stop', cues: [{ id: 'a1', name: 'House up', fade: 0, advance: { mode: 'manual' }, values: {}, actions }] },
    { id: 'B', name: 'House', end: 'stop', cues: [{ id: 'b1', name: 'Full', fade: 0, advance: { mode: 'manual' }, values: { p: { intensity: 1 } } }] },
  ],
  ...(items ? { timeline: { duration: 60, bpm: 120, items } } : {}),
});
function run(text: string) {
  const notes: string[] = [];
  const show = parseShow(text, notes);
  let t = 0;
  const e = new Engine(() => show, () => t);
  return { show, e, notes, at: (s: number) => { t = s; return e.tick().frames.get(0)?.[0] ?? 0; } };
}

describe('R13 mend: cue actions', () => {
  it('a goto with fade "slow" (a word where seconds go): the cue\'s own fade plays, the house lights come up', () => {
    const r = run(file([{ do: 'goto', list: 'B', cue: 'b1', fade: 'slow' }]));
    r.e.go('A');
    r.at(0.1);
    expect(r.at(30)).toBe(255);
  });
  it('a goto with fade -3 or a huge number is brought into range', () => {
    const r = run(file([{ do: 'goto', list: 'B', cue: 'b1', fade: 1e12 }]));
    expect(r.show.cueLists[0].cues[0].actions![0]).toMatchObject({ fade: expect.any(Number) });
    expect((r.show.cueLists[0].cues[0].actions![0] as { fade: number }).fade).toBeLessThanOrEqual(3600);
  });
  it('a blackout action with on: "false" doesn\'t switch the blackout on', () => {
    const r = run(file([{ do: 'blackout', on: 'false' }, { do: 'start', list: 'B' }]));
    r.e.go('A');
    expect(r.at(0.1)).toBe(255);
  });
  it('the same goto on the timeline: placing the playhead after it lights it', () => {
    const r = run(file([], [{ id: 'i1', at: 1, lane: 'list:B', do: { do: 'goto', list: 'B', cue: 'b1', fade: 'x' } }]));
    r.at(0);
    r.e.locate(10);
    expect(r.at(10.1)).toBe(255);
  });
});
