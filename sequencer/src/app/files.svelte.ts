// Show files in and out (moved out of app.svelte.ts, R37-11): saving a show (with its songs or
// without), backups, the paperwork to print (cue sheet, patch, hookup, handover, the client's
// sheet), the patch as a spreadsheet, the exports for other programs (QLC+, MVR, DXF), and opening
// a file: a show, a show with its songs, a backup, a QLC+ workspace or an MVR rig, the same show
// already here, the boxes the file names. The app keeps a one-line method for each.
import { placeNew } from '../model/place';
import { patchCsv, planPatch, readPatchCsv, type PlanItem } from '../model/patchCsv';
import type { InstallSheet } from '../export/installSheet';
import { widgetFace } from '../ui/widgetFace';
import { parseShow, serializeShow, FormatError } from '../model/format';
import { NEWER_NOTE } from '../model/mend';
import { isFogTimer, modeOf } from '../model/library';
import { type FixtureType, type PaperField, type Show, type Widget } from '../model/types';
import { autoNext } from '../model/autoGo';
import { addStandardPresets } from '../content/presets';
import { isMachineList } from '../content/busking';
import type { QxwReport } from '../import/qxw';
import { cueSheetCsv, cueSheetHtml } from '../export/cuesheet';
import { handoverHtml, keysFor, looksOf, type Handover } from '../export/handover';
import { patchSheetHtml } from '../export/patchsheet';
import { hookupHtml, magicSheetHtml, type HookupBy } from '../export/hookup';
import { findFixture, findQlc } from '../library/catalog';
import type { MvrReport } from '../import/mvr';
import { cueNumber } from '../model/cuenum';
import { readShow, writeShow, listMyTypes } from '../store/shows';
import { isBackup, makeBackupBlob, readBackup, restoreShows, type Restored } from '../store/backup';
import { addVersion, pinnedOf } from '../store/versions';
import { holdUpdates } from '../pwa';
import { ui } from '../ui/ui.svelte';
import { featuresText, newerText } from '../ui/newerFile';
import { blobOf, bundle, isZip, keepBundled, remapStore, storedOf, unbundle, zipList } from '../store/bundle';
import { FILE_LIMITS, tooBig } from '../store/zipLimits';
import { openPaper, openPaperWhen } from '../export/paper';
import { FILE_SAVED, DEMO_SHOW, HOLD_UPDATES, START_WITH } from '../store/kept';
import { contentKey, getModel, getSong, isContentKey, putModel, putSong } from '../store/audio';
import { numberFixtures } from '../model/numbers';
import { Bridge } from '../output/bridge';
import { songSpace as spaceOfSongs, sweepSongs } from '../store/songSweep';
import { songIndex, songName, songsOf } from '../model/timeline';
import { newId } from './ids';
import { readBest, textSum } from './persist.svelte';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

export function exportShow(app: App) {
  // (its songs stay in this browser: said, with the way to take them along)
  const n = storedOf(app.show).songs.length, name = `${datedName(app.show)}.luxdmx.json`;
  ui.toast(`Saved ${name} in your downloads. On a tablet or another computer: open the app, "Open a show file" (or drop the file on it).${n ? ` Its song${n === 1 ? '' : 's'} (the audio) stay${n === 1 ? 's' : ''} in this browser: "Save with its songs" takes ${n === 1 ? 'it' : 'them'} along.` : ''}`, n ? 10000 : 6000);
  download(new Blob([app.fileText()], { type: 'application/json' }), name);
  app.markFileSaved([app.showId]);
}

// The show and its songs (and its own 3D venue) in one .zip, for another computer (store/bundle.ts)
export async function exportShowWithSongs(app: App) {
  const json = app.fileText();
  // (the songs are gone through once for their checksums, never all held at once: R33-10; a
  // gigabyte of WAVs takes a while, so how far it is is said)
  let said = -1;
  const progress = (done: number, total: number) => { const p = total ? Math.floor((done / total) * 100) : 100; if (p !== said && (p - said >= 5 || p === 100)) { said = p; ui.toast(`Packing the songs: ${p}% of ${(total / 1e6).toFixed(0)} MB`, 60000); } };
  let b: Awaited<ReturnType<typeof bundle>>;
  try { b = await bundle(json, app.show, { song: getSong, model: getModel }, progress); } catch (e) { ui.warn(`Couldn't save it with its songs: ${(e as Error).message}`, 10000); return; }
  const name = `${datedName(app.show)}.luxdmx.zip`;
  download(b.blob, name);
  app.markFileSaved([app.showId]);
  const mb = (b.blob.size / 1e6).toFixed(1);
  ui.toast(`Saved ${name} (${mb} MB) with ${b.songs} song${b.songs === 1 ? '' : 's'} in it. On another computer: "Open a show file" and pick it.${b.missing.length ? ` Not in this browser, so not in it: ${b.missing.join(', ')}.` : ''}`, 9000);
}

// The songs kept in this browser (R33-10): how much they take, and freeing the ones nothing names
// any more (no show here, no version, not the open show or its Undo steps: store/songSweep.ts)
export function inUseTexts(app: App): string[] { return [app.showJson(), app.history.top, ...app.history.texts()]; }

export function songSpace(app: App) { return spaceOfSongs(app.inUseTexts()); }

export async function freeSongSpace(app: App, quiet = false): Promise<{ removed: number; bytes: number } | undefined> {
  let r: { removed: number; bytes: number };
  try { r = await sweepSongs(app.inUseTexts()); } catch (e) { if (!quiet) ui.warn(`Nothing was freed: a show or a version here couldn't be read (${(e as Error).message})`, 8000); return undefined; }
  if (r.removed && !quiet) void app.retryKeep();          // (room again: the show not saved goes in, R38-1)
  if (r.removed || !quiet) ui.toast(r.removed ? `Freed ${(r.bytes / 1e6).toFixed(1)} MB: ${r.removed} song file${r.removed === 1 ? '' : 's'} no show here uses any more` : 'Every song kept here is used by a show (or a version of one)', 5000);
  return r;
}

// To the tablet (or anyone): the device's share sheet with the show file (Nearby Share, AirDrop,
// mail, a messenger); where there's none (most desktop browsers), the download.
export async function shareShow(app: App) {
  const file = new File([app.fileText()], `${datedName(app.show)}.luxdmx.json`, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: app.show.meta.name }); app.markFileSaved([app.showId]); return; }
  } catch (e) { if ((e as Error).name === 'AbortError') return; }     // (closed the sheet: nothing else)
  app.exportShow();
}

