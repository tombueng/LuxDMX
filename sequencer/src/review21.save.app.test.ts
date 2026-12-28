// @vitest-environment happy-dom
// R21-10: Record on a long list stays quick. The show is made into text once per Record (it was
// twice, then parsed and made into text again for the save), the save is written after the next
// frame, several saves in a row are one write, and the top bar's "saved" only says so once it is.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

afterEach(() => { vi.restoreAllMocks(); });
const KEY = 'luxdmx.seq.show';
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');
// nothing waiting: the save timers have run and the write is done
async function quiet(app: any) {
  await vi.waitFor(() => { expect(app.saved).toBe(true); expect((app as any).saveDue).toBe(false); }, { timeout: 3000, interval: 20 });
}
// how often the whole show was turned into text while `fn` ran (its text from the pieces,
// app/showText.ts; the live show through its proxies never, R46-1)
function texts(app: any, fn: () => void): number {
  const real = JSON.stringify, show = app.show, own = app.showJson;
  let n = 0, whole = 0;
  app.showJson = () => { n++; return own.call(app); };
  const spy = vi.spyOn(JSON, 'stringify').mockImplementation(function (this: unknown, v: unknown, ...a: any[]) { if (v === show) whole++; return real.call(JSON, v, ...a); } as typeof JSON.stringify);
  try { fn(); } finally { spy.mockRestore(); app.showJson = own; }
  expect(whole, 'the live show made into text through its proxies').toBe(0);
  return n;
}

describe('R21-10 Record makes the show into text once', () => {
  it('nothing changed since the last save: one text, the new cue, Undo takes it back', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.currentList = 'L';
    await quiet(app);
    app.selected = ['p1', 'p2']; app.set({ intensity: 0.7 });
    await quiet(app);
    expect(texts(app, () => expect(app.record('L')).toBe(true))).toBe(1);
    expect(app.show.cueLists[0].cues.length).toBe(3);
    app.undo();
    expect(app.show.cueLists[0].cues.length).toBe(2);
    expect(Object.keys(app.programmer).sort()).toEqual(['p1', 'p2']);       // the programmer back too
    app.redo();
    expect(app.show.cueLists[0].cues.length).toBe(3);
  });
  it('a change still waiting for its save is its own undo step, as before', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.currentList = 'L';
    await quiet(app);
    app.show.meta.name = 'Renamed';
    app.markDirty(350, false);                                           // (a typed name: its save is booked)
    app.selected = ['p1']; app.set({ intensity: 0.4 });
    expect(app.record('L')).toBe(true);
    expect(app.show.cueLists[0].cues.length).toBe(3);
    app.undo();
    expect(app.show.cueLists[0].cues.length).toBe(2);
    expect(app.show.meta.name).toBe('Renamed');                         // only the Record went
    app.undo();
    expect(app.show.meta.name).not.toBe('Renamed');
  });
  it("Record's own button doesn't book a save that makes the next Record compare the whole show", async () => {
    const { app } = await freshApp();
    smallShow(app);
    await quiet(app);
    const b = document.createElement('button'); b.setAttribute('data-saves', ''); document.body.append(b);
    b.dispatchEvent(new Event('pointerup', { bubbles: true }));
    expect((app as any).savePending).toBe(false);
    const other = document.createElement('button'); document.body.append(other);
    other.dispatchEvent(new Event('pointerup', { bubbles: true }));
    expect((app as any).savePending).toBe(true);                        // (any other click still does)
    b.remove(); other.remove();
  });
});

describe('R21-10 the save comes after the frame, and says so honestly', () => {
  it('after Record: "…" until written, then saved, with the new cue in it', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.currentList = 'L';
    await quiet(app);
    app.selected = ['p1']; app.set({ intensity: 0.4 });
    app.record('L');
    expect(app.saved).toBe(false);                                      // not claimed before it's written
    expect(stored().cueLists[0].cues.length).toBe(2);                   // (not written in the click itself)
    await quiet(app);
    expect(stored().cueLists[0].cues.length).toBe(3);
    expect(stored().format).toBeTruthy();                               // the file's own text (serializeShow)
  });
  it('saves in a row are one write, of the newest', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await quiet(app);
    const writes = () => (app as any).writes;
    const w0 = writes();
    for (let i = 0; i < 5; i++) { app.checkpoint(); app.show.meta.name = `Name ${i}`; app.checkpoint(true); }
    await quiet(app);
    expect(writes() - w0).toBe(1);
    expect(stored().meta.name).toBe('Name 4');
  });
  it('the tab going away writes what is waiting at once', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await quiet(app);
    app.checkpoint(); app.show.meta.name = 'Last word'; app.checkpoint(true);
    expect(stored().meta.name).not.toBe('Last word');
    window.dispatchEvent(new Event('pagehide'));
    expect(stored().meta.name).toBe('Last word');                       // (the localStorage part is immediate)
  });
  it('another show opened right after a change: the change is saved under the old show, not the new one', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await quiet(app);
    const oldId = app.showId, written: [string | null, string][] = [];
    const real = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === KEY) written.push([localStorage.getItem('luxdmx.seq.show.id'), JSON.parse(v).meta.name]);
      return real(k, v);
    });
    app.checkpoint(); app.show.meta.name = 'Old one'; app.checkpoint(true);
    await app.newShow();
    await quiet(app);
    // (the localStorage copy names the show it's of first: written as the old show's, under its id)
    expect(written[0]).toEqual([oldId, 'Old one']);
    expect(written.slice(1).every(([id, name]) => id !== oldId && name !== 'Old one')).toBe(true);
    expect(app.showId).not.toBe(oldId);
    expect(app.show.meta.name).not.toBe('Old one');
  });
});
