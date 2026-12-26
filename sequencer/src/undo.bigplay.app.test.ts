// @vitest-environment happy-dom
// R30-10: undo on a big play (a file of its own: it's the slowest app test, it runs beside the others)
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

describe('undo is exact with patch steps', () => {
  it('a 70 light / 150 cue play: 120 edits are all undoable, small in memory, and survive a reload', async () => {
    const { app } = await freshApp();
    const s = app.show;
    for (let i = 0; i < 70; i++) s.fixtures.push({ id: 'f' + i, name: 'L' + i, typeId: i % 2 ? 'gen-drgbw' : 'gen-wash', mode: '', universe: Math.floor(i / 20), address: (i % 20) * 20 + 1, x: 0, y: 0 } as any);
    const cues = [];
    for (let c = 0; c < 150; c++) {
      const values: any = {};
      for (let i = 0; i < 70; i++) if ((i + c) % 2 === 0) values['f' + i] = { intensity: ((c * 7 + i) % 100) / 100, color: { r: (c % 5) / 5, g: (i % 3) / 3, b: 0.5 } };
      cues.push({ id: 'c' + c, name: 'Cue ' + c, values, fade: 3, advance: { mode: 'manual' } });
    }
    s.cueLists.push({ id: 'Q', name: 'Play', end: 'stop', play: true, record: 'changes', cues } as any);
    // (as a show opens: mended, numbered)
    const { parseShow } = await import('./model/format');
    app.replaceShow(parseShow(JSON.stringify(app.show)));
    app.checkpoint();
    const q = app.show.cueLists.find((l: any) => l.id === 'Q'), texts: string[] = [];
    expect(JSON.stringify(app.show).length).toBeGreaterThan(300_000);
    // (two cues far apart in one step, like a tracking edit; the review counted 61 steps after 120)
    for (let i = 0; i < 120; i++) {
      app.checkpoint(); q.cues[(i * 37) % 150].fade = i; q.cues[(i * 53) % 150].values['f' + ((i * 7) % 70)] = { intensity: 0.5 };
      if (i >= 115) texts.push(JSON.stringify(app.show));
    }
    app.checkpoint();
    const depth = app.history.undoDepth;
    expect(depth).toBeGreaterThanOrEqual(120);
    expect(app.history.bytes).toBeLessThan(200_000);          // (whole copies: 62 steps in 30 MB)
    const last = JSON.stringify(app.show);
    app.saveUndo(true);
    // a reload of the tab: the kept steps come back
    const again = await freshApp({ keepStorage: true });
    // (the same show; a reload stamps a newer "modified" into it)
    const meta = (t: string) => t.replace(/"modified":"[^"]*"/, '');
    expect(meta(JSON.stringify(again.app.show))).toBe(meta(last));
    expect(again.app.history.undoDepth).toBe(depth);
    // (steps back: each exactly the show as it was, the reload's newer "modified" aside)
    for (let k = texts.length - 2; k >= 0; k--) { again.app.undo(); expect(meta(JSON.stringify(again.app.show))).toBe(meta(texts[k])); }
  }, 240000);
});
