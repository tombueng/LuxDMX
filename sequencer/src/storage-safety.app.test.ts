// @vitest-environment happy-dom
// The show library when the browser's storage lets the app down (review 38): the store full while
// localStorage has room (R38-1), the store cleared by the browser (R38-2), guest mode and the house
// show (R38-3, R38-4), the versions store full (R38-5), a backup that brings back what matters
// (R38-6), asking the browser again to keep the shows (R38-7), a backup that leaves a show out (R38-11).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

// The shows store (IndexedDB, which happy-dom hasn't got) as a map, kept over a "reload"; `full`
// makes it refuse writes the way a full disk does (after it opened fine), `unreadable` one show's read
type Rec = { id: string; name: string; modified: string; fixtures: number; cues: number; thumb: string; json: string };
let db = new Map<string, Rec>();
const st = { full: false, unreadable: '' };
function memoryStore() {
  vi.doMock('./store/shows', () => ({
    setOnBlocked: () => {},
    storeOpened: () => true,
    listShows: async () => [...db.values()].map(({ json: _j, ...m }) => m).sort((a, b) => b.modified.localeCompare(a.modified)),
    readShow: async (id: string) => { if (id === st.unreadable) throw new Error('read failed'); return db.get(id)?.json; },
    writeShow: async (m: Omit<Rec, 'json'>, json: string) => { if (st.full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); db.set(m.id, { ...m, json }); },
    deleteShow: async (id: string) => { db.delete(id); },
    listMyTypes: async () => [],
    saveMyType: async () => {},
    deleteMyType: async () => {},
  }));
}
let saved: { blob: Blob; name: string } | null = null;
beforeEach(() => {
  db = new Map(); st.full = false; st.unreadable = ''; saved = null;
  (URL as any).createObjectURL = (b: Blob) => { saved = { blob: b, name: '' }; return 'blob:x'; };
  (URL as any).revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { if (saved) saved.name = this.download; });
});
afterEach(() => { vi.doUnmock('./store/shows'); vi.doUnmock('./store/versions'); vi.restoreAllMocks(); delete (navigator as any).storage; });
const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
async function answer(ui: any, v: 'ok' | 'other' | null, o: { q?: any } = {}) {
  for (let i = 0; i < 400 && !ui.question; i++) await new Promise((r) => setTimeout(r, 0));
  const q = ui.question; ui.question = null;
  o.q = q;
  q.done(v === 'other' ? 'other' : v === 'ok' ? '' : null);
  return q.title as string;
}
// two shows in the store, "Church" open
async function twoShows() {
  memoryStore();
  const h = await freshApp();
  smallShow(h.app); h.app.show.meta.name = 'Bar'; h.app.checkpoint(); await h.app.flushSave(); await settle();
  const bar = h.app.showId;
  const { freshShow } = await import('./app/persist.svelte');
  const s = freshShow(); s.meta.name = 'Church';
  await h.app.startShow(s);
  smallShow(h.app); await h.app.flushSave(); await settle();
  const { ui } = await import('./ui/ui.svelte');
  return { ...h, bar, church: h.app.showId, ui };
}

