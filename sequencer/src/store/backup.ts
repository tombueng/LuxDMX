// Every show in this browser in one .zip (luxdmx-backup-<date>.zip): each show file as it always
// is (shows/<name>.luxdmx.json, opened on its own too), "My fixtures" (the fixture types made or
// imported here), "My looks" (R34-9, my-looks.json, when there are any) and a manifest with each show's id, so opening the backup again knows which show
// is which. A browser can clear its storage (Safari after seven days unvisited, Chrome when the disk
// is short): this is the one file that brings everything back.
//
// Since R38-6 also: the pinned versions of each show (the house version of guest mode, the ones kept
// by hand: versions/<id>.luxdmx.json, their meta in the manifest), the browser settings that matter on
// a show day (settings.json: Stay on this version, Dim, Bright for the sun, what the app opens on),
// which show was open (`open`), and, when asked for, the songs and 3D venues the shows use (songs/,
// venues/, stored as they are). The manifest's `version` stays 1: everything new is optional, an
// older app reads the shows, My fixtures and My looks and leaves the rest; a backup from before has
// none of it and opens as it always did (STORAGE.md, FORMAT.md).
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import type { FixtureType } from '../model/types';
import type { VersionMeta } from './versions';
import { zipOf } from './bundle';
import { mendFixtureTypes } from '../model/mend';
import { mendLook, type MyLook } from '../model/lookLib';
import { ENTRY_LIMITS, unzipSafe, ZipLimitError } from './zipLimits';

export interface BackupShow { id: string; name: string; json: string }
export interface BackupVersion { meta: VersionMeta; text: string }
// the browser settings a backup carries (each one optional: only what this browser has set)
export interface BackupSettings { holdUpdates?: boolean; dim?: boolean; sun?: boolean; startWith?: string }
export interface BackupMedia { key: string; name?: string; blob: Blob }
export interface Backup {
  shows: BackupShow[]; types: FixtureType[]; looks?: MyLook[]; made?: string; notes?: string[];
  versions?: BackupVersion[]; settings?: BackupSettings; open?: string;
  songs?: BackupMedia[]; models?: BackupMedia[];
  // (reading: the songs and venues in the file, by key and where they are, read when they go in)
  media?: { songs: { key: string; file: string }[]; models: { key: string; file: string }[] };
  older?: boolean;        // (a backup from before R38-6: no versions, settings or open show in it)
}
interface Manifest {
  format: 'luxdmx-backup'; version: 1; made: string; shows: { id: string; name: string; file: string }[]; types?: string; looks?: string;
  versions?: { file: string; meta: VersionMeta }[]; settings?: string; open?: string;
  songs?: { key: string; file: string; name?: string }[]; models?: { key: string; file: string; name?: string }[];
}

const MANIFEST = 'backup.json', TYPES = 'my-fixtures.json', LOOKS = 'my-looks.json', SETTINGS = 'settings.json';
// (a name a zip takes anywhere: no slashes, nothing odd)
const safe = (n: string) => n.replace(/[^\p{L}\p{N}_\- ()]+/gu, '_').slice(0, 80) || 'show';

