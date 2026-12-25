import { emptyShow, mayUseCells, parseShow, serializeFrom, serializeShow, usesCells } from '../model/format';
import { type Resolved, type Show } from '../model/types';
import { addStandardPresets, standardPresets } from '../content/presets';
import { fitLook } from '../engine/render';
import { listShows, readShow, writeShow, deleteShow as dbDelete, type ShowMeta } from '../store/shows';
import { askToKeep } from '../store/keepStorage';
import { ui } from '../ui/ui.svelte';
import { deleteVersions } from '../store/versions';
import { CURRENT_SHOW } from '../store/kept';
import { stageSvg } from '../ui/thumb';
import { newId } from './ids';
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
  app.pendingHead = { json, cells: mayUseCells(json) && usesCells(s),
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
    if (n === app.writes) { app.saved = true; app.saveFailed = false; app.savedAt = Date.now(); }    // an older write finishing late doesn't count
    if (app.otherSaves === seen) app.otherNewer = false;    // (this one's is the newer now; the other tab hears so)
    app.channel?.postMessage({ saved: meta.id, tab: app.tabId, sum: textSum(text) });
    refreshShows(app);
    void keepShows(app);
  } catch {
    // IndexedDB unavailable (private mode): the localStorage copy still holds the open show. Neither
    // (the browser's storage full or blocked): nothing is kept, and that's said, not a "saving…"
    // that never ends: a show file is the way out.
    if (n !== app.writes) return;
    app.saved = local; app.saveFailed = !local;
    if (!local && !app.saidSaveFailed) {
      app.saidSaveFailed = true;
      ui.warn("This browser isn't keeping the show (its storage is full or blocked). Save it as a file: Shows, Save as file.", 12000);
    }
  }
}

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
export function fileText(app: App, show: Show = JSON.parse(JSON.stringify(app.show)), pretty = true): string {
  show.meta.changed = app.changedAt;
  return serializeShow(show, pretty && app.lastSnap.length < PRETTY_MAX);
}

export function storedText(app: App, json: string): string {
  const h = app.pendingHead?.json === json ? app.pendingHead : null;
  return (h && serializeFrom(json, h.head, h.cells, { changed: app.changedAt })) || fileText(app, JSON.parse(json), false);
}

// the show for paper: with when it was really last saved (it said when it was opened)
export function forPaper(app: App): Show {
  const s = $state.snapshot(app.show) as Show;
  if (app.savedAt) s.meta = { ...s.meta, modified: new Date(app.savedAt).toISOString() };
  return s;
}

// The quick copy, labelled with its show. If it doesn't fit, there's no copy at all rather than an
// old one (IndexedDB has the show either way).
export function setLocal(app: App, text: string) {
  try { localStorage.setItem(KEY_ID, app.showId); localStorage.setItem(KEY, text); return true; }
  catch { try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_ID); } catch { /* blocked */ } return false; }
}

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

export async function refreshShows(app: App) { try { app.shows = await listShows(); } catch { app.shows = []; } if (app.shows.length) void keepShows(app); }

// the browser asked to keep the shows for good, once (store/keepStorage.ts)
export async function keepShows(app: App) { app.storageKept = await askToKeep(); }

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
  const text = await readShow(id);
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
  if (kept === 'mine') { app.markDirty(); const n = app.takeBoxNote(); if (!notes.length) ui.toast(`Opened "${s.meta.name}"${n}`, 8000); }
  sayRepaired(app, notes);
}

// what loading a show had to put right (format.ts), said once: nothing is fixed silently
export function sayRepaired(app: App, notes: string[]) {
  if (!notes.length) return;
  ui.toast(`Opened, with ${notes.length === 1 ? 'one thing' : `${notes.length} things`} put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}`, 10000);
}

// Save the current show first, then switch to a fresh one (blank or from a template).
export async function startShow(app: App, s: Show, saveCurrent = true) {
  const blank = isBlank(app) ? app.showId : '';
  if (saveCurrent && !blank) app.checkpoint(); else clearTimeout(app.dirtyTimer);
  // (a name no other show here has: a template played twice is "Bar" and "Bar 2", not two "Bar"s)
  const taken = new Set(app.shows.filter((x) => x.id !== blank).map((x) => x.name)), name = s.meta.name;
  for (let n = 2; taken.has(s.meta.name); n++) s.meta.name = `${name} ${n}`;
  if (!s.meta.id) s.meta.id = newId('show');      // (its own id, from now on in every file of it)
  app.replaceShow(s);
  setShowId(app, newId('s'));
  await persist(app, app.lastSnap, true);
  if (blank) { await dbDelete(blank).catch(() => { /* the empty one stays in the list: harmless */ }); await refreshShows(app); }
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
  CURRENT_SHOW.set(id);
  app.versions.opened();
}

export async function duplicateShow(app: App, id: string) {
  const text = id === app.showId ? fileText(app) : await readShow(id);
  if (!text) return;
  const s = parseShow(text);
  s.meta.name = `${s.meta.name} (copy)`;
  s.meta.id = newId('show');
  await writeShow({ ...(app.shows.find((x) => x.id === id) ?? metaOf(app, s)), id: newId('s'), name: s.meta.name, modified: new Date().toISOString() }, serializeShow(s));
  await refreshShows(app);
}

// who a show is for (meta.client, R34-10): the open one as a step of its own, another one in its store
export async function setClient(app: App, id: string, client: string) {
  const c = client.trim().slice(0, 120);
  if (id === app.showId) { app.checkpoint(); if (c) app.show.meta.client = c; else delete app.show.meta.client; app.markDirty(0); return; }
  const text = await readShow(id);
  const m = app.shows.find((x) => x.id === id);
  if (!text || !m) return;
  const s = parseShow(text);
  if (c) s.meta.client = c; else delete s.meta.client;
  const { client: _was, ...rest } = m;
  await writeShow({ ...rest, ...(c ? { client: c } : {}) }, serializeShow(s));
  await refreshShows(app);
}
export async function renameShow(app: App, id: string, name: string) {
  if (id === app.showId) { app.show.meta.name = name; app.checkpoint(); return; }
  const text = await readShow(id);
  const m = app.shows.find((x) => x.id === id);
  if (!text || !m) return;
  const s = parseShow(text); s.meta.name = name;
  await writeShow({ ...m, name }, serializeShow(s));
  await refreshShows(app);
}

// Deleting the open show switches to a new one without saving the deleted one again.
export async function deleteShow(app: App, id: string) {
  await dbDelete(id);
  await deleteVersions(id).catch((e) => console.warn('LuxDMX: the deleted show\'s versions could not be removed', e));     // (they just take room)
  if (id === app.showId) { await startShow(app, freshShow(), false); }
  await refreshShows(app);
  // (its songs that no other show, version or Undo step names go too, R33-10)
  await app.freeSongSpace(true);
}