describe('R38-1 the store full, localStorage with room', () => {
  it('not "saved": said loud; opening another show keeps it aside; opening it again brings the edit back', async () => {
    const { app, bar, church, ui } = await twoShows();
    st.full = true;
    app.show.cueLists[0].cues[0].name = 'EDIT-UNDER-QUOTA'; app.checkpoint(); await app.flushSave(); await settle();
    expect(app.saved).toBe(false);
    expect(app.saveFailed).toBe(true);
    expect(app.quickOnly).toBe(true);
    expect(ui.said).toContain("The browser's storage is full: this show's changes are only in a quick copy, not really saved");
    expect(ui.warns.find((w: any) => w.text.includes('quick copy'))?.action?.label).toBe('Back up all shows');
    // another show: the edit goes aside, not under the other show's quick copy
    await app.openShow(bar);
    expect(localStorage.getItem('luxdmx.seq.aside.' + church)).toContain('EDIT-UNDER-QUOTA');
    expect(ui.said).toContain('is kept aside');
    expect(app.shows.find((m: any) => m.id === church)).toBeTruthy();
    await app.openShow(church);
    expect(app.show.cueLists[0].cues[0].name).toBe('EDIT-UNDER-QUOTA');
    // room again (a show deleted): it goes into the store, nothing aside any more, "saved"
    st.full = false;
    await app.retryKeep(); await settle();
    expect(db.get(church)!.json).toContain('EDIT-UNDER-QUOTA');
    expect(localStorage.getItem('luxdmx.seq.aside.' + church)).toBeNull();
    expect(app.saved).toBe(true);
    expect(app.quickOnly).toBe(false);
  });
  it('a show kept aside goes back into the store once another save works; a backup has it meanwhile', async () => {
    const { app, bar, church } = await twoShows();
    st.full = true;
    app.show.cueLists[0].cues[0].name = 'ASIDE'; app.checkpoint(); await app.flushSave(); await settle();
    await app.openShow(bar);
    await app.backupAll();
    const { readBackup } = await import('./store/backup');
    const b = readBackup(new Uint8Array(await saved!.blob.arrayBuffer()));
    expect(b.shows.find((s) => s.id === church)!.json).toContain('ASIDE');
    st.full = false;
    app.show.cueLists[0].cues[0].fade = 3; app.checkpoint(); await app.flushSave(); await settle(20);
    expect(db.get(church)!.json).toContain('ASIDE');
    expect(localStorage.getItem('luxdmx.seq.aside.' + church)).toBeNull();
  });
  it('no room to keep it aside either: asked; Stay on this show stays', async () => {
    const { app, bar, church, ui } = await twoShows();
    st.full = true;
    app.show.cueLists[0].cues[0].name = 'NOWHERE'; app.checkpoint(); await app.flushSave(); await settle();
    const set = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (k.startsWith('luxdmx.seq.aside.')) throw new DOMException('full', 'QuotaExceededError'); return set(k, v); });
    const p = app.openShow(bar);
    expect(await answer(ui, 'other')).toBe('"Church" isn\'t saved');
    await p;
    expect(app.showId).toBe(church);
    expect(app.show.cueLists[0].cues[0].name).toBe('NOWHERE');
  });
});

describe('R38-2 the browser cleared the store', () => {
  it('a start that finds shows gone says what (the shows, the pinned versions) and that the open show came back', async () => {
    const { app, bar, ui } = await twoShows();
    await app.keepVersionNow('Normal Sunday'); await app.versions.settled(); await app.versions.refresh();
    await app.refreshShows();
    expect(JSON.parse(localStorage.getItem('luxdmx.seq.showsHere')!).data.map((k: any) => k.name).sort()).toEqual(['Bar', 'Church']);
    // eviction: the store empty, localStorage (with the open show's quick copy) still there
    db = new Map();
    const b = await freshApp({ keepStorage: true });
    await settle();
    expect(b.app.lost).toMatchObject({ shows: ['Bar'], pinned: ['Normal Sunday'], open: 'Church' });
    const { lostText } = await import('./app/persist.svelte');
    expect(lostText(b.app.lost)).toContain('Gone from here: the show "Bar", the versions of every show, the pinned version "Normal Sunday" and the songs kept here.');
    expect(lostText(b.app.lost)).toContain('The open show "Church" came back from its quick copy. Open a backup file to bring the rest back.');
    // said again next start until it's acknowledged; deleting a show here isn't "cleared"
    b.app.forgetLost();
    expect(localStorage.getItem('luxdmx.seq.lost')).toContain('null');
    void bar; void ui;
  });
  it('a show deleted here is not reported as cleared', async () => {
    const { app, bar } = await twoShows();
    await app.deleteShow(bar);
    const b = await freshApp({ keepStorage: true });
    await settle();
    expect(b.app.lost).toBeNull();
  });
});

