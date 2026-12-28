// The output thread's copy of the show, put together from the pieces the page sends
// (app/showText.ts makes them, R46-5). No Svelte here: this runs in the thread.
import type { Show } from '../model/types';

// How the pieces fit: the show's keys in order, each a piece id, cueLists a list of lists, each of
// those its keys in order, cues a list of piece ids
export type ListLayout = ([string, number] | ['cues', number[]])[];
export type ShowLayout = ([string, number] | ['cueLists', ListLayout[]])[];
export interface ShowParts { layout: ShowLayout; parts: [number, string][]; all: number[] }
type Obj = Record<string, unknown>;

// A show put together from its pieces, each parsed once. What didn't change
// keeps its object (the engine's caches keyed by a list or the presets stay right: they're the same
// text); a list with a changed piece is a new object, the show is a new object every time.
export class ShowFromParts {
  private parsed = new Map<number, unknown>();
  private lists = new Map<string, { obj: Obj }>();
  // the pieces of a message: parsed (each a separate step, so a big one can be spread over frames)
  take(parts: [number, string][]) { for (const [id, json] of parts) this.parsed.set(id, JSON.parse(json)); }
  build(layout: ShowLayout, changed: Set<number>): Show {
    const s: Obj = {}, seen = new Set<number>(), lists = new Map<string, { obj: Obj }>();
    for (const e of layout) {
      if (e[0] === 'cueLists' && Array.isArray(e[1])) {
        s.cueLists = (e[1] as ListLayout[]).map((lay) => {
          const key = JSON.stringify(lay), was = this.lists.get(key);
          const ids = lay.flatMap((x) => (Array.isArray(x[1]) ? x[1] : [x[1]]));
          for (const id of ids) seen.add(id);
          if (was && !ids.some((id) => changed.has(id))) { lists.set(key, was); return was.obj; }
          const l: Obj = {};
          for (const x of lay) l[x[0]] = Array.isArray(x[1]) ? x[1].map((id) => this.parsed.get(id)) : this.parsed.get(x[1]);
          lists.set(key, { obj: l });
          return l;
        });
        continue;
      }
      const id = e[1] as number;
      seen.add(id);
      s[e[0]] = this.parsed.get(id);
    }
    // (pieces no longer in the show: gone)
    for (const id of this.parsed.keys()) if (!seen.has(id)) this.parsed.delete(id);
    this.lists = lists;
    return s as unknown as Show;
  }
  has(id: number) { return this.parsed.has(id); }
  reset() { this.parsed.clear(); this.lists.clear(); }
}
