// R33-10: songs no show uses any more are freed, with care: a song stays while a saved show, a
// version of any show, the open show or one of its Undo steps names it; a show that can't be read
// frees nothing.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { History } from '../app/history';

const kept = new Map<string, number>();
let shows: Record<string, string> = {}, versions: Record<string, string> = {}, broken = false;
vi.mock('./audio', () => ({
  songSizes: async () => new Map(kept),
  deleteSongs: async (ks: string[]) => { for (const k of ks) kept.delete(k); },
}));
vi.mock('./shows', () => ({
  listShows: async () => Object.keys(shows).map((id) => ({ id })),
  readShow: async (id: string) => { if (broken) throw new Error('blocked'); return shows[id]; },
}));
vi.mock('./versions', () => ({
  allVersionIds: async () => Object.keys(versions),
  readVersion: async (id: string) => versions[id],
}));
const { keysIn, songSpace, sweepSongs } = await import('./songSweep');
const song = (k: string) => JSON.stringify({ timeline: { audio: { name: 'x.mp3', duration: 3, store: k }, items: [] } });

beforeEach(() => {
  kept.clear(); broken = false;
  for (const [k, n] of [['sha256-a', 100], ['sha256-b', 200], ['sha256-c', 300], ['old:x.mp3', 50], ['sha256-undo', 70]] as const) kept.set(k, n);
  shows = { s1: song('sha256-a') };
  versions = { v1: JSON.stringify({ setlist: { before: [{ audio: { store: 'old:x.mp3' } }] } }, null, 2) };
});

describe('freeing songs no show uses', () => {
  it('finds the keys in a show text, pretty-printed or not', () => {
    expect([...keysIn('{"a":{"store":"sha256-1"},"b":{ "store" : "k:Swan \\"Lake\\".mp3" }}')]).toEqual(['sha256-1', 'k:Swan "Lake".mp3']);
  });
  it('a saved show, a version, the open show and an Undo step keep theirs; the rest goes', async () => {
    const h = new History(50, 1e7);
    h.reset(song('sha256-undo')); h.push(song('sha256-b'));          // (Undo would bring sha256-undo back)
    const extra = [song('sha256-b'), h.top, ...h.texts()];
    const s = await songSpace(extra);
    expect(s).toEqual({ songs: 5, bytes: 720, unused: ['sha256-c'], unusedBytes: 300 });
    expect(await sweepSongs(extra)).toEqual({ removed: 1, bytes: 300 });
    expect([...kept.keys()].sort()).toEqual(['old:x.mp3', 'sha256-a', 'sha256-b', 'sha256-undo']);
  });
  it('a show that can\'t be read: nothing is freed', async () => {
    broken = true;
    await expect(sweepSongs([])).rejects.toThrow();
    expect(kept.size).toBe(5);
  });
  it('History.texts gives every step back, both ways', () => {
    const h = new History(50, 1e7);
    h.reset('one'); h.push('two'); h.push('three'); h.move();
    expect([...h.texts()]).toEqual(['one', 'three']);
  });
});
