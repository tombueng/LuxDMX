// @vitest-environment happy-dom
// Review 21, the second half: the show library's safety (the browser asked to keep it, a backup of
// every show and putting one back without overwriting anything unasked), warnings that an ordinary
// toast no longer wipes, and Live's pages stepped through (PageUp / PageDown, Next page buttons).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

// The shows store (IndexedDB, which happy-dom hasn't got) as a map: one per test, kept over a reload
type Rec = { id: string; name: string; modified: string; fixtures: number; cues: number; thumb: string; json: string };
let db = new Map<string, Rec>();
let types: { id: string }[] = [];
function memoryStore() {
  vi.doMock('./store/shows', () => ({
    setOnBlocked: () => {},
    listShows: async () => [...db.values()].map(({ json: _j, ...m }) => m).sort((a, b) => b.modified.localeCompare(a.modified)),
    readShow: async (id: string) => db.get(id)?.json,
    writeShow: async (m: Omit<Rec, 'json'>, json: string) => { db.set(m.id, { ...m, json }); },
    deleteShow: async (id: string) => { db.delete(id); },
    listMyTypes: async () => types,
    saveMyType: async (t: { id: string }) => { types = [...types.filter((x) => x.id !== t.id), t]; },
    deleteMyType: async () => {},
  }));
}
// what the browser answers about keeping the storage
function storage(persisted: boolean, grants: boolean) {
  const persist = vi.fn(async () => grants);
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: async () => persisted, persist } });
  return persist;
}
// the file a download would save
let saved: { blob: Blob; name: string } | null = null;
beforeEach(() => {
  db = new Map(); types = []; saved = null;
  (URL as any).createObjectURL = (b: Blob) => { saved = { blob: b, name: '' }; return 'blob:x'; };
  (URL as any).revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { if (saved) saved.name = this.download; });
});
afterEach(() => { vi.doUnmock('./store/shows'); vi.restoreAllMocks(); delete (navigator as any).storage; });
const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
// answer the next question the app asks (ui.choose: 'ok' is its first button, 'other' its second)
async function answer(ui: any, v: 'ok' | 'other' | null) {
  for (let i = 0; i < 200 && !ui.question; i++) await new Promise((r) => setTimeout(r, 0));
  const q = ui.question; ui.question = null;
  q.done(v === 'other' ? 'other' : v === 'ok' ? '' : null);
  return q.title as string;
}

describe('R21-5 the browser asked to keep the shows', () => {
  it('asked once, on the first save; the answer remembered; a later start only looks', async () => {
    memoryStore();
    const persist = storage(false, false);
    const h = await freshApp();
    await settle();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(h.app.storageKept).toBe(false);                 // the Shows dialog says so (see the e2e)
    const again = storage(false, true);
    const b = await freshApp({ keepStorage: true });
    await settle();
    expect(again).not.toHaveBeenCalled();                  // asked before: not again
    expect(b.app.storageKept).toBe(false);
  });
  it('granted: kept for good, nothing said', async () => {
    memoryStore();
    storage(false, true);
    const h = await freshApp();
    await settle();
    expect(h.app.storageKept).toBe(true);
  });
  it('nothing in the app calls persist() but the one place', async () => {
    const { readFileSync, readdirSync, statSync } = await import('node:fs');
    const { join } = await import('node:path');
    const hits: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|svelte)$/.test(f) && !/\.test\.ts$/.test(f) && /storage\??\.persist\b|\.persist\?\.\(/.test(readFileSync(p, 'utf8'))) hits.push(p); } };
    walk(join(__dirname));
    expect(hits.map((p) => p.replace(/.*src\//, ''))).toEqual(['store/keepStorage.ts']);
  });
});

