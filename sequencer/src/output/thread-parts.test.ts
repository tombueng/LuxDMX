// The output thread fed the show piece by piece (R46-5, output/showParts.ts): what it plays is
// the show the pieces make; a change is a few pieces; the frames until a message's pieces are all
// read are the old show's, whole; a command right after a change finds the new show.
import { expect, it, vi } from 'vitest';
import { emptyShow } from '../model/format';
import type { Show } from '../model/types';
import type { ShowLayout } from './showParts';

// a plain show as the page's pieces would send it: every top key a piece, each list's own keys and
// each cue a piece (ids by name, so the same piece keeps its id from one message to the next)
function partsOf(s: Show, ids: Map<string, number>, had: Map<number, string>) {
  const idOf = (k: string) => { if (!ids.has(k)) ids.set(k, ids.size + 1); return ids.get(k)!; };
  const parts: [number, string][] = [], layout: ShowLayout = [];
  const put = (k: string, v: unknown) => { const id = idOf(k), j = JSON.stringify(v); if (had.get(id) !== j) { had.set(id, j); parts.push([id, j]); } return id; };
  for (const [k, v] of Object.entries(s)) {
    if (k !== 'cueLists') { layout.push([k, put(k, v)]); continue; }
    layout.push(['cueLists', s.cueLists.map((l) => Object.entries(l).map(([lk, lv]) => (lk === 'cues' ? ['cues', l.cues.map((c) => put(`${l.id}/cue/${c.id}`, c))] as ['cues', number[]] : [lk, put(`${l.id}/${lk}`, lv)] as [string, number])))]);
  }
  return { t: 'parts', layout, parts };
}

it('the show from its pieces: a change is one piece, GO right after it finds the new cue', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const sent: number[] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = () => {};
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  s.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'a', name: 'A', values: { d: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) sent.push(m.data[0]); }, close() {} };
  const ids = new Map<string, number>(), had = new Map<number, string>();
  say({ t: 'init', origin: performance.timeOrigin });
  const first = partsOf(s, ids, had);
  say(first);
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  say({ t: 'call', m: 'go', a: ['L'], at: performance.now() / 1000 });
  vi.advanceTimersByTime(100);
  expect(sent.at(-1)).toBe(128);
  // the cue's level changed: one piece goes over
  s.cueLists[0].cues[0].values.d.intensity = 1;
  const m = partsOf(s, ids, had);
  expect(m.parts.length).toBe(1);
  say(m);
  say({ t: 'call', m: 'refresh', a: [], at: performance.now() / 1000 });
  vi.advanceTimersByTime(100);
  expect(sent.at(-1)).toBe(255);
  // a new list, and GO on it in the same moment: the command finds it
  s.cueLists.push({ id: 'M', name: 'M', end: 'stop', cues: [{ id: 'b', name: 'B', values: { d: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
  say(partsOf(s, ids, had));
  say({ t: 'call', m: 'stop', a: ['L'], at: performance.now() / 1000 });
  say({ t: 'call', m: 'go', a: ['M'], at: performance.now() / 1000 });
  vi.advanceTimersByTime(100);
  expect(sent.at(-1)).toBe(51);
  vi.useRealTimers();
});
