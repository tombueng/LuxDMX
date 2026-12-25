// A show with its songs in one .zip: what the show names goes in (each song once, the venue model),
// comes out under the same keys; a song the browser hasn't got is left out and said; a zip of
// someone else's with a show file in it still opens; anything else says what's wrong.
import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { bundle, crc32, isZip, storedOf, unbundle } from './bundle';
import { emptyShow } from '../model/format';
import type { Show } from '../model/types';

function show(): Show {
  const s = emptyShow();
  s.timeline = { audio: { name: 'Two.mp3', duration: 3, store: 'abc:Two.mp3' }, duration: 3, items: [] } as unknown as Show['timeline'];
  s.setlist = { before: [{ audio: { name: 'One.mp3', duration: 2, store: 'abc:One.mp3' }, duration: 2, items: [] }], after: [
    { audio: { name: 'Two.mp3', duration: 3, store: 'abc:Two.mp3' }, duration: 3, items: [] },          // (the same file twice in the set)
    { demo: true, duration: 30, items: [] },
    { audio: { name: 'Gone.mp3', duration: 1, store: 'abc:Gone.mp3' }, duration: 1, items: [] },
  ] } as unknown as Show['setlist'];
  s.settings.stage3d = { model: { name: 'club.glb', store: 'model:club', scale: 1, x: 0, y: 0, z: 0, yaw: 0 } };
  return s;
}
const bytes = (n: number, k: number) => new Blob([new Uint8Array(n).map((_, i) => (i * k) & 255)]);
const store: Record<string, Blob> = { 'abc:One.mp3': bytes(1000, 3), 'abc:Two.mp3': bytes(2000, 7), 'model:club': bytes(500, 11) };
const get = { song: async (k: string) => store[k], model: async (k: string) => store[k] };

describe('a show with its songs', () => {
  it('names each song once (the one up and the set\'s), and the venue', () => {
    const st = storedOf(show());
    expect(st.songs.map((s) => s.key)).toEqual(['abc:One.mp3', 'abc:Two.mp3', 'abc:Gone.mp3']);
    expect(st.model).toEqual({ key: 'model:club', name: 'club.glb' });
    expect(storedOf(emptyShow())).toEqual({ songs: [], model: undefined });
  });
  it('goes into a zip and comes out the same, under the same keys; a missing song is said', async () => {
    const s = show(), json = JSON.stringify({ name: 'x' });
    const b = await bundle(json, s, get);
    expect(b.songs).toBe(2);
    expect(b.missing).toEqual(['Gone.mp3']);
    const raw = new Uint8Array(await b.blob.arrayBuffer());
    expect(isZip(raw)).toBe(true);
    const u = await unbundle(raw);
    expect(u.json).toBe(json);
    expect(u.songs.map((x) => x.key)).toEqual(['abc:One.mp3', 'abc:Two.mp3']);
    for (const x of u.songs) expect(new Uint8Array(await x.blob.arrayBuffer())).toEqual(new Uint8Array(await store[x.key].arrayBuffer()));
    expect(u.model?.key).toBe('model:club');
    expect(new Uint8Array(await u.model!.blob.arrayBuffer())).toEqual(new Uint8Array(await store['model:club'].arrayBuffer()));
  });
  it('a zip with only a show file in it opens; no show in it, or not a zip, says so', async () => {
    const plain = zipSync({ 'party.luxdmx.json': strToU8('{"a":1}') });
    expect(await unbundle(plain)).toEqual({ json: '{"a":1}', songs: [], model: undefined });
    await expect(unbundle(zipSync({ 'a.txt': strToU8('hi') }))).rejects.toThrow(/no show/);
    await expect(unbundle(strToU8('PK\u0003\u0004 not really'))).rejects.toThrow(/could not read/);
    expect(isZip(strToU8('{"format"'))).toBe(false);
  });
  // R33-10: never the whole zip in memory. The songs go in as the store's own Blobs (referenced,
  // not copied); what comes out is any zip tool's (and an older app's fflate) to read, checksums
  // right; a bundle from before (fflate's zipSync, the show file deflated) still opens.
  it('written as parts: any zip reader takes it, checksums and all', async () => {
    const b = await bundle('{"x":1}', show(), get);
    const files = unzipSync(new Uint8Array(await b.blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['manifest.json', 'show.luxdmx.json', 'songs/1 One.mp3', 'songs/2 Two.mp3', 'venue/club.glb']);
    expect(files['songs/2 Two.mp3']).toEqual(new Uint8Array(await store['abc:Two.mp3'].arrayBuffer()));
    // (the checksum in the directory is the bytes')
    const raw = new Uint8Array(await b.blob.arrayBuffer()), dv = new DataView(raw.buffer);
    const crcAt = raw.length - 22 - (46 + 'manifest.json'.length) + 16;
    const man = files['manifest.json'];
    expect(dv.getUint32(crcAt, true)).toBe(crc32(man));
  });
  it('says how far it is', async () => {
    const seen: number[] = [];
    await bundle('{}', show(), get, (done, total) => seen.push(done / total));
    expect(seen.at(-1)).toBe(1);
    expect(seen.every((v, i) => !i || v >= seen[i - 1])).toBe(true);
  });
  it('a bundle from before (zipSync, the show deflated) opens the same', async () => {
    const old = zipSync({ 'show.luxdmx.json': strToU8('{"old":true}'), 'songs/1 a.mp3': [new Uint8Array([1, 2, 3]), { level: 0 }], 'manifest.json': strToU8(JSON.stringify({ format: 'luxdmx-bundle', version: 1, show: 'show.luxdmx.json', songs: [{ key: 'k:a', file: 'songs/1 a.mp3' }] })) });
    const u = await unbundle(new Blob([old as Uint8Array<ArrayBuffer>]));
    expect(u.json).toBe('{"old":true}');
    expect(new Uint8Array(await u.songs[0].blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });
});
