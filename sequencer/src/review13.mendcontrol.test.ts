// Review 13: the same files with good values (controls for review13.mend.test.ts)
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
function run(text: string) { const show = parseShow(text); let t = 0; const e = new Engine(() => show, () => t); return { e, at: (s: number) => { t = s; return e.tick().frames.get(0)?.[0] ?? 0; } }; }
describe('controls', () => {
  it('goto fade 2', () => { const r = run(file([{ do: 'goto', list: 'B', cue: 'b1', fade: 2 }])); r.e.go('A'); r.at(0.1); expect(r.at(30)).toBe(255); });
  it('blackout false', () => { const r = run(file([{ do: 'blackout', on: false }, { do: 'start', list: 'B' }])); r.e.go('A'); expect(r.at(0.1)).toBe(255); });
  it('timeline goto fade 2', () => { const r = run(file([], [{ id: 'i1', at: 1, lane: 'list:B', do: { do: 'goto', list: 'B', cue: 'b1', fade: 2 } }])); r.at(0); r.e.locate(10); expect(r.at(10.1)).toBe(255); });
});