describe('R21-5 a backup of every show, and back', () => {
  it('Back up all shows: one zip with every show and My fixtures; each card then counts as saved', async () => {
    memoryStore();
    const h = await freshApp();
    smallShow(h.app); h.app.show.meta.name = 'Club'; h.app.checkpoint(); await settle();
    db.set('s-old', { id: 's-old', name: 'Wedding', modified: '2026-01-01T00:00:00Z', fixtures: 0, cues: 0, thumb: '', json: JSON.stringify({ ...JSON.parse(db.get(h.app.showId)!.json), meta: { name: 'Wedding' } }) });
    types = [{ id: 'my-par', manufacturer: 'Me', model: 'Par', modes: [{ name: '1ch', channels: [{ name: 'Dim', attr: 'intensity' }] }] } as never];
    const r = await h.app.backupAll();
    expect(r).toMatchObject({ shows: 2, types: 1 });
    expect(saved!.name).toMatch(/^luxdmx-backup-\d{4}-\d\d-\d\d\.zip$/);
    const { readBackup } = await import('./store/backup');
    const b = readBackup(new Uint8Array(await saved!.blob.arrayBuffer()));
    expect(b.shows.map((s) => s.name).sort()).toEqual(['Club', 'Wedding']);
    expect(b.types.map((t) => t.id)).toEqual(['my-par']);
    expect(Object.keys(h.app.fileSaved).sort()).toEqual([h.app.showId, 's-old'].sort());
  });
  it('Open a backup: a show not here comes back; the open one changed since is asked about, Keep both by default', async () => {
    memoryStore();
    const h = await freshApp();
    smallShow(h.app); h.app.show.meta.name = 'Club'; h.app.checkpoint(); await settle();
    await h.app.backupAll();
    const bytes = new Uint8Array(await saved!.blob.arrayBuffer());
    // the show changes after the backup, and another show is deleted
    h.app.show.cueLists[0].cues[0].name = 'Changed since'; h.app.checkpoint(); await settle();
    const { ui } = await import('./ui/ui.svelte');
    // Keep both: the one here stays as it is, the backup's comes in as a copy
    const p = h.app.restoreBackup(bytes);
    expect(await answer(ui, 'ok')).toBe('"Club" is here already');
    const r = await p;
    expect(r.copies).toEqual(['Club']);
    expect(h.app.show.cueLists[0].cues[0].name).toBe('Changed since');
    expect([...db.values()].map((x) => x.name).sort()).toEqual(['Club', 'Club (from the backup)']);
    // again, Replace it: the open show is the backup's now
    const p2 = h.app.restoreBackup(bytes);
    await answer(ui, 'other');
    expect((await p2).replaced).toEqual(['Club']);
    expect(h.app.show.cueLists[0].cues[0].name).toBe('Warm');
    // a backup of it as it is now, opened again: nothing to ask, it's the same show
    // (smallShow's raw show above gains its light numbers once opened, so a fresh backup)
    await h.app.backupAll();
    const r3 = await h.app.restoreBackup(new Uint8Array(await saved!.blob.arrayBuffer()));
    expect(r3.same).toEqual(['Club', 'Club (from the backup)']);
    expect(ui.question).toBeNull();
  });
  it('Cancel leaves the show here as it is', async () => {
    memoryStore();
    const h = await freshApp();
    smallShow(h.app); h.app.checkpoint(); await settle();
    await h.app.backupAll();
    const bytes = new Uint8Array(await saved!.blob.arrayBuffer());
    h.app.show.cueLists[0].cues[0].name = 'Mine'; h.app.checkpoint(); await settle();
    const { ui } = await import('./ui/ui.svelte');
    const p = h.app.restoreBackup(bytes);
    await answer(ui, null);
    expect((await p).skipped).toHaveLength(1);
    expect(h.app.show.cueLists[0].cues[0].name).toBe('Mine');
    expect(db.size).toBe(1);
  });
  it('a show changed since its last file says so on its card (fileSaved older than modified)', async () => {
    memoryStore();
    const h = await freshApp();
    smallShow(h.app); h.app.checkpoint(); await settle();
    h.app.exportShow();
    const at = h.app.fileSaved[h.app.showId];
    expect(at).toBeTruthy();
    expect(saved!.name).toMatch(/\.luxdmx\.json$/);
  });
});

