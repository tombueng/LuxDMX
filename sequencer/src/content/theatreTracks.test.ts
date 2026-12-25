// The Theatre template tracks (R36-3): its play keeps only what each cue changes, the first cue of
// each scene is a block, and it plays exactly as the play written out as looks did: the same DMX on
// every universe, frame by frame, going through it with GO (mid-fade and settled), Back, and a jump
// to every cue.
import { describe, expect, it, vi } from 'vitest';
import { TEMPLATES, theatreAsLooks } from './templates';
import { Engine } from '../engine/engine';
import type { Show } from '../model/types';
import { trackedValues } from '../model/tracking';

// (the effects that sparkle use Math.random: the same numbers for both shows)
function seeded() { let x = 12345; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; }
function frames(s: Show, steps: (e: Engine, list: string, n: number) => Generator<number>) {
  const rnd = vi.spyOn(Math, 'random').mockImplementation(seeded());
  let t = 0;
  const e = new Engine(() => s, () => t), out: string[] = [];
  const list = s.cueLists.find((l) => l.name === 'Show')!;
  try {
    for (const at of steps(e, list.id, list.cues.length)) { t = at; const f = e.tick(); out.push([...f.frames].sort((a, b) => a[0] - b[0]).map(([u, d]) => `${u}:${[...d].join(',')}`).join('|')); }
  } finally { rnd.mockRestore(); }
  return out;
}
const theatre = () => TEMPLATES.find((t) => t.name === 'Theatre')!.build();

describe('the Theatre template tracks and plays as it did', () => {
  it('cues keep only what they change; a scene starts on a block', () => {
    const was = theatreAsLooks().cueLists.find((l) => l.name === 'Show')!, now = theatre().cueLists.find((l) => l.name === 'Show')!;
    const n = (l: typeof now) => l.cues.reduce((a, c) => a + Object.keys(c.values).length, 0);
    expect(n(now)).toBeLessThan(n(was) * 0.75);
    // the cards: the preset sets every light, every cue after it only some (each scene still moves
    // most groups: these are real changes); it said "sets 75 lights" on every card
    const all = Object.keys(was.cues[0].values).length;
    expect(Object.keys(now.cues[0].values).length).toBe(all);
    for (const c of now.cues.slice(1)) expect(Object.keys(c.values).length, c.name).toBeLessThan(all * 0.82);
    expect(now.cues.filter((c) => c.scene).map((c) => c.name)).toEqual(['Scene 1', 'Night', 'Sunrise', 'Storm', 'Dream', 'Ballroom', 'Fireside', 'Finale']);
    expect(now.cues.filter((c) => c.block).map((c) => c.name)).toEqual(now.cues.filter((c) => c.scene).map((c) => c.name));
    // every cue's tracked look as before
    for (let i = 0; i < now.cues.length; i++) expect(trackedValues(now.cues, i), now.cues[i].name).toEqual(trackedValues(was.cues, i));
  });
  it('the same DMX, frame by frame: GO through the play (mid-fade and settled), Back, every cue jumped to', () => {
    function* steps(e: Engine, list: string, n: number) {
      let t = 0;
      for (let i = 0; i < n; i++) {
        e.go(list);
        for (const dt of [0.25, 1, 3, 12]) { t += dt; yield t; }
      }
      for (let i = 0; i < 3; i++) { e.back(list); t += 0.5; yield t; t += 12; yield t; }
      for (let i = n - 1; i >= 0; i--) { e.jumpTo(list, i, 0); t += 0.1; yield t; t += 2; yield t; }
    }
    const a = frames(theatreAsLooks(), steps), b = frames(theatre(), steps);
    expect(b.length).toBe(a.length);
    const differ = b.map((f, k) => (f === a[k] ? -1 : k)).filter((k) => k >= 0);
    expect(differ).toEqual([]);
  });
});