// A show link opened (#show=, R63-10): as its file would be (asked about when it's here already)
export async function openShowLink(app: App, hash: string) {
  let text: string;
  try { const { showFromLink } = await import('../model/showLink'); text = showFromLink(hash); }
  catch { ui.warn("That link doesn't hold a show the app can read (cut off when it was copied?). Ask for it again, or for the file.", 10000); return; }
  let name = 'show';
  try { name = fileName(JSON.parse(text)); } catch { /* read below, said there */ }
  const file = new File([text], `${name}.luxdmx.json`, { type: 'application/json' });
  try { app.sayImported(await app.importShow(file)); } catch (x) { (await import('../ui/newerFile')).sayCantOpen(x); }
}

// ---- backups: every show of this browser in one .zip, and back (store/backup.ts)
export function markFileSaved(app: App, ids: string[]) {
  const at = new Date().toISOString(), m = { ...FILE_SAVED.get() };
  for (const id of ids) m[id] = at;
  // (shows that are gone from here drop out of the list)
  for (const id of Object.keys(m)) if (!ids.includes(id) && id !== app.showId && !app.shows.some((x) => x.id === id)) delete m[id];
  FILE_SAVED.set(m); app.fileSaved = m;
}

// `media`: the songs and 3D venues the shows use go in too (Shows' tick, with their size, R38-6)
export async function backupAll(app: App, o: { media?: boolean } = {}) {
  clearTimeout(app.dirtyTimer); app.checkpoint();
  await app.refreshShows();
  const metas = [...app.shows];
  if (!metas.some((m) => m.id === app.showId)) metas.unshift(app.metaOf());
  const shows = [], left: string[] = [];
  for (const m of metas) {
    const json = m.id === app.showId ? app.fileText(undefined, false) : await readBest(m.id).catch(() => undefined);
    if (json) shows.push({ id: m.id, name: m.id === app.showId ? app.show.meta.name || 'Untitled' : m.name, json });
    else left.push(m.name);        // (couldn't be read: said, and not marked as backed up, R38-11)
  }
  let types: FixtureType[] = [];
  try { types = await listMyTypes(); } catch { /* none kept here */ }
  // (R38-6: the pinned versions, the settings of a show day, the open show; songs and venues when asked)
  await app.versions.settled();
  const versions = await pinnedOf(shows.map((x) => x.id)).catch(() => []);
  const settings = { holdUpdates: HOLD_UPDATES.get(), dim: ui.dim, sun: ui.sun, startWith: START_WITH.get() };
  const songs: { key: string; name: string; blob: Blob }[] = [], models: { key: string; name: string; blob: Blob }[] = [], missing: string[] = [];
  if (o.media) {
    const seen = new Set<string>();
    for (const x of shows) {
      let st: ReturnType<typeof storedOf>;
      try { st = storedOf(JSON.parse(x.json) as Show); } catch { continue; }
      for (const t of st.songs) { if (seen.has(t.key)) continue; seen.add(t.key); const b = await getSong(t.key).catch(() => undefined); if (b) songs.push({ key: t.key, name: t.name, blob: b }); else missing.push(t.name); }
      if (st.model && !seen.has(st.model.key)) { seen.add(st.model.key); const b = await getModel(st.model.key).catch(() => undefined); if (b) models.push({ key: st.model.key, name: st.model.name, blob: b }); else missing.push(st.model.name); }
    }
  }
  const name = `luxdmx-backup-${new Date().toISOString().slice(0, 10)}.zip`;
  const blob = await makeBackupBlob({ shows, types, looks: app.myLooks, versions, settings, open: app.showId, songs, models });
  download(blob, name);
  app.markFileSaved(shows.map((x) => x.id));
  const extra = [types.length && `${types.length} of My fixtures`, app.myLooks.length && `${app.myLooks.length} of My looks`, versions.length && `${versions.length} pinned version${versions.length === 1 ? '' : 's'}`,
    songs.length && `${songs.length} song${songs.length === 1 ? '' : 's'}`, models.length && `${models.length} 3D venue${models.length === 1 ? '' : 's'}`].filter(Boolean);
  ui.toast(`Saved ${name} (${(blob.size / 1e6).toFixed(1)} MB): ${shows.length} show${shows.length === 1 ? '' : 's'}${extra.length ? `, ${extra.join(', ')}` : ''} and the settings. Shows, "Open a backup" brings them back, here or on another computer.${missing.length ? ` Not in this browser, so not in it: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}.` : ''}`, 9000);
  if (left.length) ui.warn(`Not in the backup: ${quoted(left)} couldn't be read from this browser. Open ${left.length === 1 ? 'it' : 'each'} and save it as a file to keep ${left.length === 1 ? 'it' : 'them'}.`, 20000);
  return { shows: shows.length, types: types.length, name, left, versions: versions.length, songs: songs.length, bytes: blob.size };
}
const quoted = (names: string[]) => { const q = names.map((n) => `"${n}"`); return q.length > 1 ? `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}` : q[0]; };

