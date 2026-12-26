// A show with its songs in one file (.luxdmx.zip), for taking it to another computer: the show file as
// it always is, and every song this browser keeps for it (the one that's up and the set's others)
// and its own 3D venue, under the keys the show names them by. Opened elsewhere, they go into that
// browser's store under the same keys, and the show finds them as if they'd always been there. (A
// plain show file only names its songs: on another computer each one had to be found again.)
//
// Never the whole zip in memory (R33-10): 25 pieces as WAV are a gigabyte or more, too much for a
// tablet's tab. The zip is written as a Blob of parts, each song the browser's own Blob of it (not
// read into memory, only once through for its checksum), and read the same way: the directory at
// its end first, then each file as a slice of the picked file. Everything is stored uncompressed (a
// song is compressed already). Zips from before (fflate's zipSync, a deflated show file) still open.
import { strFromU8, strToU8 } from 'fflate';
import { checkEntries, dirEntries, ENTRY_LIMITS, inflateCapped, ZipLimitError, type ZipEntry } from './zipLimits';
import { songsOf } from '../model/timeline';
import type { Show } from '../model/types';

export interface Stored { key: string; name: string }
export interface Unbundled { json: string; songs: { key: string; blob: Blob }[]; model?: { key: string; blob: Blob } }
interface Manifest { format: 'luxdmx-bundle'; version: 1; show: string; songs: { key: string; file: string }[]; model?: { key: string; file: string } }
// how far it got: bytes done of all (for a progress bar), and what it's on
export type Progress = (done: number, total: number, what: string) => void;

const SHOW = 'show.luxdmx.json', MANIFEST = 'manifest.json';

// the files this browser keeps for the show: its songs (each once) and its venue model
export function storedOf(show: Show): { songs: Stored[]; model?: Stored } {
  const seen = new Set<string>(), songs: Stored[] = [];
  for (const tl of songsOf(show)) {
    const a = tl.audio;
    if (a?.store && !seen.has(a.store)) { seen.add(a.store); songs.push({ key: a.store, name: a.name }); }
  }
  const m = show.settings.stage3d?.model;
  return { songs, model: m?.store ? { key: m.store, name: m.name } : undefined };
}

// (a name a zip takes anywhere: no slashes, nothing odd)
const safe = (n: string) => n.replace(/[^\w.\- ()]+/g, '_').slice(-120) || 'file';

// ---- CRC-32 (a zip's checksum of each file), in steps over a Blob
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b: Uint8Array, prev = 0): number {
  let c = ~prev >>> 0;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
const STEP = 4 << 20;
async function crcOf(b: Blob, step?: (n: number) => void): Promise<number> {
  let c = 0;
  for (let o = 0; o < b.size; o += STEP) { const u = new Uint8Array(await b.slice(o, o + STEP).arrayBuffer()); c = crc32(u, c); step?.(u.length); }
  return c;
}

// ---- writing (stored entries, sizes and checksums in the headers: no data descriptors)
const LIMIT = 0xffffffff;
interface Entry { name: Uint8Array; crc: number; size: number; offset: number }
function header(sig: number, len: number) { const b = new Uint8Array(len), v = new DataView(b.buffer); v.setUint32(0, sig, true); return { b, v }; }
function localHeader(e: Entry): Uint8Array {
  const { b, v } = header(0x04034b50, 30 + e.name.length);
  v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);         // version, UTF-8 names, stored
  v.setUint16(10, 0, true); v.setUint16(12, 0x21, true);                                    // 1980-01-01 00:00
  v.setUint32(14, e.crc, true); v.setUint32(18, e.size, true); v.setUint32(22, e.size, true);
  v.setUint16(26, e.name.length, true); v.setUint16(28, 0, true);
  b.set(e.name, 30);
  return b;
}
function centralHeader(e: Entry): Uint8Array {
  const { b, v } = header(0x02014b50, 46 + e.name.length);
  v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x0800, true); v.setUint16(10, 0, true);
  v.setUint16(12, 0, true); v.setUint16(14, 0x21, true);
  v.setUint32(16, e.crc, true); v.setUint32(20, e.size, true); v.setUint32(24, e.size, true);
  v.setUint16(28, e.name.length, true);
  v.setUint32(42, e.offset, true);
  b.set(e.name, 46);
  return b;
}
function endRecord(n: number, size: number, offset: number): Uint8Array {
  const { b, v } = header(0x06054b50, 22);
  v.setUint16(8, n, true); v.setUint16(10, n, true); v.setUint32(12, size, true); v.setUint32(16, offset, true);
  return b;
}
// a zip of these files, as a Blob of parts (the files' own Blobs are only referenced)
export async function zipOf(files: { name: string; data: Blob }[], progress?: Progress): Promise<Blob> {
  const total = files.reduce((n, f) => n + f.data.size, 0);
  const parts: BlobPart[] = [], entries: Entry[] = [];
  let offset = 0, done = 0;
  for (const f of files) {
    const crc = await crcOf(f.data, (n) => { done += n; progress?.(done, total, f.name); });
    const e: Entry = { name: strToU8(f.name), crc, size: f.data.size, offset };
    const h = localHeader(e);
    parts.push(h as Uint8Array<ArrayBuffer>, f.data);
    entries.push(e);
    offset += h.length + f.data.size;
    if (offset > LIMIT) throw new Error('the songs together are over 4 GB, too much for one file: save fewer songs at once, or as mp3');
  }
  const dir = entries.map(centralHeader), dirSize = dir.reduce((n, d) => n + d.length, 0);
  parts.push(...(dir as Uint8Array<ArrayBuffer>[]), endRecord(entries.length, dirSize, offset) as Uint8Array<ArrayBuffer>);
  return new Blob(parts, { type: 'application/zip' });
}

