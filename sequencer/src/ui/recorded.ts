// What Record says, and the lights a look leaves as they are made dark in it.
import { untrack } from 'svelte';
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { partialOf } from '../model/partial';
import { lampOf } from './partialLooks';
import { saidFresh } from './unseen';
import type { CueList } from '../model/types';
import type { EditResult } from '../app/edit';

// This very moment, straight after a change: the plain copy when it's that (just saved, as after
// Record: reading the live show's proxies took 50 ms on a 300 cue list, twice), else the live show
const now = (l: CueList) => untrack(() => {
  const p = app.plainNow(), pl = p?.cueLists.find((x) => x.id === l.id);
  return pl ? partialOf(p!, pl, lampOf(app)) : partialOf(app.show, l, lampOf(app));
});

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

// Lights that came into the list with this look: the ones before it don't name them, so they stay
// on when one of those is played next. Which looks those are, and dark in all of them with one tap.
function newcomers(list: CueList, id: string): { ids: string[]; cues: string[] } | undefined {
  const me = list.cues.find((c) => c.id === id), others = list.cues.filter((c) => c.id !== id);
  if (!me || !others.length) return undefined;
  const p = now(list), ids = Object.keys(me.values).filter((f) => me.values[f].intensity !== 0 && others.every((c) => p.get(c.id)?.left.includes(f)));
  return ids.length ? { ids, cues: others.map((c) => c.id) } : undefined;
}
function askNewcomers(list: CueList, id: string): boolean {
  const n = newcomers(list, id);
  if (!n) return false;
  const name = (f: string) => app.show.fixtures.find((x) => x.id === f)?.name ?? 'a light';
  const who = n.ids.length < 3 ? n.ids.map(name).join(' and ') : `${n.ids.length} lights`, k = n.cues.length;
  ui.toast(`Recorded. ${who} ${n.ids.length === 1 ? 'is' : 'are'} new in this list: the other ${k === 1 ? 'look leaves' : `${k} looks leave`} ${n.ids.length === 1 ? 'it' : 'them'} on`, 10000, { label: k === 1 ? 'Dark in that one' : 'Dark in those', run: () => {
    app.checkpoint();
    for (const c of list.cues) if (n.cues.includes(c.id)) for (const f of n.ids) c.values[f] ??= { intensity: 0 };
    app.engine.refresh(list.id); app.markDirty(0);
    app.toastUndo(`${who} dark in ${k === 1 ? 'the other look' : `the other ${k} looks`} now`);
  } });
  return true;
}

// the programmer sets haze (U says what that means in a play only then, not at every update of a hazy cue)
export const hazeSet = () => Object.values(app.programmer).some((v) => typeof v.haze === 'number' && v.haze > 0);

// Haze put into a cue of a play: it stops at the next GO (by design: haze one cue starts doesn't
// drift on through the play). Said once, right then, with one tap to keep it running all show on a
// list of its own (R22-10). False: no haze there, nothing said.
export function saidHaze(listId: string, cueId: string, said: string): boolean {
  const ids = app.hazeStops(listId, cueId);
  if (!ids.length) return false;
  ui.toast(`${said}. The haze runs only in this cue: the next GO stops it`, 10000, { label: 'Keep it running', run: () => {
    const h = app.keepHaze(listId, cueId);
    if (h) app.toastUndo(`Haze runs on its own list "${h.name}" now, all show (its Release stops it)`);
  } });
  return true;
}

