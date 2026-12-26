// A seasonal copy that keeps up with its main show (R38-10): the Christmas copy of "Sunday service"
// should get the address fixed in the main show last week. A copy made with Duplicate says what it's
// based on (`meta.basedOn`, 1.14.0: the main show's own id and name, and which lights the main show
// had when they were last alike), and "Bring the patch over" takes the main show's patch: its lights
// (type, mode, address, name, number, place, setup), the lights it has that the copy hasn't, the ones
// it no longer has (only those the copy got from it: the copy's own extra lights, the tree, stay) and
// its groups. The cues, looks, lists and pages stay the copy's own; a new light comes in dark.
// Lights are matched by their id, which Duplicate and Keep both keep.
import type { Fixture, Group, Show } from './types';
import { compareShows, type Change } from './compare';

export interface BasedOn { id: string; name: string; at: string; lights?: string[] }
export interface PatchPlan {
  changed: string[];                 // lights in both, set up otherwise in the main show
  added: Fixture[];                  // the main show's lights the copy hasn't (and didn't leave out)
  removed: string[];                 // lights the copy got from the main show that it no longer has
  groups: Group[];                   // the groups as they'll be (new ones and changed ones), by id
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
// a light's setup, everything but its id
const setup = (f: Fixture) => { const { id: _id, ...rest } = f; return rest; };

export function patchPlan(here: Show, main: Show, known?: string[]): PatchPlan {
  const hf = new Map(here.fixtures.map((f) => [f.id, f])), mf = new Map(main.fixtures.map((f) => [f.id, f]));
  const knew = known ? new Set(known) : null;
  const changed = main.fixtures.filter((f) => hf.has(f.id) && !same(setup(f), setup(hf.get(f.id)!))).map((f) => f.id);
  // (one the main show had at the last match and the copy hasn't: the copy left it out on purpose)
  const added = main.fixtures.filter((f) => !hf.has(f.id) && !knew?.has(f.id)).map(clone);
  const removed = knew ? here.fixtures.filter((f) => knew.has(f.id) && !mf.has(f.id)).map((f) => f.id) : [];
  // groups: the main show's lights in it (those that will be here), then the copy's own ones in it
  const will = new Set([...here.fixtures.map((f) => f.id).filter((id) => !removed.includes(id)), ...added.map((f) => f.id)]);
  const groups: Group[] = [];
  for (const g of main.groups) {
    if (g.auto) continue;
    const h = here.groups.find((x) => x.id === g.id);
    const own = h ? h.fixtures.filter((id) => !mf.has(id) && will.has(id)) : [];
    const n: Group = { ...clone(g), fixtures: [...g.fixtures.filter((id) => will.has(id)), ...own] };
    if (h) { if (h.num !== undefined) n.num = h.num; else delete n.num; }
    if (n.cells && !same(n.fixtures, g.fixtures)) delete n.cells;
    if (!h || !same(n, h)) groups.push(n);
  }
  return { changed, added, removed, groups };
}
export const planSize = (p: PatchPlan) => p.changed.length + p.added.length + p.removed.length + p.groups.length;

// The copy with the plan applied, plainly (a light's record taken as it is): what Bring it over
// will make of the patch, to say it before (the app does the same, refitting the looks of a light
// that's another type or mode now)
export function withPatch(here: Show, main: Show, p: PatchPlan): Show {
  const s = clone(here), mf = new Map(main.fixtures.map((f) => [f.id, f]));
  s.fixtures = s.fixtures.filter((f) => !p.removed.includes(f.id)).map((f) => (p.changed.includes(f.id) ? clone(mf.get(f.id)!) : f));
  s.fixtures.push(...clone(p.added));
  for (const t of main.fixtureTypes) if (!s.fixtureTypes.some((x) => x.id === t.id) && s.fixtures.some((f) => f.typeId === t.id)) s.fixtureTypes.push(clone(t));
  for (const g of p.groups) { const i = s.groups.findIndex((x) => x.id === g.id); if (i >= 0) s.groups[i] = clone(g); else s.groups.push(clone(g)); }
  return s;
}
// ...and what that changes, in the words of What changed (the patch and the groups)
export function planSaid(here: Show, main: Show, p: PatchPlan): Change[] {
  return compareShows(here, withPatch(here, main, p)).changes.filter((c) => c.area === 'light' || c.area === 'group');
}
// what a copy of `main` says it's based on (now, as alike as they are)
export const basedOnOf = (main: Show): BasedOn => ({ id: main.meta.id ?? '', name: main.meta.name, at: new Date().toISOString(), lights: main.fixtures.map((f) => f.id) });
