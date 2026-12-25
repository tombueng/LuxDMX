// Which looks leave lights out (model/partial.ts), once per list per change of the show: the tiles
// ask on every tick.
import { untrack } from 'svelte';
import type { app as theApp } from '../app.svelte';
import { partialOf } from '../model/partial';
import type { Show } from '../model/types';

type App = typeof theApp;
type Partials = ReturnType<typeof partialOf>;
let at: { rev: number; show: string; plain: Show; lists: Map<string, Partials> } | null = null;
export const lampOf = (app: App) => (id: string) => app.kinds[id] !== 'fog' && app.kinds[id] !== 'sfx' && app.kinds[id] !== 'laser';
export function partials(app: App, listId: string): Partials {
  const rev = app.showRev;                       // (read: a tile follows the show)
  return untrack(() => {
    if (!at || at.rev !== rev || at.show !== app.showId) at = { rev, show: app.showId, plain: app.plain, lists: new Map() };
    let p = at.lists.get(listId);
    if (!p) { const l = at.plain.cueLists.find((x) => x.id === listId); at.lists.set(listId, (p = l ? partialOf(at.plain, l, lampOf(app)) : new Map())); }
    return p;
  });
}
