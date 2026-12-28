import { emptyShow, parseShow, serializeFrom, serializeShow, usedFeatures } from '../model/format';
import { type Resolved, type Show } from '../model/types';
import { addStandardPresets, standardPresets } from '../content/presets';
import { fitLook } from '../engine/render';
import { listShows, readShow, writeShow, storeOpened, deleteShow as dbDelete, type ShowMeta } from '../store/shows';
import { allAside, asideIds, dropAside, getAside, putAside } from '../store/aside';
import { askToKeep, type Moment } from '../store/keepStorage';
import { ui } from '../ui/ui.svelte';
import { deleteVersions } from '../store/versions';
import { CURRENT_SHOW, LOST, SHOWS_HERE, TAB_SHOW } from '../store/kept';
import { stageSvg } from '../ui/thumb';
import { newId } from './ids';
import { basedOnOf } from '../model/variant';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

// The open show's quick copy in localStorage, and whose it is (the id of the show it belongs to)
export const KEY = 'luxdmx.seq.show';
export const KEY_ID = 'luxdmx.seq.show.id';
// a show file bigger than this (compact) is downloaded compact, not laid out for reading
export const PRETTY_MAX = 1_000_000;
// A new show: the standard presets, and effects that move every head the same way (shows from before
// keep moving theirs as they were made)
export function freshShow() { const s = emptyShow(); addStandardPresets(s); s.settings.stageMoves = true; s.meta.id = newId('show'); return s; }
// A quick fingerprint of a saved show (FNV-1a over the text): two tabs tell whether they hold the same.
// (not counting when it was saved: a save stamps meta.modified, the show is the same)
export function textSum(text: string) {
  const t = text.replace(/"modified":"[^"]*"/, '').replace(/,"changed":"[^"]*"/, '');   // (with its comma: the show on screen doesn't carry it, its saves do)
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return `${t.length}:${h >>> 0}`;
}


export function markDirty(app: App, delay = 350, thread = true) {
  if (thread) app.thread.showChanged();
  if (!thread) app.savePending = true;
  clearTimeout(app.dirtyTimer);
  app.dirtyTimer = setTimeout(() => app.checkpoint(true), delay);
  app.saveDue = true;
}

export function persist(app: App, json: string, now = false): Promise<void> {
  app.saved = false;
  app.pendingSave = json;
  // (what the stored copy's text needs besides it, taken now, while the show is the one in it)
  const s = app.show;
  app.pendingHead = { json, used: usedFeatures(s, json),
    head: { format: s.format, formatVersion: s.formatVersion, minReaderVersion: s.minReaderVersion, requiredFeatures: s.requiredFeatures && [...s.requiredFeatures], meta: $state.snapshot(s.meta) as Show['meta'] } };
  if (now) return flushSave(app);
  if (app.saveSoon === undefined) {
    // (after the frame the change is drawn in, when the page has a moment (a busy one: within a
    // second); a hidden tab draws no frames: the timer then. Edits that come quicker than that are
    // one write, of the newest.)
    app.saveSoon = setTimeout(() => flushSave(app), 1000);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(() => flushSave(app), { timeout: 1000 });
      else setTimeout(() => flushSave(app), 0);
    });
  }
  return Promise.resolve();
}

export function flushSave(app: App): Promise<void> {
  clearTimeout(app.saveSoon); app.saveSoon = undefined;
  const json = app.pendingSave;
  if (json === null) return Promise.resolve();
  app.pendingSave = null;
  return writeNow(app, json);
}

