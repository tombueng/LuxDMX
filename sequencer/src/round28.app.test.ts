// @vitest-environment happy-dom
// Round 28: a big pixel rig on a weak laptop, and the output thread always on the show that's open.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { emptyShow } from './model/format';
import { ShowFromParts } from './output/showParts';

// The shows store (IndexedDB, which happy-dom hasn't got) as a map
type Rec = { id: string; name: string; modified: string; json: string };
let db = new Map<string, Rec>();
beforeEach(() => {
  db = new Map();
  vi.doMock('./store/shows', () => ({
    setOnBlocked: () => {},
    listShows: async () => [...db.values()].map(({ json: _j, ...m }) => m),
    readShow: async (id: string) => db.get(id)?.json,
    writeShow: async (m: Omit<Rec, 'json'>, json: string) => { db.set(m.id, { ...m, json }); },
    deleteShow: async (id: string) => { db.delete(id); },
    listMyTypes: async () => [],
    saveMyType: async () => {},
    deleteMyType: async () => {},
  }));
});
afterEach(() => { vi.doUnmock('./store/shows'); });

// what the output thread was told: the shows it got, in order (by name)
function threadSpy(app: any) {
  const shows: string[] = [];
  // (the show comes as its pieces, R46-5: put together as the thread does)
  const parts = new ShowFromParts();
  app.thread.w = { postMessage: (m: any) => {
    if (m.t === 'show') shows.push(JSON.parse(m.json).meta.name);
    if (m.t === 'parts') { parts.take(m.parts); shows.push(parts.build(m.layout, new Set(m.parts.map((p: any) => p[0]))).meta.name); }
  }, terminate() {} };
  return shows;
}
const named = (name: string) => { const s = emptyShow(); s.meta.name = name; return s; };

describe('R28-9 the output thread always gets the show that is open', () => {
  it('another show opened right after a click (a save of the old one due): the thread ends on the new one', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.show.meta.name = 'Old';
    app.checkpoint();
    const shows = threadSpy(app);
    // a click that may have changed the show: its save is due (as the pointerup listener books it)
    app.markDirty(350, false);
    await app.startShow(named('New'), false);
    expect(shows.at(-1), 'the thread was left on the old show').toBe('New');
    tick(3);
    expect(shows.at(-1)).toBe('New');
  });
  it('the open show deleted: the thread gets the fresh one, and the deleted one is not written back', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.show.meta.name = 'Doomed';
    app.checkpoint();
    await app.flushSave();
    const doomed = app.showId;
    expect(db.has(doomed)).toBe(true);
    const shows = threadSpy(app);
    app.show.cueLists[0].cues[0].name = 'Changed';   // an edit not saved yet
    app.markDirty(350, false);
    await app.deleteShow(doomed);
    tick(2);
    await app.flushSave();
    expect(shows.at(-1), 'the thread kept the deleted show').not.toBe('Doomed');
    expect(app.show.meta.name).not.toBe('Doomed');
    expect(shows.at(-1)).toBe(app.show.meta.name);
    expect(db.has(doomed), 'the deleted show came back').toBe(false);
  });
  it('the commands that stop the old show go without making the old show into text again', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.meta.name = 'Old';
    app.checkpoint();
    const shows = threadSpy(app);
    await app.startShow(named('New'), false);
    expect(shows).toEqual(['New']);
  });
});