// A backup put back. A show that's here already is asked about (Replace it, Keep both, or left as
// it is): never written over without a yes. My fixtures it has that aren't here come in.
export async function restoreBackup(app: App, file: File | Uint8Array): Promise<Restored> {
  // (play only, the Sunday volunteer: nothing comes in, R38-9)
  if (app.guest.playOnly) throw new Error(`play only is on. ${app.guest.endHow()}`);
  if (!(file instanceof Uint8Array) && file.size > FILE_LIMITS.zip) throw new Error(tooBig(file.size, FILE_LIMITS.zip, 'a backup'));
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  const b = readBackup(bytes);                                    // (throws, saying why, for anything else)
  clearTimeout(app.dirtyTimer); app.checkpoint();
  await app.refreshShows();
  // (a blank show, the one a wiped browser starts with: the backup's open show takes its place, R38-6)
  const blank = app.isBlank();
  // (songs and venues first, R38-6: a song kept under another key here tells its shows the new one)
  let songsIn = 0, mediaLost = 0;
  const remap = new Map<string, string>();
  if (b.media) {
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>]), list = await zipList(blob).catch(() => new Map());
    const get = async (m: { key: string; file: string }) => { const l = list.get(m.file); return l ? { key: m.key, blob: await blobOf(blob, l) } : undefined; };
    const songs = (await Promise.all(b.media.songs.map(get))).filter((x): x is { key: string; blob: Blob } => !!x);
    const deps = { contentKey, isContentKey, getSong, putSong, getModel, putModel };
    const k = await keepBundled({ songs }, deps);
    songsIn = songs.length - k.lost; mediaLost += k.lost;
    for (const [a, c] of k.remap) remap.set(a, c);
    for (const m of b.media.models) { const x = await get(m); if (!x) continue; const km = await keepBundled({ songs: [], model: x }, deps); if (km.model) mediaLost++; for (const [a, c] of km.remap) remap.set(a, c); }
  }
  const shows = remap.size ? b.shows.map((s) => ({ ...s, json: remapStore(s.json, remap) })) : b.shows;
  const have = app.shows.map((m) => ({ id: m.id, name: m.name, modified: m.modified }));
  if (!have.some((h) => h.id === app.showId)) have.unshift({ id: app.showId, name: app.show.meta.name, modified: new Date().toISOString() });
  // (the same show, both read as a show is (put right where needed): not counting when it was saved, or the boxes, which are this computer's hardware)
  const plain = (t: string) => { try { const j = JSON.parse(serializeShow(parseShow(t), false)); delete j.outputs; if (j.meta) delete j.meta.modified; return textSum(JSON.stringify(j)); } catch { return t; } };
  const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : 'an unknown day');
  const r = await restoreShows(shows, {
    have,
    same: async (id, json) => { const here = id === app.showId ? app.fileText(undefined, false) : await readBest(id).catch(() => undefined); return !!here && plain(here) === plain(json); },
    ask: async (s, here) => {
      // (guest mode: the house show isn't replaced by a backup's, only kept beside it, R38-3)
      if (app.guest.isHouse(here.id))
        return (await ui.confirm(`"${s.name}" is here already`, `It's the house show of guest mode: it can't be replaced while a guest is on. Keep both adds the backup's as "${s.name} (from the backup)"; Cancel leaves it out.`, 'Keep both', false)) ? 'both' : 'skip';
      const c = await ui.choose(`"${s.name}" is here already`,
        `The backup has a show ${here.id === s.id ? 'that is this one' : 'of the same name'}, as it was on ${when(b.made)}; the one here last changed ${when(have.find((h) => h.id === here.id)?.modified)}. Replace it puts the backup's in its place (the one here is kept in its Versions). Keep both adds the backup's as "${s.name} (from the backup)". Cancel leaves this one out.`,
        'Keep both', 'Replace it');
      return c === 'ok' ? 'both' : c === 'other' ? 'replace' : 'skip';
    },
    write: async (id, s) => {
      const show = parseShow(s.json);
      show.meta.name = s.name;
      for (const pg of show.pages) pg.locked = false;
      delete show.settings.lockPage;
      // (the one here that the backup's goes over: kept as a version of it first)
      const was = id === app.showId ? (app.checkpoint(), app.lastSnap) : await readBest(id).catch(() => undefined);
      // (kept, or asked: a full store kept nothing and the question said it would, R38-5)
      if (was && !(await app.versions.keep(id, was, 'replace', 'Before a backup replaced it'))
        && !(await ui.confirm(`Replace "${s.name}" anyway?`, `The browser's storage is full, so the one here can't be kept as a version first: replaced, it's gone (unless you have it in a file).`, 'Replace it anyway'))) return false;
      if (id === app.showId) { app.replaceShow(show); app.lastSnap = app.showJson(); await app.persist(app.lastSnap, true); return; }
      await writeShow(app.metaOf(show, id), serializeShow(show, false));
    },
    newId: () => newId('s'),
  });
  const known = new Set(app.myTypes.map((t) => t.id)), theirs = b.types.filter((t) => !known.has(t.id));
  const typesIn = await app.rememberAll(theirs);
  // (My looks that aren't here come in; one of the same id here stays as it is)
  const looksIn = (b.looks ?? []).filter((l) => !app.myLooks.some((m) => m.id === l.id));
  if (looksIn.length) app.addLooks(looksIn);
  // (the pinned versions, under the show each belongs to here now: a copy's get ids of their own, R38-6)
  let versionsIn = 0;
  for (const v of b.versions ?? []) {
    const show = r.ids[v.meta.show];
    if (!show) continue;
    const meta = show === v.meta.show ? v.meta : { ...v.meta, show, id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}` };
    if (await addVersion(meta, v.text).catch(() => false)) versionsIn++;
  }
  // (the settings of a show day, as they were)
  const set: string[] = [];
  const st = b.settings;
  if (st) {
    if (st.holdUpdates !== undefined && st.holdUpdates !== HOLD_UPDATES.get()) { await holdUpdates(st.holdUpdates); ui.holdUpdates = st.holdUpdates; set.push(`Stay on this version ${st.holdUpdates ? 'on' : 'off'}`); }
    if (st.dim !== undefined && st.dim !== ui.dim) { ui.setDim(st.dim); set.push(`Dim ${st.dim ? 'on' : 'off'}`); }
    if (st.sun !== undefined && st.sun !== ui.sun && !(st.sun && ui.dim)) { ui.setSun(st.sun); set.push(`Bright for the sun ${st.sun ? 'on' : 'off'}`); }
    if (st.startWith && st.startWith !== START_WITH.get()) START_WITH.set(st.startWith as ReturnType<typeof START_WITH.get>);
  }
  await app.refreshShows();
  // (what came from the backup is in a file: no "changes in no file, back up now" about it, R43-8)
  if (Object.keys(r.ids).length) app.markFileSaved([...new Set(Object.values(r.ids))]);
  if (app.versions.list.length || versionsIn) await app.versions.refresh();
  // (the show that was open when the backup was made, in place of a blank one)
  const open = b.open ? r.ids[b.open] : undefined;
  let opened = '';
  if (blank && open && open !== app.showId && app.shows.some((m) => m.id === open)) { await app.openShow(open); opened = app.show.meta.name; }
  if (r.added.length || r.replaced.length || r.copies.length || r.same.length) app.forgetLost();
  const n = (a: string[]) => a.length, parts = [
    n(r.added) && `${n(r.added)} added`, n(r.replaced) && `${n(r.replaced)} replaced`, n(r.copies) && `${n(r.copies)} kept as a copy`,
    n(r.same) && `${n(r.same)} already here as they are`, n(r.skipped) && `${n(r.skipped)} left out`, typesIn && `${typesIn} of My fixtures added`, looksIn.length && `${looksIn.length} of My looks added`,
    versionsIn && `${versionsIn} pinned version${versionsIn === 1 ? '' : 's'} back`, songsIn && `${songsIn} song${songsIn === 1 ? '' : 's'} and venues back`, set.length && set.join(', '),
  ].filter(Boolean);
  ui.toast(`Backup opened: ${parts.join(', ') || 'nothing in it'}.${opened ? ` "${opened}" is open, as it was when the backup was made.` : ''}${b.older ? ' (An older backup: no versions or settings in it.)' : ''}${mediaLost ? ` ${mediaLost} song or venue file${mediaLost === 1 ? '' : 's'} didn't fit in this browser.` : ''}`, 9000);
  if (b.notes?.length) ui.warn(`From the backup's My fixtures: ${b.notes.slice(0, 3).join('; ')}${b.notes.length > 3 ? '; …' : ''}`, 12000);
  return r;
}