export async function writeNow(app: App, json: string) {
  const n = ++app.writes;
  app.saved = false;
  const text = storedText(app, json);
  // (the show it's of, taken with its text: after the wait below another show may be open, and its
  // id got the old show's text, review 13)
  const meta = metaOf(app);
  const local = setLocal(app, text);
  const seen = app.otherSaves;
  if (app.otherNewer) app.keeping ??= keepOther(app);
  if (app.keeping) await app.keeping;
  try {
    await writeShow(meta, text);
    dropAside(meta.id);                       // (the store has it again: nothing kept aside for it, R38-1)
    if (n === app.writes) {
      if (app.quickOnly) ui.toast(`"${meta.name}" is kept by the browser again`, 5000);
      app.saved = true; app.saveFailed = false; app.quickOnly = false; app.saidSaveFailed = false; app.savedAt = Date.now();
    }    // an older write finishing late doesn't count
    if (app.otherSaves === seen) app.otherNewer = false;    // (this one's is the newer now; the other tab hears so)
    app.channel?.postMessage({ saved: meta.id, tab: app.tabId, sum: textSum(text) });
    refreshShows(app);
    void keepShows(app);
    if (allAside().length) void keepAsideShows(app);
  } catch {
    if (n !== app.writes) return;
    if (!storeOpened()) {
      // No IndexedDB at all (a private window that blocks it): the localStorage copy is the store,
      // as it always was. Neither (blocked as well): nothing is kept, and that's said.
      app.saved = local; app.saveFailed = !local;
      if (!local && !app.saidSaveFailed) { app.saidSaveFailed = true; warnNotKept(12000); }
      return;
    }
    // The store refused it (full, R38-1): "saved" only means kept by the store. What localStorage
    // took is a quick copy that the next show would write over: it's kept aside when another show
    // opens (leaveQuickOnly), and said, loud, with the way out.
    app.saved = false; app.saveFailed = true; app.quickOnly = local;
    // (tried again in a minute, edits or not: room may come back by itself, another tab freeing some)
    clearTimeout(app.retryTimer);
    app.retryTimer = setTimeout(() => { if (app.saveFailed && app.pendingSave === null) void persist(app, app.lastSnap, true); }, RETRY_MS);
    if (!app.saidSaveFailed) {
      app.saidSaveFailed = true;
      const backup = { label: 'Back up all shows', run: () => app.backupAll() };
      if (local) ui.warn(QUICK_ONLY, 30000, backup); else warnNotKept(30000, backup);
    }
  }
}

const warnNotKept = (ms: number, action?: { label: string; run: () => unknown }) => ui.warn("This browser isn't keeping the show (its storage is full or blocked). Save it as a file: Shows, Save as file.", ms, action);
export const RETRY_MS = 60_000;
export const QUICK_ONLY = "The browser's storage is full: this show's changes are only in a quick copy, not really saved. Back up all shows now, then free some space in Shows (old shows, unused songs).";

// The open show is only in its quick copy (R38-1): before another show opens it's put aside under
// its own key. False: there wasn't room for that either and the person chose to stay.
export async function leaveQuickOnly(app: App): Promise<boolean> {
  if (!app.quickOnly) return true;
  await flushSave(app);
  if (!app.quickOnly) return true;            // (the store took it after all)
  let text: string | null = null;
  try { text = localStorage.getItem(KEY_ID) === app.showId ? localStorage.getItem(KEY) : null; } catch { text = null; }
  if (putAside(metaOf(app), text ?? storedText(app, app.lastSnap))) {
    ui.toast(`"${app.show.meta.name}" is kept aside (the browser's storage is full): it comes back as it is when you open it again. A backup is still the safe way.`, 9000);
    app.quickOnly = false; app.saveFailed = false; app.saidSaveFailed = false;
    return true;
  }
  const c = await ui.choose(`"${app.show.meta.name}" isn't saved`,
    "The browser's storage is full, and there's no room to keep this show's changes aside either. Opening another show now loses them. Save it as a file first?",
    'Save as file, then go on', 'Stay on this show');
  if (c !== 'ok') return false;
  app.exportShow();
  return true;
}

// Shows kept aside go back into the store when it has room again (after a save worked, a show
// deleted, space freed); each that goes in is no longer aside.
export async function keepAsideShows(app: App) {
  let back = 0;
  for (const a of allAside()) {
    if (a.meta.id === app.showId) { dropAside(a.meta.id); continue; }       // (the open show's own saves have it)
    try { await writeShow(a.meta, a.text); dropAside(a.meta.id); back++; } catch { break; }
  }
  if (back) { await refreshShows(app); ui.toast(`${back === 1 ? 'A show that was kept aside is' : `${back} shows that were kept aside are`} saved in the browser again`, 5000); }
}

