// Songs no show uses any more (R33-10): every file loaded stayed in the browser for good, each new
// name and each re-export of a piece, also after its show was deleted. Freed with care: a song stays
// while any show saved here names it, any version of any show (round 30) does, or the open show or
// one of its Undo steps does (`extra`: their texts). If a show or a version can't be read, nothing
// is freed. (Another tab with a song loaded and its show not yet saved is the one gap: its show is
// saved within a moment of the load.)
import { deleteSongs, songSizes } from './audio';
import { listShows, readShow } from './shows';
import { allVersionIds, readVersion } from './versions';

const KEY = /"store"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
export function keysIn(text: string, into = new Set<string>()): Set<string> {
  for (const m of text.matchAll(KEY)) into.add(JSON.parse(`"${m[1]}"`) as string);
  return into;
}
export async function songsInUse(extra: Iterable<string>): Promise<Set<string>> {
  const used = new Set<string>();
  for (const t of extra) keysIn(t, used);
  for (const m of await listShows()) { const t = await readShow(m.id); if (t) keysIn(t, used); }
  for (const id of await allVersionIds()) { const t = await readVersion(id); if (t) keysIn(t, used); }
  return used;
}
export interface SongSpace { songs: number; bytes: number; unused: string[]; unusedBytes: number }
// how much the kept songs take, and which of them nothing names
export async function songSpace(extra: Iterable<string>): Promise<SongSpace> {
  const sizes = await songSizes(), used = await songsInUse(extra);
  const unused = [...sizes.keys()].filter((k) => !used.has(k));
  return { songs: sizes.size, bytes: [...sizes.values()].reduce((a, b) => a + b, 0), unused, unusedBytes: unused.reduce((a, k) => a + (sizes.get(k) ?? 0), 0) };
}
export async function sweepSongs(extra: Iterable<string>): Promise<{ removed: number; bytes: number }> {
  const s = await songSpace(extra);
  await deleteSongs(s.unused);
  return { removed: s.unused.length, bytes: s.unusedBytes };
}
