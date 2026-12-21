// Save and Leave of a look changed off stage (or a new one built there), and what they say.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

const onNow = () => { const u = app.unseen; return !!u && app.engine.status(u.list).cue === u.cue; };

export function saveUnseen() {
  if (app.unseen?.fresh) return saidFresh(app.saveUnseen());
  const name = app.unseenCue?.name ?? '', on = onNow();
  if (app.saveUnseen()) app.toastUndo(on ? `"${name}" saved: it's the look on stage, the lights have it now` : `"${name}" saved. The stage didn't change`);
  else ui.toast(`"${name}" is as it was: nothing changed`);
}
// A new look saved off stage: what it's called and where it went, and the way to put it on stage
export function saidFresh(ok: boolean) {
  if (!ok) { ui.toast('Nothing in the new look yet: pick some lights and set them first'); return; }
  const id = app.recordedUnseen, list = app.show.cueLists.find((l) => l.cues.some((c) => c.id === id)), c = list?.cues.find((x) => x.id === id);
  if (!list || !c) return;
  ui.toast(`"${c.name}" saved as a new look in ${list.name}. The stage didn't change`, 8000, { label: 'Show it now', run: () => {
    const i = list.cues.findIndex((x) => x.id === c.id);
    if (i >= 0) app.jump(list.id, i);
  } });
}
// another look while one is being changed: the first one's changes have their way back
export function editUnseen(list: string, cue: string) { if (app.unseen) leaveUnseen(); app.editUnseen(list, cue); }
export function newUnseen(list?: string) { if (app.unseen) leaveUnseen(); app.newUnseen(list); }
export function leaveUnseen() {
  const fresh = !!app.unseen?.fresh, name = app.unseenCue?.name ?? '', was = app.leaveUnseen();
  if (!was || (!Object.keys(was.values).length && !was.fx.length)) return;
  ui.toast(fresh ? 'Left: the new look is gone' : `Left: "${name}" stays as it was`, 8000, { label: fresh ? 'Get it back' : 'Go on editing', run: () => {
    if (was.fresh) newUnseen(was.list); else editUnseen(was.list, was.cue);
    app.programmer = was.values;
    for (const id of was.fx) app.toggleEffect(id);
  } });
}