// The cue sheet, in a new tab ready to print (or save as PDF from the print dialog).
// (`only`: one list's sheet, from its own menu: the show's other lists left out)
export function printCueSheet(app: App, only?: string) { return openPaper(cueSheetHtml(app.forPaper(), only)); }

// For whoever takes over: what's on, what's next, the keys, the looks (ui/HandOver.svelte)
export function handover(app: App): Handover {
  const l = app.liveList, s = l ? app.engine.status(l.id) : undefined, at = s?.running ? s.index : -1;
  const keyOf = (cue: string) => app.livePage?.widgets.find((w) => w.type === 'cue' && w.cue === cue)?.key;
  const name = (i: number) => (l && l.cues[i] ? `${cueNumber(l, i)}. ${l.cues[i].name}` : '');
  const next = !l ? -1 : app.autoGo > 0 ? autoNext(l, at) : at + 1 < l.cues.length ? at + 1 : l.end === 'loop' ? 0 : -1;
  // (every other list that plays, so nobody is told "nothing" while the play is on cue 5)
  const also = app.show.cueLists.filter((x) => x.id !== l?.id && !isFogTimer(x) && !isMachineList(x, app.isMachineFx)).flatMap((x) => {
    const st = app.engine.status(x.id); return st?.running && st.at >= 0 && x.cues[st.at] ? [`${x.name}: ${cueNumber(x, st.at)}. ${x.cues[st.at].name}`] : []; });
  return { now: s?.running && s.at >= 0 ? name(s.at) : '', next: name(next), list: l?.name, also, keys: keysFor(app.livePage), songs: songsOf(app.show).map((t, i) => ({ name: songName(t, i), secs: t.duration, up: i === songIndex(app.show) })), looks: looksOf(app.show, l?.id, keyOf), pin: !!app.show.settings.lockPin, autoGo: app.autoGo,
    boxes: app.bridges.map((b) => ({ name: b.name ? `${b.name} (${b.host})` : b.host, ok: b.state === 'ready' })) };
}

export function printHandover(app: App) { return openPaper(handoverHtml(app.forPaper(), app.handover())); }