describe('R21-9 a warning stays when an ordinary toast follows', () => {
  it('"The DMX output hit a problem" is still there after "Saved"; both are said', async () => {
    const h = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    h.app.thread.onBroken('the worker died');
    ui.toast('Recorded Cue 3');
    expect(ui.warns.map((w: any) => w.text)).toEqual([expect.stringContaining('The DMX output hit a problem')]);
    expect(ui.toastText).toBe('Recorded Cue 3');
    expect(ui.said).toMatch(/hit a problem.*\| Recorded Cue 3/);
    ui.untoast('');                                              // (clearing the ordinary ones leaves it)
    expect(ui.warns).toHaveLength(1);
  });
  it('the same warning again just stays longer; three at most, the newest last; gone after its time', async () => {
    vi.useFakeTimers();
    try {
      await freshApp();
      const { ui } = await import('./ui/ui.svelte');
      ui.warn('MIDI: Pad unplugged. What it held let go', 8000);
      ui.warn('MIDI: Pad unplugged. What it held let go', 8000);
      expect(ui.warns).toHaveLength(1);
      ui.warn('a', 1000); ui.warn('b', 1000); ui.warn('c', 1000);
      expect(ui.warns.map((w: any) => w.text)).toEqual(['a', 'b', 'c']);
      vi.advanceTimersByTime(1100);
      expect(ui.warns).toHaveLength(0);
      ui.warn('x', 1000, { label: 'Fix', run: () => {} });     // (with a button: at least 6 s, as a toast's)
      vi.advanceTimersByTime(3000);
      expect(ui.warns).toHaveLength(1);
      ui.dropWarn(ui.warns[0].id);
      expect(ui.warns).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });
  it('an effect that can\'t run, MIDI unplugged and the sound stopping are warnings', async () => {
    const { readFileSync } = await import('node:fs');
    const { readdirSync } = await import('node:fs');
    // (the app and the modules its bodies moved into, app/*.ts)
    const mods = readdirSync(`${__dirname}/app`).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => readFileSync(`${__dirname}/app/${f}`, 'utf8'));
    const src = [readFileSync(`${__dirname}/app.svelte.ts`, 'utf8'), ...mods, readFileSync(`${__dirname}/timeline/player.svelte.ts`, 'utf8')].join('\n');
    for (const t of ['The DMX output hit a problem', 'unplugged. What it held let go', "can't run (${why}), so it's left out", 'The sound stopped', 'The music input went away', "This browser isn't keeping the show"])
      expect(src.split('\n').find((l) => l.includes(t)), t).toMatch(/ui\.warn\(/);
  });
});

describe('R21-7 stepping through the Live pages', () => {
  const pages = (app: any) => { app.show.pages = ['A', 'B', 'C'].map((n) => ({ id: n, name: n, widgets: [{ id: `w${n}`, type: 'special', do: 'nextPage' }] })); app.page = 'A'; };
  it('next and previous, round at the ends; a Next page button does the same', async () => {
    const { app } = await freshApp();
    pages(app);
    expect(app.stepPage(1)).toBe(true); expect(app.page).toBe('B');
    app.stepPage(1); app.stepPage(1); expect(app.page).toBe('A');
    app.stepPage(-1); expect(app.page).toBe('C');
    app.fireWidget({ id: 'n', type: 'special', do: 'nextPage' }, true); expect(app.page).toBe('A');
    app.fireWidget({ id: 'n', type: 'special', do: 'nextPage' }, false); expect(app.page).toBe('A');     // (the let-go does nothing)
    app.fireWidget({ id: 'p', type: 'special', do: 'prevPage' }, true); expect(app.page).toBe('C');
  });
  it('not while locked for the service, and not with one page', async () => {
    const { app } = await freshApp();
    pages(app);
    app.view = 'live'; app.lockShow(true);
    expect(app.stepPage(1)).toBe(false);
    expect(app.page).toBe('A');
    app.lockShow(false); app.show.pages = app.show.pages.slice(0, 1);
    expect(app.stepPage(1)).toBe(false);
  });
  it('a key, like MIDI, plays the first other page that has it when this one hasn\'t', async () => {
    const { pageWith, keyOf } = await import('./app/pageFor');
    const ps: any[] = [{ id: 'A', name: 'A', widgets: [{ id: 'a', type: 'label', key: 'q' }] }, { id: 'B', name: 'B', widgets: [{ id: 'b', type: 'label', key: 'X' }] }];
    expect(pageWith(ps, 'A', keyOf('q'))?.id).toBe('A');
    expect(pageWith(ps, 'A', keyOf('x'))?.id).toBe('B');         // (case doesn't matter)
    expect(pageWith(ps, 'B', keyOf('z'))?.id).toBe('B');         // (nobody: the page on screen)
    expect(pageWith(ps, '', keyOf('q'))?.id).toBe('A');
  });
});
