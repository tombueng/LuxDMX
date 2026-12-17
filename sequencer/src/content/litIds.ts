// What "Light this song for me" (lightSong.ts) placed on a song, told from what a hand did there.
import type { TimelineItem } from '../model/timeline';

// An id says what was placed and where (`ls<way>-<how many>-<nth>-<ms>-<length ms>`), so later it can
// be told whether a hand has moved, stretched or removed something since.
const MINE = /^ls(\d+)-(\d+)-\d+-(-?\d+)-(\d+)$/;
export const ms = (s: number) => Math.round(s * 1000);
export const isLit = (id: string) => MINE.test(id);
export const litWayOf = (items: readonly TimelineItem[]): number | undefined => { const m = items.map((i) => MINE.exec(i.id)).find(Boolean); return m ? Number(m[1]) : undefined; };
// how many of its own a hand has changed since (moved, another length or fade, gone)
export function litChanged(items: readonly TimelineItem[]): number {
  let want = 0, same = 0;
  for (const i of items) {
    const m = MINE.exec(i.id);
    if (!m) continue;
    want = Number(m[2]);
    if (ms(i.at) === Number(m[3]) && ms(i.len ?? 0) === Number(m[4]) && !i.curves?.length) same++;
  }
  return want - same;
}