// For the client of an installation (R34-7, export/installSheet.ts): their buttons, the timetable,
// a power cut, where the app and the box are, the lock, who to call (settings.contact)
export function installSheet(app: App): InstallSheet {
  const what = (w: Widget): string => w.type === 'cue' ? 'puts this look on' : w.type === 'list' ? (w.action === 'toggle' ? 'on, and tap again for off' : w.action === 'go' ? 'the next look' : w.action === 'flash' ? 'while held' : w.action === 'release' ? 'fades it out' : 'starts it')
    : w.type === 'cuelist' ? 'the looks one after the other (GO)' : w.type === 'preset' ? 'this colour or position, tap again to take it off' : w.type === 'effect' ? 'a moving effect, on and off'
    : w.type === 'fog' ? 'fog while held (it stops by itself)' : w.type === 'group' ? 'flashes while held' : w.type === 'fader' ? 'a slider: drag it up and down'
    : w.type === 'song' ? 'the music' : w.type === 'special' ? ({ blackout: 'everything dark, tap again to come back', releaseAll: 'lets every look go', fadeOut: 'fades everything out', blinder: 'very bright while held', drop: 'a big moment while held', stopEffects: 'stops the moving effects', tap: 'the tempo: tap along', one: 'one look at a time', nextPage: 'the next page of buttons', prevPage: 'the page before' } as Record<string, string>)[w.do] ?? '' : '';
  const pages = app.show.pages.map((p) => ({ name: p.name, buttons: p.widgets.filter((w) => w.type !== 'label').map((w) => ({ label: widgetFace(app, w).label, key: w.key ?? '', what: what(w) })).filter((b) => b.label && b.label !== '(missing)') }));
  const l = app.liveList, keyOf = (cue: string) => app.livePage?.widgets.find((w) => w.type === 'cue' && w.cue === cue)?.key;
  const boxes = app.show.outputs.devices.map((d) => { if (d.host === 'link') return 'LuxDMX Link on this computer'; const b = app.bridges.find((x) => x.host === d.host); return b?.name ? `${b.name} (${d.host})` : d.host; });
  const address = typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}`;
  return { pages, looks: looksOf(app.show, l?.id, keyOf).map((x) => ({ key: x.key, name: x.name })), schedule: app.show.settings.schedule ?? [], scheduleOff: !!app.show.settings.scheduleOff, place: app.place,
    address, boxes, pin: !!app.show.settings.lockPin, contact: app.show.settings.contact ?? '', client: app.show.meta.client ?? '' };
}

export function printInstallSheet(app: App) { const paper = app.forPaper(), sheet = app.installSheet(); return openPaperWhen(import('../export/installSheet').then((m) => m.installSheetHtml(paper, sheet))); }

// who to call, printed on that sheet (an undo step; empty: none)
export function setContact(app: App, text: string) {
  const c = text.trim().slice(0, 500);
  if ((app.show.settings.contact ?? '') === c) return;
  app.checkpoint();
  if (c) app.show.settings.contact = c; else delete app.show.settings.contact;
  app.markDirty(0);
}

export function printPatch(app: App) { return openPaper(patchSheetHtml(app.forPaper())); }

// The theatre paperwork (R36-9, export/hookup.ts): the channel hookup and the magic sheet
export function printHookup(app: App, by: HookupBy = 'number') { return openPaper(hookupHtml(app.forPaper(), by)); }

export function printMagicSheet(app: App) { return openPaper(magicSheetHtml(app.forPaper())); }

// The patch as a spreadsheet and back (model/patchCsv.ts, R34-11): out as CSV the way this browser
// writes numbers (a German one gets ';'); in: read, shown row by row (ui/PatchCsv.svelte), applied as
// one undo step
export function exportPatchCsv(app: App) {
  const decimal = (1.5).toLocaleString().includes(',') ? ',' : '.';
  download(new Blob(['\uFEFF' + patchCsv($state.snapshot(app.show) as Show, (id) => app.types.get(id), decimal)], { type: 'text/csv;charset=utf-8' }), `${fileName(app.show)}-patch.csv`);
}

export function patchPlan(app: App, text: string): { items: PlanItem[]; problem: string } {
  const r = readPatchCsv(text);
  if (r.problem) return { items: [], problem: r.problem };
  const known = [...app.types.values(), ...app.myTypes.filter((t) => !app.types.has(t.id))];
  return { items: planPatch(r.rows, $state.snapshot(app.show) as Show, known), problem: '' };
}

// (`said`: what the type changes in it did to the looks, positions past a new head's reach and the
// rest of a swap's note, R57-5: it was swallowed here and turned up on the next swap)
// (`swap`: the same, its lines with the cues they're about, for Show them; round 60, R58-1)
export function applyPatchPlan(app: App, items: PlanItem[]): { added: number; changed: number; said: string; swap?: ReturnType<App['swapSaid']> } {
  const todo = items.filter((it) => it.kind === 'new' || it.kind === 'change');
  if (!todo.length || app.guest.refuse('patch')) return { added: 0, changed: 0, said: '' };
  app.checkpoint();
  const typeHere = (id: string) => {
    const t = app.types.get(id) ?? app.myTypes.find((x) => x.id === id);
    return !t ? undefined : t.source === 'generic' || app.types.has(t.id) ? t : app.types.get(app.addType(t, false));
  };
  const fresh = todo.filter((it) => it.kind === 'new');
  const spots = placeNew(app.show.fixtures, fresh.length);
  let added = 0, changed = 0;
  const touched: { id: string; groups?: string[] }[] = [];
  for (const it of todo) {
    const t = typeHere(it.typeId!);
    if (!t) continue;
    if (it.kind === 'new') {
      const id = newId('f'), at = spots[added];
      app.show.fixtures.push({ id, name: it.name, typeId: t.id, mode: modeOf(t, it.mode ?? '')?.name ?? '', universe: it.universe!, address: it.address!, x: at.x, y: at.y, ...Object.fromEntries(Object.entries(it.paper ?? {}).filter(([, v]) => v)) });
      touched.push({ id, groups: it.groups }); added++;
      continue;
    }
    const f = app.show.fixtures.find((x) => x.id === it.fixture);
    if (!f) continue;
    if (f.typeId !== t.id || (modeOf(t, f.mode)?.name ?? '') !== (it.mode ?? modeOf(t, f.mode)?.name ?? '')) app.swapType(f, t, it.mode ?? '');
    f.universe = it.universe!; f.address = it.address!;
    if (f.absent) delete f.absent;
    if (it.rename) f.name = it.rename;
    for (const [k, v] of Object.entries(it.paper ?? {}) as [PaperField, string][]) { if (v) f[k] = v; else delete f[k]; }
    touched.push({ id: f.id, groups: it.groups }); changed++;
  }
  // the groups the file names: each light in exactly those of the groups made by hand (new ones made)
  const norm = (n: string) => n.trim().toLowerCase();
  for (const { id, groups } of touched) {
    if (!groups) continue;
    for (const g of app.show.groups) if (!g.auto && g.fixtures.includes(id) && !groups.some((n) => norm(n) === norm(g.name))) g.fixtures = g.fixtures.filter((x) => x !== id);
    for (const n of groups) {
      let g = app.show.groups.find((x) => !x.auto && norm(x.name) === norm(n));
      if (!g) { g = { id: newId('g'), name: n, fixtures: [] }; app.show.groups.push(g); g = app.show.groups[app.show.groups.length - 1]; }
      if (!g.fixtures.includes(id)) g.fixtures.push(id);
    }
  }
  numberFixtures(app.show.fixtures);
  const swap = app.swapSaid(), said = [...swap.lines.map((l) => l.text), swap.made].filter(Boolean).join('. ');
  if (added) app.aimStandard();
  app.engine.refresh();
  app.markDirty(0);
  return { added, changed, said, ...(swap.lines.length ? { swap } : {}) };
}

// (as this browser writes numbers: a German one gets ';' and 2,5; with the byte-order mark a
// spreadsheet reads it as UTF-8, umlauts and all)
export function exportCsv(app: App) {
  const decimal = (1.5).toLocaleString().includes(',') ? ',' : '.';
  download(new Blob(['\uFEFF' + cueSheetCsv($state.snapshot(app.show) as Show, decimal)], { type: 'text/csv;charset=utf-8' }), `${fileName(app.show)}-cues.csv`);
}

// The show as a QLC+ workspace. Returns what couldn't go over.
export async function exportQxw(app: App): Promise<string[]> {
  const show = $state.snapshot(app.show) as Show, { toQxw } = await import('../export/qxw');
  const { xml, skipped } = toQxw(show);
  download(new Blob([xml], { type: 'application/xml' }), `${fileName(app.show)}.qxw`);
  return skipped;
}

// The rig for CAD and the big desks: an MVR file (export/mvr.ts). Says how many went in.
export async function exportMvr(app: App) {
  const show = $state.snapshot(app.show) as Show, { mvrArchive } = await import('../export/mvr');
  const { bytes, lights, trusses, decks, absent } = mvrArchive(show);
  download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }), `${fileName(app.show)}.mvr`);
  return { lights, trusses, decks, absent };
}

// The plan from above as a DXF drawing (export/dxf.ts), metres
export async function exportDxf(app: App) {
  const show = $state.snapshot(app.show) as Show, { toDxf } = await import('../export/dxf');
  download(new Blob([toDxf(show)], { type: 'application/dxf' }), `${fileName(show)}-plan.dxf`);
}

// What opening a file did, said: a QLC+ workspace's or an MVR rig's report, else "Opened ..."
export function sayImported(app: App, r: QxwReport | MvrReport | { backup: true } | undefined, more = '') {
  if (!r) { app.sayOpened(more); return; }
  if ('backup' in r) return;                                     // (the backup said what it did)
  if ('kind' in r) { void import('../import/mvr').then((m) => ui.toast(m.mvrSaid(r), 10000)); return; }
  const skipped = Object.entries(r.skipped).map(([k, n]) => `${n} ${k}`).join(', ');
  ui.toast(`QLC+ workspace: ${r.fixtures} fixtures (${r.fromLibrary} from the library${r.unknown.length ? `, ${r.unknown.length} as raw channels` : ''}), ${r.scenes} scenes, ${r.lists} chasers, ${r.effects} EFX${skipped ? `. Not imported: ${skipped}` : ''}`, 9000);
}

// A show file, a QLC+ workspace or an MVR rig (converted; the report says what came over).
export async function importShow(app: App, file: File): Promise<QxwReport | MvrReport | { backup: true } | undefined> {
  if (app.guest.playOnly) throw new Error(`Play only is on: no show files are opened here. ${app.guest.endHow()}`);
  // (a show with its songs: they go into this browser's store, the show opens as from its file;
  // an MVR is a zip too, with its scene description at the top)
  if (isZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
    // (its directory first, from the end of the file: a show with 25 WAVs is never read in
    // whole, R33-10; an MVR or a backup is, they're small)
    const names = await zipList(file).then((l) => new Set(l.keys()), () => new Set<string>());
    const mvr = /\.mvr$/i.test(file.name) || names.has('GeneralSceneDescription.xml');
    // (an MVR or a backup is read whole: within a limit; a show with its songs in slices, any size)
    if ((mvr || names.has('backup.json')) && file.size > FILE_LIMITS.zip) throw new Error(tooBig(file.size, FILE_LIMITS.zip, mvr ? 'an MVR file' : 'a backup'));
    if (mvr) return app.openMvr(new Uint8Array(await file.arrayBuffer()), file.name);
    if (names.has('backup.json')) { const bytes = new Uint8Array(await file.arrayBuffer()); if (isBackup(bytes)) { await app.restoreBackup(bytes); return { backup: true }; } }      // (every show: put back, asking about each one here already)
    const b = await unbundle(file);
    // (each tried; what didn't fit is said once, after the show is open: a song that isn't here is a
    // cue that plays nothing on the night, R30-13. Each kept under what it is, never over another
    // show's song or venue, R34-4: the show then names them as they're kept)
    const k = await keepBundled(b, { contentKey, isContentKey, getSong, putSong, getModel, putModel,
      step: (i, of) => { if (of > 1) ui.toast(`Putting the songs into this browser: ${i + 1} of ${of}`, 60000); } });
    if (b.songs.length > 1) ui.untoast('Putting the songs');
    if (k.lost || k.model) { app.storeLost = { songs: k.lost, model: k.model }; app.sayStoreLost(); }
    if (k.wrong) ui.warn(`${k.wrong === 1 ? 'A song' : `${k.wrong} songs`} in the file named another recording than the one in it: kept as ${k.wrong === 1 ? 'the music it is' : 'the music they are'}, nothing kept here was replaced`, 12000);
    b.json = remapStore(b.json, k.remap);
    file = new File([b.json], file.name.replace(/\.zip$/i, '.json'), { type: 'application/json' });
  }
  if (file.size > FILE_LIMITS.show) throw new Error(tooBig(file.size, FILE_LIMITS.show, 'a show file'));
  const text = await file.text();
  if (/<GeneralSceneDescription[\s>]/.test(text.slice(0, 2000))) return app.openMvr(text, file.name);
  if (/\.qxw$/i.test(file.name) || /<Workspace[\s>]/.test(text.slice(0, 500))) {
    const { fromQxw } = await import('../import/qxw'), { show: raw, report } = await fromQxw(text, findQlc, file.name.replace(/\.qxw$/i, ''));
    // (read as a show file is: everything mended, its types' defaults safe, R34-1 / R34-3)
    const notes: string[] = [], show = parseShow(serializeShow(raw, false), notes);
    addStandardPresets(show);
    await app.startShow(show);
    if (notes.length) ui.warn(`From the QLC+ workspace, put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}`, 12000);
    return report;
  }
  let s: Show;
  const notes: string[] = [];
  try { s = parseShow(text, notes); } catch (e) { throw e instanceof FormatError ? (e.needs ? new FormatError(newerText(file.name, e.needs), e.needs) : e.features?.length ? new FormatError(featuresText(file.name, e.features), undefined, e.features) : e) : new Error('could not read the file'); }
  // a show someone locked opens unlocked here (its PIN stays with it for locking again)
  for (const pg of s.pages) pg.locked = false;
  delete s.settings.lockPage;
  // (the same show already here (its id; a file from before ids by its name): the same as it is
  // opens that one; else asked, as a backup does: Keep both, Replace it, or nothing. "Bar (2)",
  // "Bar (3)" and a week-old copy as the newest show, without a word, R27-2)
  await app.refreshShows();
  const here = await app.sameShowHere(s);
  if (here) {
    const r = await app.askSameShow(s, here, notes, file.name);
    if (r !== 'both') return undefined;            // (said what it did)
    s.meta.id = newId('show');
    // (kept beside it: named after the file when that says more, group-A.luxdmx.json is "group-A",
    // R63-5: six groups' files from one template were "Class template (2)" to "(7)")
    s.meta.name = keepBothName(s.meta.name, file.name);
  }
  // (one of that name already in Shows, the file opened again say: "Test truss (2)", so the two
  // can be told apart)
  const taken = new Set(app.shows.map((m) => m.name));
  if (taken.has(s.meta.name)) { let k = 2; while (taken.has(`${s.meta.name} (${k})`)) k++; s.meta.name = `${s.meta.name} (${k})`; }
  await app.keepMyBoxes(s);
  // (a file that names no box takes only the boxes connected in this tab, never one of the show
  // before it that this tab isn't connected to: that may be the other stage's, R43-9)
  const noBox = !s.outputs.devices.length, before = app.show.outputs.devices.map((d) => d.host);
  // (a show with lights over one with lights, another rig: offered to fit it onto the rig here, R32-5)
  const was = { id: app.guest.state?.house ?? app.showId, rig: app.show.fixtures.map((f) => `${f.typeId}@${f.universe}.${f.address}`).join() };
  if (app.guest.state && app.guest.state.house !== app.showId) was.rig = 'house';
  if (was.id === DEMO_SHOW.get()) was.rig = '';           // (the demo isn't a rig anybody has)
  if (!await app.startShow(s, true, noBox ? { boxes: 'connected' } : {})) return undefined;          // a show of its own in the browser, next to the one that was open (false: stayed, R38-1)
  app.noBoxFrom = noBox && !app.show.outputs.devices.length ? before : null;
  app.fitOffer = was.rig && s.fixtures.length && was.rig !== s.fixtures.map((f) => `${f.typeId}@${f.universe}.${f.address}`).join() && app.shows.some((m) => m.id === was.id && m.id !== app.showId) ? was.id : '';
  app.openedFrom.set(app.showId, { sum: app.plainOf(text), changed: app.changedAt });
  // (the file it came from is its backup: no "changes in no file for 14 days, back up now" right
  // after opening a show from a stick, R43-8)
  app.markFileSaved([app.showId]);
  // its own types (made by hand on another laptop, a colleague's, a client's) stay in the show; My
  // fixtures takes them only when asked (R34-8: forty types from one file went in without a word)
  app.offerFileTypes(s);
  // (with no song on it the Timeline is empty: its looks are on Live)
  if (app.view === 'timeline' && !s.timeline?.items.length) app.view = s.cueLists.some((l) => l.cues.length) ? 'live' : 'program';
  // (what was put right in it is said with the "Opened" message, not instead of it: a toast of its
  // own swallowed that the stage had just lost its box, R32-3)
  app.openNotes = notes;
  return undefined;
}

export function takeBoxNote(app: App) { const n = app.boxNote; app.boxNote = ''; return n; }

export async function keepMyBoxes(app: App, s: Show): Promise<'mine' | 'theirs' | ''> {
  const named = new Set(s.outputs.devices.map((d) => d.host));
  if (!named.size) return '';                      // (no boxes in it: the ones here stay anyway)
  const here = app.bridges.filter((b) => b.state === 'ready' || b.state === 'reconnecting');
  const lost = here.filter((b) => !named.has(b.host));
  if (!lost.length) return '';
  const nameOf = (b: Bridge) => (b.name ? `${b.name} (${b.host})` : b.host);
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
  const theirs = [...named].filter((h) => !here.some((b) => b.host === h));
  // (a guest can't let go of the house's boxes: the file's show plays on them, said, R32-4)
  const c = !app.guest.may('boxes') ? 'ok' : await ui.choose('The file names other boxes',
    `This laptop plays on ${list(here.map(nameOf))}. The file was made for ${list(theirs.length ? theirs : [...named])}. Keep my boxes plays the file's show on the boxes here. Use the file's lets go of ${list(lost.map(nameOf))}: the lights on ${lost.length > 1 ? 'them' : 'it'} stop getting anything.`,
    'Keep my boxes', "Use the file's");
  if (c === 'other') return 'theirs';
  s.outputs.devices = JSON.parse(JSON.stringify(app.show.outputs.devices));
  app.boxNote = ` on ${list(here.map(nameOf))}${theirs.length ? ` (the file's ${theirs.length > 1 ? 'boxes' : 'box'} ${list(theirs)} left out)` : ''}`;
  return 'mine';
}

export function sayStoreLost(app: App) {
  const l = app.storeLost;
  app.storeLost = null;
  if (!l) return;
  const parts = [l.songs ? `${l.songs === 1 ? '1 song' : `${l.songs} songs`} didn't fit in this browser: the cues and the timeline that play ${l.songs === 1 ? 'it' : 'them'} will be silent` : '',
    l.model ? `the 3D venue didn't fit: the stage shows without it` : ''].filter(Boolean);
  ui.warn(`${parts.join('; ').replace(/^./, (c) => c.toUpperCase())}. Free some space (Shows: delete old ones, or the songs of shows you don't need) and open the file again`, 15000);
}