// What an edit did, said (R30-8): every record, update and save path hands its result here, so each
// says the same things the same way. In this order: why nothing happened; haze that stops at the next GO
// (with the way to keep it running); how far it tracks on (R22-5, with Cue only, or after a move the
// way to keep the cues' looks), and what the stage did; else what it did, with its one next step or Undo.
export function sayEdit(r: EditResult, ms = 2500): void {
  if (!r.ok) { ui.toast(r.said, 4000); return; }
  const said = r.stage ? `${r.said}. ${r.stage}` : r.said;
  if (r.haze && r.list && r.cue && saidHaze(r.list, r.cue, said)) return;
  if (r.tracks) {
    const move = !!r.move;
    ui.toast(`${r.said}. ${r.tracks}${r.stage ? `. ${r.stage}` : ''}`, 10000, { label: move ? 'Keep their looks' : 'Cue only', run: () => {
      if (app.cueOnly()) app.toastUndo(move ? 'The cues look as they did before the move' : 'Cue only: the cues after it look as they did');
      else ui.toast('Something else changed since: nothing was put back', 4000);
    } });
    return;
  }
  if (r.action) ui.toast(said, 10000, r.action);
  else if (r.undo) app.toastUndo(said);
  else ui.toast(said, ms);
}
// An edit to a play that changed the cues after it: said as sayEdit says it. False: nothing to say.
export function saidTracked(said: string): boolean {
  const r = app.edited({ ok: true, said });
  if (!r.tracks) return false;
  sayEdit(r);
  return true;
}
// A paste into a play: cues that look different here than where they came from (they bring only their
// own values) say so, with the way to have them as they played; then how far they track on.
export function saidPasted(n: number): void {
  const what = `Pasted ${n} cue${n > 1 ? 's' : ''}`, p = app.playedNote;
  if (p) {
    ui.toast(`${what}. ${p.differ} light${p.differ > 1 ? 's look' : ' looks'} different here than where ${n > 1 ? 'they were' : 'it was'} copied (${n > 1 ? 'they bring' : 'it brings'} only ${n > 1 ? 'their' : 'its'} own values)`, 10000, { label: 'As it played', run: () => {
      if (!app.pasteAsPlayed()) { ui.toast('Something else changed since: nothing was changed', 4000); return; }
      if (!saidTracked(n > 1 ? 'They look as they played' : 'It looks as it played')) app.toastUndo(n > 1 ? 'They look as they played' : 'It looks as it played');
    } });
    return;
  }
  if (saidTracked(what)) return;
  ui.toast(`${what}${app.cuePasteNote ? `. ${app.cuePasteNote}.` : ''}`, app.cuePasteNote ? 8000 : undefined);
}

// After Record: what happened, and when the new look leaves some lights as they are, that, with the
// way to have them dark in it.
export function saidRecorded(ok: boolean, said = 'Recorded', nothing = 'Nothing to record: select lights and change something first') {
  // (a new look built off stage: Record saves it as a cue, the stage stays as it is)
  if (app.unseen?.shown && app.unseen.fresh && !ok) return saidFresh(false);
  if (ok && app.recordedUnseen) return saidFresh(true);
  if (!ok) { ui.toast(app.unseen?.shown ? `Save or leave "${app.unseenCue?.name}" first: Record stores what's on stage` : nothing); return; }
  const id = app.cueSel[app.cueSel.length - 1], list = app.show.cueLists.find((l) => l.cues.some((c) => c.id === id));
  // (haze and tracking said as every edit says them, R30-8)
  const r = app.edited({ ok: true, said, list: list?.id, cue: id }, true);
  if (r.haze || r.tracks) return sayEdit(r);
  const p = list && now(list).get(id);
  // (its name is made from what's in it: say it, and a tap or F2 gives it one of your own)
  if (!p) {
    if (list && !app.recordedAside && askNewcomers(list, id)) return;
    const c = list?.cues.find((x) => x.id === id);
    ui.toast(c && !app.recordedAside ? `${said}: "${c.name}"` : said, 5000, c && app.view === 'program' ? { label: 'Name it', run: () => { ui.renameCue = c.id; } } : undefined);
    return;
  }
  ui.toast(`${said}. ${p.has} light${p.has === 1 ? ' is' : 's are'} in it, the other ${p.left.length} stay as they are when you play it`, 9000,
    { label: 'Dark in it', run: () => { const k = othersDark(list!, [id]); if (askNewcomers(list!, id)) return; if (k) app.toastUndo(`The other ${k === 1 ? 'light is' : `${k} are`} dark in it now`); } });
}