// A show that isn't open written: into the store, or (it's kept aside and the store is still full)
// aside again with the change
async function writeOrAside(meta: ShowMeta, text: string) {
  try { await writeShow(meta, text); dropAside(meta.id); } catch (e) { if (!getAside(meta.id) || !putAside(meta, text)) throw e; }
}

// The show's text: kept aside (newer than the store's, R38-1) or from the store
export async function readBest(id: string): Promise<string | undefined> { return getAside(id)?.text ?? await readShow(id); }

export async function keepOther(app: App) {
  const of = app.showId;
  try {
    const text = await readShow(of);
    if (!text) return;
    const s = parseShow(text), first = app.otherCopy?.show !== of;
    if (first) app.otherCopy = { show: of, id: newId('s') };
    s.meta.name = `${s.meta.name || 'Untitled'} (from the other tab)`;
    s.meta.id = newId('show');
    await writeShow(metaOf(app, s, app.otherCopy!.id), serializeShow(s));
    if (first) ui.toast(`This show was changed in another tab too. Yours is saved now, the other one is kept in Shows: "${s.meta.name}".`, 12000, { label: 'Open Shows', run: () => { ui.modal = 'shows'; } });
  } catch { /* no store: the save itself says it */ }
}

// the show as its file text, with when it last changed (the show on screen keeps its old meta).
// A file to download is laid out for reading, unless the show is big (over a megabyte compact:
// a pixel wall with a colour per pixel; laid out it's three times that, and nobody reads it by hand).
export function fileText(app: App, show: Show = JSON.parse(app.showJson()), pretty = true): string {
  show.meta.changed = app.changedAt;
  return serializeShow(show, pretty && app.lastSnap.length < PRETTY_MAX);
}

export function storedText(app: App, json: string): string {
  const h = app.pendingHead?.json === json ? app.pendingHead : null;
  return (h && serializeFrom(json, h.head, h.used, { changed: app.changedAt })) || fileText(app, JSON.parse(json), false);
}

// the show for paper: with when it was really last saved (it said when it was opened)
export function forPaper(app: App): Show {
  const s = $state.snapshot(app.show) as Show;
  if (app.savedAt) s.meta = { ...s.meta, modified: new Date(app.savedAt).toISOString() };
  return s;
}

// The quick copy, labelled with its show. If it doesn't fit, there's no copy at all rather than an
// old one (IndexedDB has the show either way). A show too big for it (localStorage holds about 5 M
// characters a site, R46-12) is said, once a show, and in Shows' In this browser for as long as it
// lasts: the quick copy is what brings the open show back when the browser clears IndexedDB (R38-2).
// (a text as long as one that didn't fit isn't tried again: 5 MB written for nothing, on every save)
let tooBigFrom = Infinity;
const toldBig = new Set<string>();
export function setLocal(app: App, text: string) {
  if (text.length < tooBigFrom) {
    try { localStorage.setItem(KEY_ID, app.showId); localStorage.setItem(KEY, text); app.quickBig = 0; return true; }
    catch (e) { if ((e as DOMException)?.name === 'QuotaExceededError' && text.length > QUICK_ROOM_FROM) tooBigFrom = text.length; }
  }
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_ID); } catch { /* blocked */ }
  app.quickBig = text.length > QUICK_ROOM_FROM ? text.length : 0;
  if (app.quickBig) {
    if (!toldBig.has(app.showId)) { toldBig.add(app.showId); ui.warn(quickBigText(text.length), 15000, { label: 'Back up all shows', run: () => app.backupAll() }); }
  }
  return false;
}
// (under this a refused quick copy is the storage being full or blocked, said as that: R38-1)
const QUICK_ROOM_FROM = 2_000_000;
export const quickBigText = (n: number) => `This show is too big for the browser's quick copy (${(n / 1e6).toFixed(1)} MB, about 5 fit). It's saved, but if the browser clears its storage the quick copy can't bring it back: keep a file backup.`;