// A show in this browser that is the one in a file: by its id, or (a file from before ids) by its name
export async function sameShowHere(app: App, s: Show): Promise<{ id: string; name: string; changed: string; sid?: string } | undefined> {
  const cur = { id: app.showId, name: app.show.meta.name, changed: app.changedAt, sid: app.show.meta.id };
  // (a blank show nothing was done in isn't one: a new file takes its place anyway)
  const all = [...(app.isBlank() ? [] : [cur]), ...app.shows.filter((m) => m.id !== app.showId).map((m) => ({ id: m.id, name: m.name, changed: m.modified, sid: m.sid }))];
  if (s.meta.id) {
    const byId = all.find((m) => m.sid === s.meta.id);
    if (byId) return byId;
    // (stored before shows had ids: their text says which they are)
    for (const m of all) if (!m.sid && m.id !== app.showId) { const t = await readShow(m.id).catch(() => undefined); if (t && JSON.parse(t)?.meta?.id === s.meta.id) return m; }
    return undefined;
  }
  return all.find((m) => m.name === s.meta.name);
}

// the show as a show is, not counting when it was saved or changed, its name, or the boxes (this computer's)
export function plainOf(app: App, t: string) { try { const j = JSON.parse(serializeShow(parseShow(t), false)); delete j.outputs; if (j.meta) { delete j.meta.modified; delete j.meta.changed; delete j.meta.name; delete j.meta.id; } return textSum(JSON.stringify(j)); } catch { return t; } }