// The bundle; `missing`: what the show names but this browser hasn't got (left out, said).
// `progress`: bytes gone through of all the songs (their checksums), for a progress bar.
export async function bundle(json: string, show: Show, get: { song: (key: string) => Promise<Blob | undefined>; model: (key: string) => Promise<Blob | undefined> }, progress?: Progress) {
  const { songs, model } = storedOf(show);
  const files: { name: string; data: Blob }[] = [{ name: SHOW, data: new Blob([json]) }];
  const man: Manifest = { format: 'luxdmx-bundle', version: 1, show: SHOW, songs: [] };
  const missing: string[] = [];
  let bytes = 0;
  for (const [i, s] of songs.entries()) {
    const b = await get.song(s.key).catch(() => undefined);
    if (!b) { missing.push(s.name); continue; }
    const file = `songs/${i + 1} ${safe(s.name)}`;
    files.push({ name: file, data: b });
    man.songs.push({ key: s.key, file }); bytes += b.size;
  }
  if (model) {
    const b = await get.model(model.key).catch(() => undefined);
    if (b) { const file = `venue/${safe(model.name)}`; files.push({ name: file, data: b }); man.model = { key: model.key, file }; bytes += b.size; }
    else missing.push(model.name);
  }
  files.push({ name: MANIFEST, data: new Blob([JSON.stringify(man, null, 1)]) });
  return { blob: await zipOf(files, progress), songs: man.songs.length, bytes, missing };
}

export const isZip = (head: Uint8Array) => head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4;

// ---- reading: the directory at the end, then each file as a slice. What it says about each file's
// size is checked before anything is unpacked, and the unpacking counts (store/zipLimits.ts, R34-5)
type Listed = ZipEntry;
const damaged = () => new Error('could not read the file (a damaged .zip?)');
export async function zipList(file: Blob): Promise<Map<string, Listed>> {
  const tail = Math.min(file.size, 22 + 0xffff), at = file.size - tail;
  const end = new Uint8Array(await file.slice(at).arrayBuffer()), ev = new DataView(end.buffer);
  let e = -1;
  for (let i = end.length - 22; i >= 0; i--) if (ev.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw damaged();
  const n = ev.getUint16(e + 10, true), size = ev.getUint32(e + 12, true), off = ev.getUint32(e + 16, true);
  if (off === LIMIT || size === LIMIT || off + size > file.size) throw damaged();
  const dir = new Uint8Array(await file.slice(off, off + size).arrayBuffer());
  return new Map(dirEntries(dir, n).map((x) => [x.name, x]));
}
export async function blobOf(file: Blob, f: Listed): Promise<Blob> {
  const h = new DataView(await file.slice(f.offset, f.offset + 30).arrayBuffer());
  if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw damaged();
  const start = f.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true), data = file.slice(start, start + f.csize);
  if (f.method === 0) return data;
  if (f.method === 8) return new Blob([inflateCapped(new Uint8Array(await data.arrayBuffer()), f.usize, f.name) as Uint8Array<ArrayBuffer>]);
  throw damaged();
}
const textOf = async (file: Blob, f: Listed) => strFromU8(new Uint8Array(await (await blobOf(file, f)).arrayBuffer()));