export function makeBackup(b: Backup, made = new Date().toISOString()): Uint8Array {
  const { files } = backupFiles(b, made);
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v as Uint8Array])) as Zippable);
}
// ...with songs and venues in it (they're megabytes: stored as they are, the zip made of Blobs that
// are only referenced, never held twice)
export async function makeBackupBlob(b: Backup, made = new Date().toISOString()): Promise<Blob> {
  if (!b.songs?.length && !b.models?.length) return new Blob([makeBackup(b, made) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
  const { files } = backupFiles(b, made);
  return zipOf(Object.entries(files).map(([name, v]) => ({ name, data: v instanceof Blob ? v : new Blob([v as Uint8Array<ArrayBuffer>]) })));
}
function backupFiles(b: Backup, made: string): { files: Record<string, Uint8Array | Blob>; man: Manifest } {
  const files: Record<string, Uint8Array | Blob> = {}, man: Manifest = { format: 'luxdmx-backup', version: 1, made, shows: [] };
  const used = new Set<string>();
  for (const s of b.shows) {
    let file = `shows/${safe(s.name)}.luxdmx.json`;
    for (let n = 2; used.has(file); n++) file = `shows/${safe(s.name)} ${n}.luxdmx.json`;   // (two shows of one name: both kept)
    used.add(file);
    files[file] = strToU8(s.json);
    man.shows.push({ id: s.id, name: s.name, file });
  }
  if (b.types.length) { files[TYPES] = strToU8(JSON.stringify(b.types, null, 1)); man.types = TYPES; }
  if (b.looks?.length) { files[LOOKS] = strToU8(JSON.stringify(b.looks, null, 1)); man.looks = LOOKS; }
  if (b.versions?.length) {
    man.versions = [];
    for (const v of b.versions) { const file = `versions/${safe(v.meta.id)}.luxdmx.json`; files[file] = strToU8(v.text); man.versions.push({ file, meta: v.meta }); }
  }
  if (b.settings && Object.keys(b.settings).length) { files[SETTINGS] = strToU8(JSON.stringify(b.settings, null, 1)); man.settings = SETTINGS; }
  if (b.open) man.open = b.open;
  const media = (list: BackupMedia[] | undefined, dir: string) => list?.map((m, i) => { const file = `${dir}/${i + 1} ${safe(m.name ?? m.key)}`; files[file] = m.blob; return { key: m.key, file, ...(m.name ? { name: m.name } : {}) }; });
  if (b.songs?.length) man.songs = media(b.songs, 'songs');
  if (b.models?.length) man.models = media(b.models, 'venues');
  files[MANIFEST] = strToU8(JSON.stringify(man, null, 1));
  return { files, man };
}

export const isBackup = (bytes: Uint8Array) => { try { return !!unzipSafe(bytes, (n) => (n === MANIFEST ? ENTRY_LIMITS.manifest : undefined))[MANIFEST]; } catch { return false; } };

// what's in a backup (anything else: an error that says what it is). Only what the manifest names is
// unpacked, each within its limit (store/zipLimits.ts, R34-5); My fixtures come mended, one by one:
// a broken one is left out, said in `notes` (it stopped Add fixtures for good, R34-3).
export function readBackup(bytes: Uint8Array): Backup {
  const unzip = (cap: (n: string) => number | undefined) => {
    try { return unzipSafe(bytes, cap); } catch (e) { throw e instanceof ZipLimitError ? e : new Error('could not read the file (a damaged .zip?)'); }
  };
  const head = unzip((n) => (n === MANIFEST || n === 'manifest.json' ? ENTRY_LIMITS.manifest : undefined));
  let man: Manifest | undefined;
  try { man = head[MANIFEST] ? (JSON.parse(strFromU8(head[MANIFEST])) as Manifest) : undefined; } catch { man = undefined; }
  if (man?.format !== 'luxdmx-backup') throw new Error(head['manifest.json'] ? 'this is one show with its songs, not a backup: open it with "Open a show file"' : 'this .zip is not a LuxDMX backup');
  if (man.version > 1) throw new Error('this backup was made by a newer version of the app: update it first');
  const named = new Set((Array.isArray(man.shows) ? man.shows : []).map((s) => s?.file).filter((f): f is string => typeof f === 'string'));
  const typesFile = typeof man.types === 'string' ? man.types : undefined, looksFile = typeof man.looks === 'string' ? man.looks : undefined;
  // (R38-6: versions and settings, each optional; songs and venues aren't unpacked here, see media)
  const vList = (Array.isArray(man.versions) ? man.versions : []).filter((v) => v && typeof v.file === 'string' && v.meta && typeof v.meta.id === 'string' && typeof v.meta.show === 'string');
  const vFiles = new Set(vList.map((v) => v.file)), settingsFile = typeof man.settings === 'string' ? man.settings : undefined;
  const files = unzip((n) => (named.has(n) || vFiles.has(n) ? ENTRY_LIMITS.show : n === typesFile || n === looksFile ? ENTRY_LIMITS.types : n === settingsFile ? ENTRY_LIMITS.manifest : undefined));
  const shows = (Array.isArray(man.shows) ? man.shows : []).filter((s) => s && typeof s.id === 'string' && typeof s.file === 'string' && files[s.file]).map((s) => ({ id: s.id, name: String(s.name ?? 'Untitled'), json: strFromU8(files[s.file]) }));
  let raw: unknown = [];
  const notes: string[] = [];
  try { raw = typesFile && files[typesFile] ? JSON.parse(strFromU8(files[typesFile])) : []; } catch { notes.push('My fixtures in the backup couldn\'t be read: left out'); }
  const types = mendFixtureTypes(raw, notes);
  // (My looks, each one that can be used; a backup from before has none)
  let looksRaw: unknown = [];
  try { looksRaw = looksFile && files[looksFile] ? JSON.parse(strFromU8(files[looksFile])) : []; } catch { notes.push('My looks in the backup couldn\'t be read: left out'); }
  const all = Array.isArray(looksRaw) ? looksRaw : [], looks = all.map(mendLook).filter((l): l is MyLook => !!l);
  if (looks.length < all.length) notes.push(`${all.length - looks.length} of My looks in the backup couldn't be used, left out`);
  const versions = vList.filter((v) => files[v.file]).map((v) => ({ meta: v.meta, text: strFromU8(files[v.file]) }));
  let settings: BackupSettings | undefined;
  try { settings = settingsFile && files[settingsFile] ? readSettings(JSON.parse(strFromU8(files[settingsFile]))) : undefined; } catch { notes.push('The settings in the backup couldn\'t be read: left as they are here'); }
  const mediaOf = (l: unknown) => (Array.isArray(l) ? l : []).filter((m): m is { key: string; file: string } => !!m && typeof m.key === 'string' && typeof m.file === 'string');
  const media = { songs: mediaOf(man.songs), models: mediaOf(man.models) };
  const older = !Array.isArray(man.versions) && !settingsFile && typeof man.open !== 'string';
  return { shows, types, ...(looks.length ? { looks } : {}), made: man.made, ...(notes.length ? { notes } : {}),
    ...(versions.length ? { versions } : {}), ...(settings ? { settings } : {}), ...(typeof man.open === 'string' ? { open: man.open } : {}),
    ...(media.songs.length || media.models.length ? { media } : {}), ...(older ? { older } : {}) };
}
// (only the settings it knows, each of the right kind: anything else in the file is left alone)
function readSettings(j: unknown): BackupSettings | undefined {
  if (!j || typeof j !== 'object') return undefined;
  const o = j as Record<string, unknown>, out: BackupSettings = {};
  for (const k of ['holdUpdates', 'dim', 'sun'] as const) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  if (typeof o.startWith === 'string' && ['mine', 'demo', 'empty', 'last'].includes(o.startWith)) out.startWith = o.startWith;
  return Object.keys(out).length ? out : undefined;
}

// Putting a backup back, never over a show without asking: one that's here already (the same id, or
// another show of the same name) is asked about, "Replace it", "Keep both" (the backup's comes in
// as a copy) or skipped. A show the same as the one here goes by without a question.
export type Clash = 'replace' | 'both' | 'skip';
export interface RestoreDeps {
  have: { id: string; name: string }[];
  same: (id: string, json: string) => Promise<boolean>;   // is the one here the same show as the backup's
  ask: (s: BackupShow, here: { id: string; name: string }) => Promise<Clash>;
  write: (id: string, s: BackupShow) => Promise<boolean | void>;      // (false: it wasn't written after all, a question said no)
  newId: () => string;
}
// `ids`: each backup show's id -> the id it has here now (its versions go with it, R38-6)
export interface Restored { added: string[]; replaced: string[]; copies: string[]; skipped: string[]; same: string[]; ids: Record<string, string> }
export async function restoreShows(shows: BackupShow[], d: RestoreDeps): Promise<Restored> {
  const r: Restored = { added: [], replaced: [], copies: [], skipped: [], same: [], ids: {} };
  for (const s of shows) {
    const here = d.have.find((h) => h.id === s.id) ?? d.have.find((h) => h.name === s.name);
    if (!here) { await d.write(s.id, s); r.added.push(s.name); r.ids[s.id] = s.id; continue; }
    if (here.id === s.id && await d.same(s.id, s.json)) { r.same.push(s.name); r.ids[s.id] = s.id; continue; }
    const c = await d.ask(s, here);
    if (c === 'replace') { if ((await d.write(here.id, s)) === false) r.skipped.push(s.name); else { r.replaced.push(s.name); r.ids[s.id] = here.id; } }
    else if (c === 'both') { const id = d.newId(); await d.write(id, { ...s, name: `${s.name} (from the backup)` }); r.copies.push(s.name); r.ids[s.id] = id; }
    else r.skipped.push(s.name);
  }
  return r;
}