// The file's show is here already: the same as it is opens that one; else Keep both / Replace it /
// nothing, with both days said and which is newer. 'both': the caller opens it as a show of its own.
export async function askSameShow(app: App, s: Show, here: { id: string; name: string; changed: string; sid?: string }, notes: string[], file = ''): Promise<'both' | 'replace' | 'same' | 'skip'> {
  const text = serializeShow(JSON.parse(JSON.stringify(s)), false);
  const mine = here.id === app.showId ? app.fileText(undefined, false) : await readShow(here.id).catch(() => undefined);
  const open = async () => { if (here.id !== app.showId) await app.openShow(here.id); };
  // (the same: as text, or the very file this show was opened from, nothing changed since; opening
  // a show puts small things right in it, so the text alone missed a file opened twice)
  const sum = app.plainOf(text), from = app.openedFrom.get(here.id);
  if (mine && (app.plainOf(mine) === sum || (from?.sum === sum && from.changed === here.changed))) {
    await open();
    ui.toast(`"${here.name}" is here already, just as in the file: that one is open`, 6000);
    app.markFileSaved([here.id]);             // (it's in that file, R43-8)
    app.repaired = true;                      // (said: no "Opened" over it)
    return 'same';
  }
  const when = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'an unknown day');
  const theirs = s.meta.changed || s.meta.modified, older = !!theirs && !!here.changed && Date.parse(theirs) < Date.parse(here.changed);
  // (guest mode: the house show isn't replaced by a file's, only kept beside it, R38-3)
  if (app.guest.isHouse(here.id)) {
    if (await ui.confirm(`"${here.name}" is here already`, `It's the house show of guest mode: it can't be replaced while a guest is on. Keep both adds the file's as a show of its own; Cancel opens nothing.`, 'Keep both', false)) return 'both';
    ui.toast('Nothing opened: the show here is as it was', 4000); app.repaired = true; return 'skip';
  }
  const c = await ui.choose(`"${here.name}" is here already`,
    `The file${file ? ` "${file}"` : ''} is ${s.meta.id ? 'this show' : 'a show of the same name'}, last changed ${when(theirs)}. The one here last changed ${when(here.changed)}${older ? ': the file is older than the one here' : theirs && here.changed && Date.parse(theirs) > Date.parse(here.changed) ? ': the file is newer' : ''}. Replace it puts the file's in its place (the one here is kept in its Versions). Keep both adds the file's as a show of its own. Cancel opens nothing.`,
    'Keep both', 'Replace it');
  if (c === 'ok') return 'both';
  if (c !== 'other') { ui.toast('Nothing opened: the show here is as it was', 4000); app.repaired = true; return 'skip'; }
  // (never over it without a second word, R63-5: a group's file from a class template went over the template)
  const asName = file ? keepBothName(s.meta.name, file) : '';
  if (!(await ui.confirm(`Put the file's in place of "${here.name}"?`,
    `"${here.name}" as it is here goes into its Versions and the file's takes its place${file ? ` ("${file}")` : ''}. Is it someone else's work from a copy of this show (a group's file)? Then Cancel and open it again with Keep both${asName && asName !== s.meta.name ? `: it comes as "${asName}"` : ''}, and take what you want with Bring in from another show.`, 'Replace it'))) {
    ui.toast('Nothing opened: the show here is as it was', 4000); app.repaired = true; return 'skip';
  }
  s.meta.name = here.name;
  if (!s.meta.id && here.sid) s.meta.id = here.sid;          // (a file from before ids: the one here keeps its id)
  if (here.id === app.showId) await app.keepMyBoxes(s);
  // (the one here, kept as a version of it first: Versions brings it back)
  // (kept, or asked: a full store kept nothing, R38-5)
  if (mine && !(await app.versions.keep(here.id, here.id === app.showId ? (app.checkpoint(), app.lastSnap) : mine, 'replace', 'Before a file replaced it'))
    && !(await ui.confirm(`Replace "${here.name}" anyway?`, `The browser's storage is full, so the one here can't be kept as a version first: replaced, it's gone (unless you have it in a file).`, 'Replace it anyway'))) {
    ui.toast('Nothing opened: the show here is as it was', 4000); app.repaired = true; return 'skip';
  }
  if (here.id === app.showId) { app.replaceShow(s); app.lastSnap = app.showJson(); await app.persist(app.lastSnap, true); }
  else { await writeShow(app.metaOf(s, here.id), serializeShow(JSON.parse(JSON.stringify(s)), false)); await app.openShow(here.id); }
  await app.refreshShows();
  app.markFileSaved([here.id]);               // (it's what the file has, R43-8)
  app.sayRepaired(notes);
  if (!notes.length) ui.toast(`"${here.name}" replaced by the file's (last changed ${when(theirs)})${app.boxNote}`, 6000);
  app.boxNote = '';
  app.repaired = true;
  return 'replace';
}