export function metaOf(app: App, show = app.show, id = app.showId): ShowMeta {
  return {
    id, name: show.meta.name || 'Untitled', modified: (show === app.show ? app.changedAt : show.meta.changed) || new Date().toISOString(), ...(show.meta.id ? { sid: show.meta.id } : {}), fixtures: show.fixtures.length,
    ...(show.meta.client ? { client: show.meta.client } : {}), ...(show.meta.created ? { created: show.meta.created } : {}),
    cues: show.cueLists.reduce((n, l) => n + l.cues.length, 0), thumb: stageSvg(show.fixtures, fittedLook(app), app.kinds, 160, 90, false, (id) => app.placesOf(id), (id) => app.caps(id).cells),
  };
}

// The look without the masters, drawn the way each light can really show it (for pictures).
export function fittedLook(app: App) {
  const out: Record<string, Resolved> = {};
  for (const [id, v] of Object.entries(app.look)) { const c = { ...v }; fitLook(c, app.caps(id), !!v.color); out[id] = c; }
  return out;
}

export async function refreshShows(app: App) {
  let l: ShowMeta[], ok = true;
  try { l = await listShows(); } catch { l = []; ok = false; }
  // (what the store has, for the next start to tell what the browser cleared, R38-2)
  if (ok && app.clearedChecked) noteShowsHere(l);
  // (shows kept aside, R38-1: their own newer card, or a card of their own when the store never had them)
  const aside = allAside();
  if (aside.length) { const by = new Map(aside.map((a) => [a.meta.id, a.meta])); l = [...aside.filter((a) => !l.some((m) => m.id === a.meta.id)).map((a) => a.meta), ...l.map((m) => by.get(m.id) ?? m)]; }
  app.shows = l;
  if (app.shows.length) void keepShows(app);
}

// ---- the browser cleared the store (R38-2). Chrome clears a site's IndexedDB when the disk runs
// short (localStorage stays), Safari after a week unvisited: the open show comes back from its
// quick copy and looks fine, and the other shows, every version and the pinned house version were
// gone without a word. What the store had is noted in localStorage at every listing; a start that
// finds shows missing that nobody here deleted says so, plainly, with the way back (a backup).
export function noteShowsHere(l: ShowMeta[]) {
  const was = new Map(SHOWS_HERE.get().map((k) => [k.id, k]));
  SHOWS_HERE.set(l.slice(0, 500).map((m) => ({ id: m.id, name: m.name, ...(was.get(m.id)?.pinned?.length ? { pinned: was.get(m.id)!.pinned } : {}) })));
}
// the open show's pinned versions, by name (the house version, ones kept by hand)
export function notePinned(show: string, labels: string[]) {
  const l = SHOWS_HERE.get(), k = l.find((x) => x.id === show);
  if (!k || (k.pinned ?? []).join('\n') === labels.join('\n')) return;
  if (labels.length) k.pinned = labels.slice(0, 20); else delete k.pinned;
  SHOWS_HERE.set(l);
}
export async function checkCleared(app: App, openFromCopy: boolean) {
  try {
    const known = SHOWS_HERE.get();
    if (!known.length) return;
    let ids: Set<string>;
    try { ids = new Set((await listShows()).map((m) => m.id)); } catch { return; }      // (no store at all: nothing to compare)
    const aside = new Set(asideIds());
    const gone = known.filter((k) => !ids.has(k.id) && !aside.has(k.id));
    if (!gone.length) return;
    const open = gone.find((k) => k.id === app.showId && openFromCopy);
    const lost = { at: new Date().toISOString(), shows: gone.filter((k) => k !== open).map((k) => k.name), pinned: gone.flatMap((k) => (k.pinned ?? []).map((p) => (k === open ? p : `${p} (${k.name})`))), ...(open ? { open: open.name } : {}) };
    // (still said from an earlier start, not acknowledged: what's gone now comes on top)
    const before = LOST.get();
    if (before) { lost.shows = [...new Set([...before.shows, ...lost.shows])]; lost.pinned = [...new Set([...before.pinned, ...lost.pinned])]; }
    LOST.set(lost); app.lost = lost;
    void keepShows(app, 'cleared');          // (a good moment to ask the browser again, R38-7)
  } finally { app.clearedChecked = true; }
}
export function lostText(l: NonNullable<App['lost']>): string {
  const q = (xs: string[]) => { const a = xs.slice(0, 4).map((x) => `"${x}"`); const more = xs.length > 4 ? ` and ${xs.length - 4} more` : ''; return a.length > 1 && !more ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a.join(', ') + more; };
  const parts = [l.shows.length ? `${l.shows.length === 1 ? 'the show' : 'the shows'} ${q(l.shows)}` : '', 'the versions of every show', l.pinned.length ? `the pinned ${l.pinned.length === 1 ? 'version' : 'versions'} ${q(l.pinned)}` : '', 'the songs kept here'].filter(Boolean);
  return `This browser cleared what the app had saved (browsers do that when the disk runs short, or after weeks without a visit). Gone from here: ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}.${l.open ? ` The open show "${l.open}" came back from its quick copy.` : ''} Open a backup file to bring the rest back.`;
}