describe('R38-3 and R38-4 guest mode and the house show', () => {
  it('the house show can\'t be deleted, renamed or replaced by a guest; deleting another show keeps the house version', async () => {
    const { app, bar, church, ui } = await twoShows();
    expect(await app.guest.start({ record: true, patch: false, boxes: false, lists: true, safety: false }, 'Normal Sunday', '1234')).toBe(true);
    expect(await app.deleteShow(church)).toBe(false);
    expect(ui.said).toContain('Guest mode: the house show "Church" can\'t be deleted');
    expect(db.has(church)).toBe(true);
    await app.renameShow(church, 'Mine now');
    expect(app.show.meta.name).toBe('Church');
    // Go back to an older version: refused for the house show while a guest is on
    const v = app.versions.list[0];
    expect(await app.restoreVersion(v.id)).toBe(false);
    // a backup's copy of the house show: only Keep both or Cancel
    await app.backupAll();
    const bytes = new Uint8Array(await saved!.blob.arrayBuffer());
    app.show.cueLists[0].cues[0].name = 'GUEST WORK'; app.checkpoint(); await app.flushSave(); await settle();
    const p = app.restoreBackup(bytes), o: { q?: any } = {};
    expect(await answer(ui, null, o)).toBe('"Church" is here already');
    expect(o.q.body).toContain("It's the house show of guest mode: it can't be replaced while a guest is on");
    expect(o.q.other).toBeUndefined();                     // (no Replace it)
    const r = await p;
    expect(r.replaced).toEqual([]);
    expect(app.show.cueLists[0].cues[0].name).toBe('GUEST WORK');
    // another show deleted: the house version stays (deleteVersions keeps it)
    await app.deleteShow(bar);
    await app.versions.refresh();
    expect(app.versions.list.some((x: any) => x.id === app.guest.state.version)).toBe(true);
  });
  it('the house version gone: the guard stays on with the show as it is, and End with the PIN always ends, keeping the show', async () => {
    const { app, ui } = await twoShows();
    await app.guest.start({ record: true, patch: false, boxes: false, lists: false, safety: false }, 'Normal Sunday', '1234');
    // the versions are gone (a private window reloaded, the browser cleared them)
    const store = await import('./store/versions');
    await store.deleteVersions(app.showId);
    const h = await freshApp({ keepStorage: true });
    await settle(20);
    const g = h.app.guest;
    expect(g.on).toBe(true);
    expect(g.missing).toBe(true);
    const { ui: ui2 } = await import('./ui/ui.svelte');
    expect(ui2.said).toContain("isn't in this browser any more");
    // the guard: a guest's patch change is put back to the show as it was
    const a0 = h.app.show.fixtures[0].address;
    h.app.show.fixtures[0].address = 400; h.app.checkpoint();
    expect(h.app.show.fixtures[0].address).toBe(a0);
    // End with the right PIN: ends, nothing put back, said
    h.app.show.cueLists[0].cues[0].fade = 7; h.app.checkpoint();         // (the house list: put back by the guard too)
    expect(h.app.show.cueLists[0].cues[0].fade).toBe(0);
    const before = JSON.stringify(h.app.show);
    const p = g.end();
    for (let i = 0; i < 200 && !ui2.question; i++) await new Promise((r) => setTimeout(r, 0));
    ui2.question!.done('1234'); ui2.question = null;
    expect(await p).toBe(true);
    expect(g.on).toBe(false);
    expect(JSON.stringify(h.app.show)).toBe(before);
    expect(ui2.said).toContain('Guest mode ended. The house version "Normal Sunday" isn\'t in this browser any more');
    void ui;
  });
});

