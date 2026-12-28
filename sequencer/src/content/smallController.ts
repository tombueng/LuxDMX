// A small controller (R45-5): 8 pads and 8 knobs, the kind a busker has in the bag. What goes on it,
// asked once: the busker's moves (GO, Blackout, Autopilot, Drop) and the first four looks, or eight
// looks; the knobs always the Master, effect speed and size, the tempo, then the lists' levels. What
// the page doesn't have yet is added to it (at its end), so every pad has a tile to light up. Pure:
// the same page and show give the same plan.
import type { CueList, Show, Widget } from '../model/types';
import { isMachineList } from './busking';

export const SMALL_PADS = 8, SMALL_KNOBS = 8;
export type PadPlan = 'moves' | 'looks';

type W = Widget;
const isSpecial = (w: W, d: string) => w.type === 'special' && w.do === d;
const isFader = (w: W, t: string, ref?: string) => w.type === 'fader' && w.target === t && (ref === undefined || w.ref === ref);

// `order`: the widget ids in the order the walk asks for them (pads first); `add`: the ones the page
// gets. `list`: the list Live plays (GO, its looks).
export function smallPlan(show: Show, widgets: readonly W[], list: CueList | undefined, plan: PadPlan, isMachineFx: (id: string) => boolean = () => false): { order: string[]; add: W[] } {
  const add: W[] = [], have = [...widgets];
  const find = (ok: (w: W) => boolean, make: () => W | undefined): string | undefined => {
    const w = have.find(ok);
    if (w) return w.id;
    const n = make();
    if (!n) return undefined;
    add.push(n); have.push(n);
    return n.id;
  };
  const pads: string[] = [];
  if (plan === 'moves') {
    if (list) { const id = find((w) => w.type === 'list' && w.list === list.id && w.action === 'go', () => ({ id: `small-go-${list.id}`, type: 'list', list: list.id, action: 'go', label: 'GO' })); if (id) pads.push(id); }
    for (const [d, label] of [['blackout', ''], ['autopilot', ''], ['drop', 'Drop']] as const) {
      const id = find((w) => isSpecial(w, d), () => ({ id: `small-${d}`, type: 'special', do: d, ...(label ? { label } : {}) }) as W);
      if (id) pads.push(id);
    }
  }
  // the looks: the page's look tiles first (in its order), then the list's next looks
  const looks = have.filter((w) => w.type === 'cue').map((w) => w.id);
  for (const id of looks) if (pads.length < SMALL_PADS && !pads.includes(id)) pads.push(id);
  for (const c of list?.cues ?? []) {
    if (pads.length >= SMALL_PADS) break;
    const id = find((w) => w.type === 'cue' && w.list === list!.id && w.cue === c.id, () => ({ id: `small-cue-${c.id}`, type: 'cue', list: list!.id, cue: c.id }));
    if (id && !pads.includes(id)) pads.push(id);
  }
  const knobs: string[] = [];
  for (const [t, label] of [['grand', 'Master'], ['fxSpeed', 'FX speed'], ['fxSize', 'FX size'], ['bpm', 'Tempo']] as const) {
    const id = find((w) => isFader(w, t), () => ({ id: `small-${t}`, type: 'fader', target: t, label }) as W);
    if (id) knobs.push(id);
  }
  for (const l of show.cueLists) {
    if (knobs.length >= SMALL_KNOBS) break;
    if (!l.cues.length || isMachineList(l, isMachineFx)) continue;
    const id = find((w) => isFader(w, 'list', l.id), () => ({ id: `small-lvl-${l.id}`, type: 'fader', target: 'list', ref: l.id }));
    if (id) knobs.push(id);
  }
  return { order: [...pads.slice(0, SMALL_PADS), ...knobs.slice(0, SMALL_KNOBS)], add };
}

// what a plan puts on the pads, said in a line (the question asks with it)
export const padsSaid = (plan: PadPlan) => (plan === 'moves' ? 'GO, Blackout, Autopilot, Drop and your first four looks' : 'your first eight looks');