// the browser asked to keep the shows for good: at the first save, and again at the moments that
// change its answer (store/keepStorage.ts, R38-7)
export async function keepShows(app: App, moment: Moment = 'save') { app.storageKept = await askToKeep(moment); return app.storageKept; }

// A show with nothing in it (the blank one a first start makes, a "New blank show" never used):
// left for another one, it goes, rather than sitting in the list as an empty "New show".
export function isBlank(app: App): boolean {
  const s = app.show, std = new Set(standardPresets(emptyShow()).map((p) => p.id));
  return !s.fixtures.length && !s.groups.length && !s.effects.length && !s.pages.length && !s.outputs.devices.length
    && s.cueLists.every((l) => !l.cues.length) && s.presets.every((p) => std.has(p.id)) && !s.timeline?.items?.length && !s.timeline?.audio
    && !s.setlist && s.meta.name === emptyShow().meta.name;
}

export async function openShow(app: App, id: string) {
  const blank = id !== app.showId && isBlank(app) ? app.showId : '';
  if (!blank) app.checkpoint();             // the last edits of the open show first
  if (!blank && id !== app.showId && !await leaveQuickOnly(app)) return;
  const aside = getAside(id);
  const text = aside?.text ?? await readShow(id);
  if (!text) throw new Error('that show is gone');
  const notes: string[] = [];
  const s = parseShow(text, notes);          // throws (and nothing changes) if it can't be read
  // (a show from the list that names other boxes asks about the ones connected here, like a file
  // does: it closed the house box and the stage went dark, R32-3 for the Shows list)
  const kept = await app.keepMyBoxes(s);
  app.replaceShow(s);
  setShowId(app, id);
  if (blank) { await dbDelete(blank).catch(() => { /* the empty one stays in the list: harmless */ }); await refreshShows(app); }
  setLocal(app, text);
  // (kept aside: back into the store now if it has room; if not it's said again)
  if (aside) await persist(app, app.lastSnap, true);
  if (kept === 'mine') { app.markDirty(); const n = app.takeBoxNote(); if (!notes.length) ui.toast(`Opened "${s.meta.name}"${n}`, 8000); }
  sayRepaired(app, notes);
}

// what loading a show had to put right (format.ts), said once: nothing is fixed silently
export function sayRepaired(app: App, notes: string[]) {
  if (!notes.length) return;
  ui.toast(`Opened, with ${notes.length === 1 ? 'one thing' : `${notes.length} things`} put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}`, 10000);
}

// Save the current show first, then switch to a fresh one (blank or from a template).
export async function startShow(app: App, s: Show, saveCurrent = true, opt: { boxes?: 'connected' } = {}) {
  const blank = isBlank(app) ? app.showId : '';
  if (saveCurrent && !blank) { app.checkpoint(); if (!await leaveQuickOnly(app)) return false; } else clearTimeout(app.dirtyTimer);
  // (a name no other show here has: a template played twice is "Bar" and "Bar 2", not two "Bar"s)
  const taken = new Set(app.shows.filter((x) => x.id !== blank).map((x) => x.name)), name = s.meta.name;
  for (let n = 2; taken.has(s.meta.name); n++) s.meta.name = `${name} ${n}`;
  if (!s.meta.id) s.meta.id = newId('show');      // (its own id, from now on in every file of it)
  app.replaceShow(s, opt);
  setShowId(app, newId('s'));
  await persist(app, app.lastSnap, true);
  if (blank) { await dbDelete(blank).catch(() => { /* the empty one stays in the list: harmless */ }); await refreshShows(app); }
  return true;
}

