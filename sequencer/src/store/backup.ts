// Every show in this browser in one .zip (luxdmx-backup-<date>.zip): each show file as it always
// is (shows/<name>.luxdmx.json, opened on its own too), "My fixtures" (the fixture types made or
// imported here), "My looks" (R34-9, my-looks.json, when there are any) and a manifest with each show's id, so opening the backup again knows which show
// is which. A browser can clear its storage (Safari after seven days unvisited, Chrome when the disk
// is short): this is the one file that brings everything back.
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import type { FixtureType } from '../model/types';
import { mendFixtureTypes } from '../model/mend';
import { mendLook, type MyLook } from '../model/lookLib';
import { ENTRY_LIMITS, unzipSafe, ZipLimitError } from './zipLimits';

export interface BackupShow { id: string; name: string; json: string }
export interface Backup { shows: BackupShow[]; types: FixtureType[]; looks?: MyLook[]; made?: string; notes?: string[] }
interface Manifest { format: 'luxdmx-backup'; version: 1; made: string; shows: { id: string; name: string; file: string }[]; types?: string; looks?: string }

const MANIFEST = 'backup.json', TYPES = 'my-fixtures.json', LOOKS = 'my-looks.json';
// (a name a zip takes anywhere: no slashes, nothing odd)
const safe = (n: string) => n.replace(/[^\p{L}\p{N}_\- ()]+/gu, '_').slice(0, 80) || 'show';

export function makeBackup(b: Backup, made = new Date().toISOString()): Uint8Array {
  const files: Zippable = {}, man: Manifest = { format: 'luxdmx-backup', version: 1, made, shows: [] };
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
  files[MANIFEST] = strToU8(JSON.stringify(man, null, 1));
  return zipSync(files);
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
  const files = unzip((n) => (named.has(n) ? ENTRY_LIMITS.show : n === typesFile || n === looksFile ? ENTRY_LIMITS.types : undefined));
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
  return { shows, types, ...(looks.length ? { looks } : {}), made: man.made, ...(notes.length ? { notes } : {}) };
}

// Putting a backup back, never over a show without asking: one that's here already (the same id, or
// another show of the same name) is asked about, "Replace it", "Keep both" (the backup's comes in
// as a copy) or skipped. A show the same as the one here goes by without a question.
export type Clash = 'replace' | 'both' | 'skip';
export interface RestoreDeps {
  have: { id: string; name: string }[];
  same: (id: string, json: string) => Promise<boolean>;   // is the one here the same show as the backup's
  ask: (s: BackupShow, here: { id: string; name: string }) => Promise<Clash>;
  write: (id: string, s: BackupShow) => Promise<void>;
  newId: () => string;
}
export interface Restored { added: string[]; replaced: string[]; copies: string[]; skipped: string[]; same: string[] }
export async function restoreShows(shows: BackupShow[], d: RestoreDeps): Promise<Restored> {
  const r: Restored = { added: [], replaced: [], copies: [], skipped: [], same: [] };
  for (const s of shows) {
    const here = d.have.find((h) => h.id === s.id) ?? d.have.find((h) => h.name === s.name);
    if (!here) { await d.write(s.id, s); r.added.push(s.name); continue; }
    if (here.id === s.id && await d.same(s.id, s.json)) { r.same.push(s.name); continue; }
    const c = await d.ask(s, here);
    if (c === 'replace') { await d.write(here.id, s); r.replaced.push(s.name); }
    else if (c === 'both') { await d.write(d.newId(), { ...s, name: `${s.name} (from the backup)` }); r.copies.push(s.name); }
    else r.skipped.push(s.name);
  }
  return r;
}