describe('R38-5 the versions store full', () => {
  it('Go back to a version asks when the show as it is can\'t be kept, and never claims it was', async () => {
    const real = await vi.importActual<typeof import('./store/versions')>('./store/versions');
    const full = { on: false };
    vi.doMock('./store/versions', () => ({ ...real, putVersion: (m: any, t: string) => (full.on ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : real.putVersion(m, t)) }));
    const { app, ui } = await twoShows();
    await app.keepVersionNow('Normal Sunday'); await app.versions.settled(); await app.versions.refresh();
    const pinned = app.versions.list.find((v: any) => v.pinned);
    app.show.cueLists[0].cues[0].name = 'THIS WEEK'; app.checkpoint();
    full.on = true;
    // Cancel: nothing changes
    let p = app.restoreVersion(pinned.id);
    expect(await answer(ui, null)).toBe("Couldn't keep the show as it is now");
    expect(await p).toBe(false);
    expect(app.show.cueLists[0].cues[0].name).toBe('THIS WEEK');
    // Go back anyway: done, and the toast says it wasn't kept
    p = app.restoreVersion(pinned.id);
    await answer(ui, 'other');
    expect(await p).toBe(true);
    expect(app.show.cueLists[0].cues[0].name).not.toBe('THIS WEEK');
    expect(ui.toastText).toContain("The show as it was couldn't be kept (the storage is full)");
    expect(ui.toastText).not.toContain('is kept as a version');
    expect(app.versions.failed).toBeGreaterThan(0);
  });
  it('automatic versions that fail are said once; the oldest automatic ones make room first', async () => {
    const store = await import('./store/versions');
    // (memory store: three automatic versions and a pinned one of a show)
    for (let i = 0; i < 3; i++) await store.putVersion({ id: `va${i}`, show: 's-x', at: `2026-01-0${i + 1}T00:00:00Z`, why: 'timed', name: 'X', cues: 0, fixtures: 0, sum: `s${i}` }, `{"n":${i}}`);
    await store.putVersion({ id: 'vp', show: 's-x', at: '2026-01-01T00:00:00Z', why: 'hand', name: 'X', cues: 0, fixtures: 0, sum: 'p', pinned: true }, '{}');
    expect(await store.makeRoom()).toBe(2);
    const left = (await store.listVersions('s-x')).map((v) => v.id).sort();
    expect(left).toEqual(['va2', 'vp']);
  });
});

describe('R38-6 a backup brings back what matters', () => {
  it('the pinned versions, Stay on this version and Dim, and the show that was open, in place of a blank one', async () => {
    const { app, church } = await twoShows();
    await app.keepVersionNow('Normal Sunday'); await app.versions.settled();
    localStorage.setItem('luxdmx.seq.holdUpdates', JSON.stringify({ v: 1, data: true }));
    const { ui } = await import('./ui/ui.svelte');
    ui.setDim(true);
    await app.backupAll();
    const bytes = new Uint8Array(await saved!.blob.arrayBuffer());
    const { readBackup } = await import('./store/backup');
    const b = readBackup(bytes);
    expect(b.versions!.map((v) => v.meta.label)).toEqual(['Normal Sunday']);
    expect(b.settings).toMatchObject({ holdUpdates: true, dim: true });
    expect(b.open).toBe(church);
    expect(b.older).toBeUndefined();
    // everything cleared: a blank app, then the backup
    db = new Map();
    const h = await freshApp();
    const { ui: ui2 } = await import('./ui/ui.svelte');
    expect(ui2.dim).toBe(false);
    await h.app.restoreBackup(bytes);
    await settle();
    expect(h.app.showId).toBe(church);
    expect(h.app.show.meta.name).toBe('Church');
    expect(h.app.shows.map((m: any) => m.name).sort()).toEqual(['Bar', 'Church']);
    await h.app.versions.refresh();
    expect(h.app.versions.list.filter((v: any) => v.pinned).map((v: any) => v.label)).toEqual(['Normal Sunday']);
    expect(ui2.dim).toBe(true);
    expect(JSON.parse(localStorage.getItem('luxdmx.seq.holdUpdates')!).data).toBe(true);
    expect(ui2.said).toContain('1 pinned version back');
    expect(ui2.said).toContain('"Church" is open, as it was when the backup was made');
  });
  it('a backup from before (no versions, no settings) still opens, and says what it hasn\'t got', async () => {
    memoryStore();
    const h = await freshApp();
    const { strToU8, zipSync } = await import('fflate');
    const { emptyShow, serializeShow } = await import('./model/format');
    const s = emptyShow('Old one');
    const zip = zipSync({ 'shows/Old one.luxdmx.json': strToU8(serializeShow(s)), 'backup.json': strToU8(JSON.stringify({ format: 'luxdmx-backup', version: 1, made: '2026-01-01T00:00:00Z', shows: [{ id: 's-old', name: 'Old one', file: 'shows/Old one.luxdmx.json' }] })) });
    const r = await h.app.restoreBackup(zip);
    expect(r.added).toEqual(['Old one']);
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.said).toContain('(An older backup: no versions or settings in it.)');
  });
  it('songs and venues, when asked for, go in and come back', async () => {
    memoryStore();
    const songs = new Map<string, Blob>();
    vi.doMock('./store/audio', async (orig) => ({ ...(await orig<object>()), getSong: async (k: string) => songs.get(k), putSong: async (k: string, b: Blob) => { songs.set(k, b); }, getModel: async () => undefined, putModel: async () => {} }));
    const h = await freshApp();
    smallShow(h.app);
    const { contentKey } = await import('./store/audio');
    const blob = new Blob([new Uint8Array([1, 2, 3, 4, 5])]);
    const key = await contentKey(blob);
    songs.set(key, blob);
    h.app.show.meta.name = 'Hymns';
    h.app.show.timeline = { items: [], audio: { name: 'Hymn.mp3', store: key } } as any;
    h.app.checkpoint(); await h.app.flushSave(); await settle();
    const r = await h.app.backupAll({ media: true });
    expect(r.songs).toBe(1);
    const bytes = new Uint8Array(await saved!.blob.arrayBuffer());
    songs.clear(); db = new Map();
    const h2 = await freshApp();
    await h2.app.restoreBackup(bytes);
    expect(songs.get(key)?.size).toBe(5);
    expect(h2.app.show.meta.name).toBe('Hymns');            // (it was open: it's open again)
    vi.doUnmock('./store/audio');
  });
});