// what's in a bundle (a zip that isn't one: an error that says so). The songs come as slices of the
// file: they're read when they go into the store, one at a time.
export async function unbundle(src: Blob | Uint8Array): Promise<Unbundled> {
  const file = src instanceof Blob ? src : new Blob([src as Uint8Array<ArrayBuffer>]);
  let list: Map<string, Listed>;
  try { list = await zipList(file); } catch (e) { throw e instanceof ZipLimitError ? e : damaged(); }
  // (the manifest first, within its limit; then the show and the songs it names, within theirs,
  // all of them checked before any is unpacked)
  const m = list.get(MANIFEST);
  if (m) checkEntries([m], () => ENTRY_LIMITS.manifest);
  let man: Manifest | undefined;
  try { man = m ? (JSON.parse(await textOf(file, m)) as Manifest) : undefined; } catch (e) { if (e instanceof ZipLimitError) throw e; man = undefined; }
  // (a zip without our manifest: a show file inside it is still opened, on its own)
  const showName = man?.show && list.has(man.show) ? man.show : [...list.keys()].find((n) => /\.json$/i.test(n) && n !== MANIFEST);
  if (!showName) throw new Error('there is no show in this .zip');
  const media = new Set([...(Array.isArray(man?.songs) ? man.songs : []).map((s) => s?.file), man?.model?.file].filter((f): f is string => typeof f === 'string'));
  checkEntries([...list.values()], (n) => (n === showName ? ENTRY_LIMITS.show : media.has(n) ? (list.get(n)?.method === 0 ? Infinity : ENTRY_LIMITS.media) : undefined));   // (a stored song is as big as it is: read in slices, never unpacked)
  let json: string;
  try { json = await textOf(file, list.get(showName)!); } catch (e) { throw e instanceof ZipLimitError ? e : damaged(); }
  const songs: Unbundled['songs'] = [];
  for (const s of Array.isArray(man?.songs) ? man.songs : []) {
    const f = s && typeof s.key === 'string' && typeof s.file === 'string' ? list.get(s.file) : undefined;
    if (f) songs.push({ key: s.key, blob: await blobOf(file, f) });
  }
  const mf = man?.model && typeof man.model.key === 'string' ? list.get(man.model.file) : undefined;
  return { json, songs, model: mf && man?.model ? { key: man.model.key, blob: await blobOf(file, mf) } : undefined };
}

// Putting a bundle's songs and venue into this browser's store, never over something else (R34-4).
// A song's key is a fingerprint of its music (store/audio.ts contentKey): it's worked out again from
// the bytes, and the song is kept under that, whatever the file says (a file naming another
// recording's key replaced that recording in every show that plays it). A key from before content
// keys, and the venue's (`<show>:<file name>`): never written over a different file kept under it;
// then it goes in under a key of its own. `remap`: the keys the show has to be told (its old key: the
// one it's kept under now); `wrong`: songs whose key named different music (said).
export interface KeepDeps {
  contentKey: (b: Blob) => Promise<string>;
  isContentKey: (k: string) => boolean;
  getSong: (k: string) => Promise<Blob | undefined>; putSong: (k: string, b: Blob) => Promise<void>;
  getModel: (k: string) => Promise<Blob | undefined>; putModel: (k: string, b: Blob) => Promise<void>;
  step?: (i: number, of: number) => void;
}
export interface Kept { remap: Map<string, string>; lost: number; model: boolean; wrong: number }
export async function keepBundled(u: Pick<Unbundled, 'songs' | 'model'>, d: KeepDeps): Promise<Kept> {
  const r: Kept = { remap: new Map(), lost: 0, model: false, wrong: 0 };
  const same = async (a: Blob, b: Blob) => a.size === b.size && (await d.contentKey(a)) === (await d.contentKey(b));
  for (const [i, s] of u.songs.entries()) {
    d.step?.(i, u.songs.length);
    try {
      let key = s.key;
      if (d.isContentKey(s.key)) {
        key = await d.contentKey(s.blob);
        // (a key of the same kind that doesn't match: the file named somebody else's music. One of
        // the other kind, made where the browser works the fingerprint out another way, is fine)
        if (key !== s.key && key.split('-')[0] === s.key.split('-')[0]) r.wrong++;
      } else {
        const old = await d.getSong(s.key).catch(() => undefined);
        if (old && !(await same(old, s.blob))) key = await d.contentKey(s.blob);
      }
      if (key !== s.key) r.remap.set(s.key, key);
      await d.putSong(key, s.blob);
    } catch { r.lost++; }
  }
  if (u.model) {
    try {
      const m = u.model, old = await d.getModel(m.key).catch(() => undefined);
      let key = m.key;
      if (old && !(await same(old, m.blob))) { key = `${m.key}#${(await d.contentKey(m.blob)).slice(0, 20)}`; r.remap.set(m.key, key); }
      await d.putModel(key, m.blob);
    } catch { r.model = true; }
  }
  return r;
}
// the show file with its songs' and venue's keys as they're kept here (`store` wherever it is)
export function remapStore(json: string, remap: Map<string, string>): string {
  if (!remap.size) return json;
  try { return JSON.stringify(JSON.parse(json, (k, v) => (k === 'store' && typeof v === 'string' && remap.has(v) ? remap.get(v) : v))); } catch { return json; }
}
