// How big a file the app opens, and a zip read safely (R34-5). A zip says in its directory how big
// each file in it unpacks to: that's checked first, before anything is unpacked (too many files, one
// too big for what it is, all of them together too big, or packed far tighter than real files pack:
// a 154 KB "show" that unpacks to 157 MB). The directory can lie, so the unpacking itself counts as
// it goes and stops the moment it passes what was said or allowed. The numbers are in STORAGE.md.
import { Inflate, strFromU8 } from 'fflate';

const MB = 1 << 20;
export const ZIP_LIMITS = {
  entries: 5000,            // files in one zip
  ratio: 200,               // unpacked : packed, for anything over ratioFrom (real JSON packs 5 to 30 times)
  ratioFrom: 1 * MB,
  total: 1024 * MB,         // everything unpacked from one zip (stored songs don't count: they aren't unpacked)
};
// one file in a zip, by what it is
export const ENTRY_LIMITS = {
  show: 64 * MB,            // a show file
  types: 32 * MB,           // My fixtures in a backup, an MVR's own types
  manifest: 1 * MB,         // a bundle's or a backup's list of what's in it
  gdtfDescription: 16 * MB, // a GDTF's description.xml
  scene: 64 * MB,           // an MVR's GeneralSceneDescription.xml
  gdtf: 64 * MB,            // a .gdtf inside an MVR
  media: 1024 * MB,         // a song or a 3D venue that was packed (old bundles); stored ones are as big as they are
};
// a file picked to open, by what it is (read whole)
export const FILE_LIMITS = {
  show: 64 * MB,            // a .luxdmx.json, a QLC+ workspace, an MVR scene .xml
  fixture: 8 * MB,          // a .qxf or an Open Fixture Library .json
  gdtf: 256 * MB,           // a .gdtf (its 3D models count, only its description is read)
  zip: 1024 * MB,           // an .mvr or a backup (read whole; a show with its songs is read in slices, any size)
};

const mb = (n: number) => (n >= MB ? `${Math.round((n / MB) * 10) / 10} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const tooBig = (size: number, max: number, what: string) => `it is ${mb(size)}, more than ${what} can be (${mb(max)} at most), so it isn't opened`;

export class ZipLimitError extends Error {}
const bomb = (name: string, packed: number, out: number) => new ZipLimitError(`"${name}" in this zip would unpack to ${mb(out)} from ${mb(packed)}, ${Math.round(out / Math.max(1, packed))} times its size. No real file packs like that: it's damaged or made to crash the app, so nothing was opened`);
const damaged = () => new Error('could not read the file (a damaged .zip?)');

export interface ZipEntry { name: string; method: number; csize: number; usize: number; offset: number }

// The checks on the directory, before anything is unpacked. `cap`: the most this one may be (by
// its name); `undefined`: not wanted (not unpacked, not counted).
export function checkEntries(entries: ZipEntry[], cap: (name: string) => number | undefined, total = ZIP_LIMITS.total): ZipEntry[] {
  if (entries.length > ZIP_LIMITS.entries) throw new ZipLimitError(`this zip has ${entries.length} files in it, more than any LuxDMX, GDTF or MVR file has (${ZIP_LIMITS.entries} at most), so it isn't opened`);
  let sum = 0;
  const wanted: ZipEntry[] = [];
  for (const e of entries) {
    const max = cap(e.name);
    if (max === undefined) continue;
    if (e.method !== 0 && e.method !== 8) throw new Error(`"${e.name}" in this zip is packed in a way the app can't unpack (only stored or deflated)`);
    if (e.usize > max) throw new ZipLimitError(`"${e.name}" in this zip unpacks to ${mb(e.usize)}, more than such a file can be (${mb(max)} at most), so it isn't opened`);
    if (e.method === 8 && e.usize > ZIP_LIMITS.ratioFrom && e.usize > e.csize * ZIP_LIMITS.ratio) throw bomb(e.name, e.csize, e.usize);
    if (e.method === 8) sum += e.usize;
    if (sum > total) throw new ZipLimitError(`this zip unpacks to more than ${mb(total)} in all, more than the app opens at once, so it isn't opened`);
    wanted.push(e);
  }
  return wanted;
}

// Unpacking one deflated file, counting as it goes: never more than `max` (what the directory said,
// within the limit), whatever the data says. In small steps, so a step can't blow up either.
const STEP = 16 * 1024;
export function inflateCapped(data: Uint8Array, max: number, name: string): Uint8Array {
  const parts: Uint8Array[] = [];
  let n = 0;
  const inf = new Inflate((chunk) => {
    n += chunk.length;
    if (n > max) throw bomb(name, data.length, n);
    parts.push(chunk);
  });
  for (let o = 0; o < data.length; o += STEP) inf.push(data.subarray(o, Math.min(data.length, o + STEP)), o + STEP >= data.length);
  if (!data.length) inf.push(new Uint8Array(0), true);
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// A zip's directory, from the bytes of the whole file
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw damaged();
  return dirEntries(bytes.subarray(dv.getUint32(e + 16, true), dv.getUint32(e + 16, true) + dv.getUint32(e + 12, true)), dv.getUint16(e + 10, true), dv.getUint32(e + 16, true) === 0xffffffff || dv.getUint32(e + 16, true) + dv.getUint32(e + 12, true) > bytes.length);
}
// the central directory's entries (`bad`: its place or size can't be right)
export function dirEntries(dir: Uint8Array, n: number, bad = false): ZipEntry[] {
  if (bad) throw damaged();
  if (n > ZIP_LIMITS.entries) throw new ZipLimitError(`this zip has ${n} files in it, more than any LuxDMX, GDTF or MVR file has (${ZIP_LIMITS.entries} at most), so it isn't opened`);
  const dv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), out: ZipEntry[] = [];
  for (let i = 0, k = 0; k < n; k++) {
    if (i + 46 > dir.length || dv.getUint32(i, true) !== 0x02014b50) throw damaged();
    const method = dv.getUint16(i + 10, true), csize = dv.getUint32(i + 20, true), usize = dv.getUint32(i + 24, true);
    const nl = dv.getUint16(i + 28, true), xl = dv.getUint16(i + 30, true), cl = dv.getUint16(i + 32, true), offset = dv.getUint32(i + 42, true);
    if (csize === 0xffffffff || usize === 0xffffffff || offset === 0xffffffff) throw damaged();     // (zip64: none of ours, too big anyway)
    out.push({ name: strFromU8(dir.subarray(i + 46, i + 46 + nl)), method, csize, usize, offset });
    i += 46 + nl + xl + cl;
  }
  return out;
}

// The files of a zip that are wanted (`cap` by name, as checkEntries), unpacked within the limits.
// Instead of fflate's unzipSync, which unpacks whatever the zip says, all of it, in one go.
export function unzipSafe(bytes: Uint8Array, cap: (name: string) => number | undefined, total?: number): Record<string, Uint8Array> {
  const wanted = checkEntries(listZip(bytes), cap, total), out: Record<string, Uint8Array> = {};
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const e of wanted) {
    if (e.offset + 30 > bytes.length || dv.getUint32(e.offset, true) !== 0x04034b50) throw damaged();
    const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
    if (start + e.csize > bytes.length) throw damaged();
    const data = bytes.subarray(start, start + e.csize);
    out[e.name] = e.method === 0 ? data : inflateCapped(data, e.usize, e.name);
  }
  return out;
}