describe('R38-7 asking the browser again to keep the shows', () => {
  it('asked at the first start, then again after a few starts or days, on install, when Shows is opened an hour later; never when denied', async () => {
    const persist = vi.fn(async () => false);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted: async () => false, persist } });
    memoryStore();
    await freshApp(); await settle();
    expect(persist).toHaveBeenCalledTimes(1);
    const k = await import('./store/keepStorage');
    // a reload right away: not again
    for (let i = 0; i < 3; i++) { await freshApp({ keepStorage: true }); await settle(); }
    expect(persist).toHaveBeenCalledTimes(1);
    // the fifth start since: again
    await freshApp({ keepStorage: true }); await settle();
    await freshApp({ keepStorage: true }); await settle();
    expect(persist).toHaveBeenCalledTimes(2);
    const h = await freshApp({ keepStorage: true }); await settle();
    expect(await h.app.keepShows('shows')).toBe(false);       // (asked a moment ago: not again)
    expect(persist).toHaveBeenCalledTimes(2);
    expect(await h.app.keepShows('install')).toBe(false);
    expect(persist).toHaveBeenCalledTimes(3);
    const { STORAGE_ASKED } = await import('./store/kept');
    STORAGE_ASKED.set({ at: Date.now() - 2 * 36e5, starts: 0 });
    await h.app.keepShows('shows');
    expect(persist).toHaveBeenCalledTimes(4);
    expect(k.askAgain('start', Date.now() + 4 * 864e5)).toBe(true);
    // denied (Firefox asked and was told no): never asked again
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'denied' }) } });
    await h.app.keepShows('install');
    expect(persist).toHaveBeenCalledTimes(4);
    delete (navigator as any).permissions;
  });
});

describe('R38-11 a show the backup can\'t read', () => {
  it('is named, and not marked as backed up', async () => {
    const { app, bar } = await twoShows();
    st.unreadable = bar;
    const r = await app.backupAll();
    expect(r.left).toEqual(['Bar']);
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.said).toContain('Not in the backup: "Bar" couldn\'t be read from this browser');
    expect(app.fileSaved[bar]).toBeUndefined();
  });
});