export function setShowId(app: App, id: string) {
  void flushSave(app);                     // (what waits is the old show's: written under its own id)
  app.showId = id;
  app.schedLast = Date.now();               // another show: its timetable goes on from now (no catching up)
  // (this tab is on another show now: the others on the old one hear it's gone)
  if (app.otherTabs.size) app.sayGone();
  app.otherTab = false; app.otherNewer = false; app.otherTabs.clear();
  // (another tab playing the old show says nothing about this one: a second tab that started on the
  // show playing next door and went to one of its own couldn't go on stage, review 32)
  app.othersPlay = false;
  CURRENT_SHOW.set(id); TAB_SHOW.set(id);          // (this tab's show over a reload, R43-2; a new tab's to start with)
  app.versions.opened();
  void app.variants.look(true);
}

export async function duplicateShow(app: App, id: string) {
  if (app.guest.playOnly && app.guest.refuseHouse(id, 'copied')) return;
  const text = id === app.showId ? fileText(app) : await readBest(id);
  if (!text) return;
  const s = parseShow(text);
  // (a copy says what it's a copy of: it can take the main show's patch later, R38-10)
  if (s.meta.id) s.meta.basedOn = basedOnOf(s);
  s.meta.name = `${s.meta.name} (copy)`;
  s.meta.id = newId('show');
  await writeShow({ ...(app.shows.find((x) => x.id === id) ?? metaOf(app, s)), id: newId('s'), name: s.meta.name, modified: new Date().toISOString() }, serializeShow(s));
  await refreshShows(app);
}

// who a show is for (meta.client, R34-10): the open one as a step of its own, another one in its store
export async function setClient(app: App, id: string, client: string) {
  if (app.guest.refuseHouse(id, 'changed')) return;
  const c = client.trim().slice(0, 120);
  if (id === app.showId) { app.checkpoint(); if (c) app.show.meta.client = c; else delete app.show.meta.client; app.markDirty(0); return; }
  const text = await readBest(id);
  const m = app.shows.find((x) => x.id === id);
  if (!text || !m) return;
  const s = parseShow(text);
  if (c) s.meta.client = c; else delete s.meta.client;
  const { client: _was, ...rest } = m;
  await writeOrAside({ ...rest, ...(c ? { client: c } : {}) }, serializeShow(s));
  await refreshShows(app);
}
export async function renameShow(app: App, id: string, name: string) {
  if (app.guest.refuseHouse(id, 'renamed')) return;
  if (id === app.showId) { app.show.meta.name = name; app.checkpoint(); return; }
  const text = await readBest(id);
  const m = app.shows.find((x) => x.id === id);
  if (!text || !m) return;
  const s = parseShow(text); s.meta.name = name;
  await writeOrAside({ ...m, name }, serializeShow(s));
  await refreshShows(app);
}

// Deleting the open show switches to a new one without saving the deleted one again.
export async function deleteShow(app: App, id: string) {
  // (guest mode: the house show, and with it the house version, stay, R38-3)
  if (app.guest.refuseHouse(id, 'deleted')) return false;
  await dbDelete(id);
  dropAside(id);
  await deleteVersions(id, app.guest.state?.version).catch((e) => console.warn('LuxDMX: the deleted show\'s versions could not be removed', e));     // (they just take room)
  if (id === app.showId) { await startShow(app, freshShow(), false); }
  await refreshShows(app);
  // (its songs that no other show, version or Undo step names go too, R33-10)
  await app.freeSongSpace(true);
  await retryKeep(app);
  return true;
}

// Room was made (a show deleted, space freed, R38-1): the open show and the ones kept aside go back
// into the store, rather than waiting for the next edit
export async function retryKeep(app: App) {
  if (app.saveFailed && !app.locked) await persist(app, app.lastSnap, true);
  if (allAside().length) await keepAsideShows(app);
}
