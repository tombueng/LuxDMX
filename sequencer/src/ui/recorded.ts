// What Record says, and the lights a look leaves as they are made dark in it.
import { untrack } from 'svelte';
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { partialOf } from '../model/partial';
import { lampOf } from './partialLooks';
import type { CueList } from '../model/types';

// This very moment, straight after a change (the plain copy is made a moment later)
const now = (l: CueList) => untrack(() => partialOf(app.show, l, lampOf(app)));

// The lights a look leaves as they are: dark in it from now on. How many.
export function othersDark(list: CueList, cueIds: string[]): number {
  const p = now(list);
  let n = 0;
  app.checkpoint();
  for (const c of list.cues) if (cueIds.includes(c.id)) for (const id of p.get(c.id)?.left ?? []) { c.values[id] = { intensity: 0 }; n++; }
  // (on stage now: they go dark with it, not the next time)
  if (n) { app.engine.refresh(list.id); app.markDirty(0); }
  return n;
}

// After Record: what happened, and when the new look leaves some lights as they are, that, with the
// way to have them dark in it.
export function saidRecorded(ok: boolean, said = 'Recorded', nothing = 'Nothing to record: select lights and change something first') {
  if (!ok) { ui.toast(nothing); return; }
  const id = app.cueSel[app.cueSel.length - 1], list = app.show.cueLists.find((l) => l.cues.some((c) => c.id === id)), p = list && now(list).get(id);
  // (its name is made from what's in it: say it, and a tap or F2 gives it one of your own)
  if (!p) {
    const c = list?.cues.find((x) => x.id === id);
    ui.toast(c && !app.recordedAside ? `${said}: "${c.name}"` : said, 5000, c && app.view === 'program' ? { label: 'Name it', run: () => { ui.renameCue = c.id; } } : undefined);
    return;
  }
  ui.toast(`${said}. ${p.has} light${p.has === 1 ? ' is' : 's are'} in it, the other ${p.left.length} stay as they are when you play it`, 9000,
    { label: 'Dark in it', run: () => { const k = othersDark(list!, [id]); if (k) app.toastUndo(`The other ${k === 1 ? 'light is' : `${k} are`} dark in it now`); } });
}