describe('R28-10 saving a big show', () => {
  it('the stored copy is made from the save text as it is: the same show as the long way, compact', async () => {
    const { mayUseCells, parseShow, serializeFrom, serializeShow, usedFeatures } = await import('./model/format');
    const { app } = await freshApp();
    smallShow(app);
    app.show.cueLists[0].cues[0].values.p1 = { intensity: 1, cells: { 0: { color: { r: 1, g: 0, b: 0 } } } } as never;   // (cells: a required feature now)
    app.checkpoint();
    const json = JSON.stringify(app.show), show = JSON.parse(json);
    delete show.format; delete show.requiredFeatures;          // (a template's show has none of these yet)
    const bare = JSON.stringify(show);
    for (const [text, s] of [[json, JSON.parse(json)], [bare, show]] as const) {
      const fast = serializeFrom(text, s, usedFeatures(s), { changed: '2026-12-23T20:00:00.000Z' })!;
      expect(fast, 'made the long way').toBeTruthy();
      const slow = serializeShow({ ...JSON.parse(text), meta: { ...JSON.parse(text).meta, changed: '2026-12-23T20:00:00.000Z' } }, false);
      const norm = (t: string) => { const o = JSON.parse(t); delete o.meta.modified; return o; };
      expect(norm(fast)).toEqual(norm(slow));
      expect(fast).not.toContain('\n');
      expect(parseShow(fast).requiredFeatures).toContain('cells');
    }
    // a text it can't place the fields in: undefined (the app does it the long way)
    const odd = { meta: { name: 'x' }, x: { meta: { name: 'x' } }, cueLists: [], presets: [], groups: [], effects: [] };
    expect(serializeFrom(JSON.stringify(odd), odd as never, [])).toBeUndefined();
    expect([mayUseCells(json), mayUseCells(JSON.stringify(odd))]).toEqual([true, false]);
  });
  it('the browser keeps it compact; a download is laid out for reading, a big one compact', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.meta.name = 'Kept';
    app.checkpoint();
    await app.flushSave();
    const kept = db.get(app.showId)!.json;
    expect(kept).not.toContain('\n');
    expect(JSON.parse(kept).meta.name).toBe('Kept');
    expect(app.fileText()).toContain('\n  ');
    // a pixel wall with a colour per pixel: over a megabyte compact
    for (let k = 0; k < 60; k++) app.show.fixtures.push({ id: `w${k}`, name: `W${k}`, typeId: 'gen-strip170', mode: '', universe: k + 1, address: 1, x: k / 60, y: 0.1 } as never);
    for (const q of app.show.cueLists[0].cues) q.values = Object.fromEntries(app.show.fixtures.map((f: any) => [f.id, { intensity: 1, cells: Object.fromEntries([...Array(170).keys()].map((c) => [c, { color: { r: c / 170, g: 0.5, b: 0.25 } }])) }]));
    app.checkpoint();
    const big = app.fileText();
    expect(big.length).toBeGreaterThan(1_000_000);
    expect(big).not.toContain('\n');
  });
});

describe('R28-4 the page works out only what the screen shows, when it shows it', () => {
  it('the output thread sending and the screen every 6th frame: the show runs every 6th, the clock every frame', async () => {
    const { app, tick } = await freshApp();
    const { load } = await import('./perf/load.svelte');
    smallShow(app);
    app.checkpoint();
    app.thread.serves = () => true;
    app.go('L');
    tick(10);
    vi.useFakeTimers({ toFake: ['performance'] });
    const e = app.engine;
    let ticks = 0, stages = 0;
    const orig = e.tick.bind(e);
    e.tick = () => { ticks++; return orig(); };
    let was = app.stage;
    const b0 = e.beatCount;
    for (let i = 0; i < 60; i++) { vi.advanceTimersByTime(25); load.uiEvery = 6; tick(); if (app.stage !== was) { stages++; was = app.stage; } }
    expect(ticks).toBeGreaterThanOrEqual(10);
    expect(ticks).toBeLessThanOrEqual(12);
    expect(stages).toBeLessThanOrEqual(ticks);
    // (the beat clock went on all the same: 60 frames of 25 ms at the show's tempo)
    expect(e.beatCount - b0).toBeCloseTo((60 * 0.025 * app.show.settings.bpm) / 60, 0);
    // a change of look is shown on the next frame, not 6 later
    ticks = 0;
    app.go('L');
    tick();
    expect(ticks).toBe(1);
    vi.useRealTimers();
  });
  it('the page sending to the box itself: every frame worked out', async () => {
    const { app, tick } = await freshApp();
    const { load } = await import('./perf/load.svelte');
    smallShow(app);
    app.thread.serves = () => false;
    app.go('L');
    tick(10);
    let ticks = 0;
    const orig = app.engine.tick.bind(app.engine);
    app.engine.tick = () => { ticks++; return orig(); };
    for (let i = 0; i < 30; i++) { load.uiEvery = 6; tick(); }
    expect(ticks).toBe(30);
  });
});