export async function openMvr(app: App, src: Uint8Array | string, name: string): Promise<MvrReport> {
  const { fromMvrFile } = await import('../import/mvr'), { show: raw, report } = await fromMvrFile(src, findFixture, name.replace(/\.(mvr|xml)$/i, '') || 'MVR rig');
  // (read as a show file is: everything mended, its types' defaults safe, R34-1 / R34-3)
  const show = parseShow(serializeShow(raw, false), report.notes);
  addStandardPresets(show);
  await app.startShow(show);
  if (app.view === 'timeline') app.view = 'program';
  return report;
}

// A show file opened: on another laptop its box was one more grey dot at the top, and nothing lit
export function sayOpened(app: App, more = '') {
  let notes = app.openNotes;
  const box = app.boxNote;
  app.openNotes = []; app.boxNote = '';
  // (nothing connected: a warning of its own, in its row, whatever else is said: the stage losing
  // its source was swallowed by a note about what was put right in the file, R32-3)
  const off = app.bridges.filter((b) => b.state === 'closed');
  if (off.length && !app.bridges.some((b) => b.state === 'ready'))
    ui.warn(`The lights don't get "${app.show.meta.name}" yet: ${off.length > 1 ? `its ${off.length} boxes aren't` : `its box (${off[0].host}) isn't`} connected${app.output === 'live' ? ', so nothing goes out' : ''}`, 15000, { label: 'Connect', run: () => off[0].open() });
  // (a file that names no box, nothing connected here: said, with the boxes the show before named
  // to pick from, R43-9)
  const nb = app.noBoxFrom;
  app.noBoxFrom = null;
  if (nb && !app.bridges.length)
    ui.warn(`"${app.show.meta.name}" names no box, so the lights get nothing from it yet. Pick the box for it${nb.length ? ` (the show before played on ${nb.join(', ')})` : ''}.`, 15000, { label: 'Pick a box…', run: () => { ui.boxHints = nb; ui.askBox++; } });
  // (lights whose type the show doesn't carry: dark, said with which ones and how to fix it, R50-6)
  const lost = app.show.fixtures.filter((f) => !app.types.get(f.typeId));
  if (lost.length) {
    const one = lost.length === 1, list = lost.slice(0, 3).map((f) => `${f.name} (${f.typeId})`).join(', ') + (lost.length > 3 ? `, and ${lost.length - 3} more` : '');
    ui.warn(`${one ? 'A light has a type' : `${lost.length} lights have types`} "${app.show.meta.name}" doesn't carry: ${list}. ${one ? 'It stays' : 'They stay'} dark and keep${one ? 's its address' : ' their addresses'}. Fixtures marks ${one ? 'it' : 'them'} "type missing": pick what ${one ? 'it is' : 'each is'} there.`, 20000, { label: 'Pick a type…', run: () => { ui.replace = lost[0].id; } });
  }
  // (a file from a newer app: said in its own row, what plays otherwise here, R50-3)
  const newer = notes.find((n) => n.startsWith(NEWER_NOTE));
  if (newer) ui.warn(`"${app.show.meta.name}": ${newer[0].toLowerCase()}${newer.slice(1)}. Saved here, the file says this older version saved it.`, 20000);
  if (app.repaired) { app.repaired = false; return; }
  notes = notes.filter((n) => n !== newer);
  const fixed = notes.length ? `, with ${notes.length === 1 ? 'one thing' : `${notes.length} things`} put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}` : '';
  const fit = app.fitOffer;
  app.fitOffer = '';
  const fitName = fit ? app.shows.find((m) => m.id === fit)?.name : '';
  ui.toast(`Opened "${app.show.meta.name}"${more}${box}${fixed}${fit ? `. Its lights aren't the ones of "${fitName}": play it on that rig?` : ''}`, fit ? 15000 : notes.length || box ? 10000 : 5000,
    fit ? { label: 'Fit it to the rig here…', run: () => { ui.fitFrom = fit; ui.modal = 'fitRig'; } } : undefined);
}

// (letters of any language stay: "Bühnenshow Größe" was saved as B_hnenshow_Gr_e)
// the name a show kept beside one of its name gets (R63-5): the file's own name when it says more
// than the show's ("group-A.luxdmx.json": "group-A"); a file the app named itself (the show's name
// and when, "Class_template 2027-01-01 16.22"): the show's name with the time; else the show's name
// (numbered after, as ever)
export function keepBothName(show: string, file: string): string {
  const base = file.replace(/\.(luxdmx\.)?(json|zip)$/i, '').replace(/\.luxdmx$/i, '').trim();
  if (!base) return show;
  const plain = (x: string) => x.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
  const dated = /^(.*?)[ _](\d{4}-\d{2}-\d{2}) (\d{2})\.(\d{2})(?: handout)?(?: \(\d+\))?$/.exec(base);
  if (dated && plain(dated[1]) === plain(show)) return `${show} (${dated[2]} ${dated[3]}.${dated[4]})`;
  const bare = base.replace(/ \(\d+\)$/, '');
  return plain(bare) === plain(show) ? show : bare.slice(0, 80);
}
export const fileName = (s: Show) => (s.meta.name || 'show').replace(/[^\p{L}\p{N}_-]+/gu, '_');
// a show file's name with when it was saved ("Tour 2026-12-23 18.40"): two laptops' copies tell apart
const p2 = (n: number) => String(n).padStart(2, '0');
export const datedName = (s: Show, when = new Date()) => `${fileName(s)} ${when.getFullYear()}-${p2(when.getMonth() + 1)}-${p2(when.getDate())} ${p2(when.getHours())}.${p2(when.getMinutes())}`;
export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
