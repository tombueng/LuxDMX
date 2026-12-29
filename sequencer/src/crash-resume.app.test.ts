// @vitest-environment happy-dom
// R51-1 (SAFETY): the place in the show survives a killed browser. localStorage reaches the disk late
// (Chromium: 20 to 60 s), so a browser killed in act 2 came back cues behind, or with nothing and the
// Preset as the next GO. Every change of cue now goes into a durable IndexedDB record too; a cold
// start takes the newest, and when it can't be sure (no durable record, or the records disagree and
// the durable one is older) it comes back blind and says "Carry on at cue N".
// (happy-dom has no IndexedDB: the record's store is an in-memory one here, the real one is in the
// browser kill probe and theatre-night.spec.ts)
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = new Map<string, unknown>();
vi.doMock('./store/playPlace', () => ({
  placeKept: () => true,
  writePlace: (show: string, rec: unknown) => { db.set(show, JSON.parse(JSON.stringify(rec))); },
  readPlace: async (show: string) => db.get(show),
  placesWritten: () => db.size,
  placeSettled: async () => {},
  forgetPlace: async (show: string) => { db.delete(show); },
}));
const { freshApp, smallShow } = await import('./app.harness');
type H = Awaited<ReturnType<typeof freshApp>>;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function play(h: H) {
  smallShow(h.app);
  const l = h.app.show.cueLists[0];
  l.play = true;
  l.cues = ['Preset', 'Curtain up', 'Kitchen', 'Night', 'Storm'].map((name, k) => ({ id: `c${k}`, name, values: { p1: { intensity: (k + 1) / 10 } }, fade: 0, advance: { mode: 'manual' as const } }));
  h.app.checkpoint();
}
// the browser killed: the old page says nothing any more, this tab's own copy is gone with it
function killed(h: H) { h.app.timeline.pause(); h.app.channel?.close(); h.app.channel = null; sessionStorage.removeItem('luxdmx.seq.playing'); sessionStorage.removeItem('luxdmx.seq.output'); }
const lastKey = (id: string) => `luxdmx.seq.lastplay.${id}`;
// GO as a person presses it (not twice inside the double-press guard), a frame, the save
let t0 = 1e7;
function go(h: H) { (h.app as any).lastGo = { id: '', at: -1e9 }; h.app.go('L'); h.tick(); h.app.savePlayback(performance.now() + (t0 += 1000)); }

describe('the place in the show after a killed browser', { timeout: 30000 }, () => {
  beforeEach(() => db.clear());

  it('every GO is kept durably at once, and a start whose localStorage lost the last cues goes by it', async () => {
    const first = await freshApp();
    play(first);
    const id = first.app.showId;
    go(first);
    const early = localStorage.getItem(lastKey(id))!;          // (what reached the disk: the Preset only)
    go(first); go(first);
    expect((db.get(id) as { lists: [string, number][] }).lists[0].slice(0, 2)).toEqual(['L', 2]);
    killed(first);
    localStorage.setItem(lastKey(id), early);
    const { app } = await freshApp({ keepStorage: true });
    await wait(400);
    expect(app.engine.status('L')).toMatchObject({ running: true, index: 2 });
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.said).not.toContain('Back blind');
  });

  it('a crash in the first minute (localStorage never written): the durable record has it, no Preset as the next GO', async () => {
    const first = await freshApp();
    play(first);
    const id = first.app.showId;
    go(first); go(first);
    killed(first);
    localStorage.removeItem(lastKey(id));
    const { app } = await freshApp({ keepStorage: true });
    await wait(400);
    expect(app.engine.status('L')).toMatchObject({ running: true });
    expect(app.engine.status('L').index).toBeGreaterThan(0);
  });

  it('no durable record: back blind on the last cue kept, said, with Carry on at that cue', async () => {
    const first = await freshApp();
    play(first);
    go(first); go(first);
    killed(first);
    db.clear();
    const { app } = await freshApp({ keepStorage: true });
    const { ui } = await import('./ui/ui.svelte');
    await wait(400);
    expect(app.output).toBe('blind');
    expect(ui.said).toContain('Back blind: the last cue kept is');
    expect(ui.said).toContain("can't be sure");
    const w = (ui as unknown as { warns: { text: string; action?: { label: string } }[] }).warns.find((x) => x.text.startsWith('Back blind'));
    expect(w?.action?.label).toMatch(/^Carry on at cue \d/);
  });
});
