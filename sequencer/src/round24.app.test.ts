// @vitest-environment happy-dom
// Round 24: move in black (review 22, R22-6) in the app. The list setting takes the cue on stage in
// at once, a reload in the middle of a cue lands where playing straight through would, Record never
// keeps a marked position, a file's settings are mended, and the cue sheet says what moves.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';
import { mendShow } from './model/mend';
import { emptyShow } from './model/format';
import { cueSheetHtml } from './export/cuesheet';
import { listMarks } from './ui/marks';

const realNow = performance.now.bind(performance), realDate = Date.now;
let off = 0;
const clock = () => { off = 0; const p0 = realNow(), d0 = realDate(); (performance as any).now = () => p0 + off; Date.now = () => d0 + off; };
afterEach(() => { (performance as any).now = realNow; Date.now = realDate; vi.restoreAllMocks(); });
const later = (h: { tick: (n?: number) => void }, ms: number) => { const step = 25; for (let t = 0; t < ms; t += step) { off += step; h.tick(); } };
// the last frame on the wire: two 8-channel heads, pan 1, tilt 2, dimmer 3, red 4 (and 9 ...)
const wire = (sent: { uni: number; data: number[] }[]) => sent.filter((s) => s.uni === 0).at(-1)?.data ?? [];
const head = (sent: { uni: number; data: number[] }[], n: 1 | 2) => { const d = wire(sent), o = n === 1 ? 0 : 8; return { pan: d[o], dim: d[o + 2], red: d[o + 3] }; };

// two heads; a play: q1 Spot 1 dark at pan .2, Spot 2 up at .5 / q2 Spot 2 out over 2 s / q3 both up
// at new places (Spot 1 at .8 in red, Spot 2 at .9)
async function theatre(markMoves = true) {
  clock();
  const h = await freshApp();
  h.app.addFixtures('gen-mover8', '', 2, 0, 'Spot'); h.app.checkpoint();
  const [a, b] = h.app.show.fixtures.map((f: any) => f.id);
  const l = h.app.newList('Act 1'); l.play = true;
  if (markMoves) l.markMoves = true;
  l.cues.push(
    { id: 'q1', name: 'Pre', values: { [a]: { intensity: 0, pan: 0.2, tilt: 0.2 }, [b]: { intensity: 1, pan: 0.5, tilt: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'q2', name: 'Out', values: { [b]: { intensity: 0 } }, fade: 2, advance: { mode: 'manual' } },
    { id: 'q3', name: 'Both up', values: { [a]: { intensity: 1, pan: 0.8, color: { r: 1, g: 0, b: 0 } }, [b]: { intensity: 1, pan: 0.9 } }, fade: 3, advance: { mode: 'manual' } },
  );
  h.app.currentList = l.id; h.app.checkpoint();
  return { h, id: l.id, a, b, list: () => h.app.show.cueLists.find((x: any) => x.id === l.id) };
}

describe('R22-6 move in black in the app', () => {
  it('switched on while the play is on q1: the dark head moves at once, the lit one stays', async () => {
    const { h, id, list } = await theatre(false);
    h.app.jump(id, 0); later(h, 200);
    expect(head(h.sent, 1)).toMatchObject({ dim: 0, pan: 51 });
    h.app.setMarkMoves(list(), true);
    expect(list().markMoves).toBe(true);
    later(h, 200);
    expect(head(h.sent, 1)).toMatchObject({ dim: 0, pan: 204, red: 255 });
    expect(head(h.sent, 2)).toMatchObject({ dim: 255, pan: 128 });
    // off again: back to q1's own place (it's dark)
    h.app.setMarkMoves(list(), false);
    expect('markMoves' in list()).toBe(false);
    later(h, 200);
    expect(head(h.sent, 1)).toMatchObject({ dim: 0, pan: 51 });
  });

  it('the delay: 0.5 s after the head is out it moves; 1 (the default) is not stored', async () => {
    const { h, id, list } = await theatre();
    h.app.setMarkMoves(list(), true, 0.5);
    expect(list().markDelay).toBe(0.5);
    h.app.jump(id, 0); later(h, 200);
    h.app.go(id); later(h, 2300);                       // 2 s fade out + 0.3 s
    expect(head(h.sent, 2)).toMatchObject({ dim: 0, pan: 128 });
    later(h, 500);                                       // moving now (over the cue's 2 s)
    expect(head(h.sent, 2).pan).toBeGreaterThan(128);
    expect(head(h.sent, 2).dim).toBe(0);
    h.app.setMarkMoves(list(), true, 1);
    expect('markDelay' in list()).toBe(false);
  });

  it('a reload 1 s into q2 (Spot 2 still fading out): it fades on out, then moves in the dark, as it would have', async () => {
    const { h, id } = await theatre();
    h.app.jump(id, 0); later(h, 200);
    h.app.go(id); later(h, 1000);
    expect(head(h.sent, 2).dim).toBeGreaterThan(60);
    h.app.pbAt = -1e9; h.app.pbSaved = ''; h.app.savePlayback(performance.now());
    off += 300;
    const b = await freshApp({ keepStorage: true });
    b.tick();
    expect(b.app.engine.status(id).index).toBe(1);
    const at = head(b.sent, 2);
    expect(at.pan).toBe(128);
    expect(at.dim).toBeGreaterThan(30); expect(at.dim).toBeLessThan(150);   // still on its way out
    expect(head(b.sent, 1)).toMatchObject({ dim: 0, pan: 204 });
    // every frame from here: never a move while it's lit
    let lastLit = 128;
    for (let t = 0; t < 4000; t += 25) {
      later(b, 25);
      const x = head(b.sent, 2);
      if (x.dim > 0) expect(x.pan).toBe(lastLit);
    }
    expect(head(b.sent, 2)).toMatchObject({ dim: 0, pan: 230 });
    lastLit = 230;
    b.app.go(id); later(b, 3500);
    expect(head(b.sent, 2)).toMatchObject({ dim: 255, pan: 230 });
    expect(head(b.sent, 1)).toMatchObject({ dim: 255, pan: 204, red: 255 });
  });

  it('Record and Update never keep a marked place: the head is stored where its own cue has it', async () => {
    const { h, id, a, list } = await theatre();
    list().record = 'looks';
    h.app.jump(id, 0); later(h, 200);
    expect(head(h.sent, 1).pan).toBe(204);
    h.app.selected = [a]; h.app.set({ tilt: 0.3 }); h.tick();
    const r = h.app.updateOnStage(list());
    expect(r.ok).toBe(true);
    const v = list().cues[0].values[a];
    expect(v.tilt).toBeCloseTo(0.3, 3);
    expect(v.pan).toBeCloseTo(0.2, 3);
  });

  it('a file\'s move in black: a wrong value is left out, the delay brought into range', () => {
    const notes: string[] = [];
    const s = mendShow({ ...emptyShow(), cueLists: [
      { id: 'A', name: 'A', end: 'stop', cues: [], markMoves: 'yes', markDelay: 500 },
      { id: 'B', name: 'B', end: 'stop', cues: [], markMoves: true, markDelay: 2 },
    ] }, notes, emptyShow());
    const [A, B] = s.cueLists as any[];
    expect('markMoves' in A).toBe(false); expect(A.markDelay).toBe(60);
    expect(B.markMoves).toBe(true); expect(B.markDelay).toBe(2);
  });

  it('the cards and the cue sheet say which cue moves which lights in black', async () => {
    const { h, list } = await theatre();
    const m = listMarks(h.app.show, list());
    expect(m[0]?.text).toBe('Moves Spot 1 in black for cue 3');
    expect(m[1]?.text).toBe('Moves 2 lights (Spot 1, 2) in black for cue 3');
    expect(m[2]).toBeUndefined();
    const html = cueSheetHtml(h.app.show, list().id);
    expect(html).toContain('moves Spot 1 in black for 3');
    expect(html).toContain('moves Spot 1, 2 in black for 3');
  });
});
