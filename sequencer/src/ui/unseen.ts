// Save and Leave of a look changed off stage, and what they say.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

const onNow = () => { const u = app.unseen; return !!u && app.engine.status(u.list).cue === u.cue; };

export function saveUnseen() {
  const name = app.unseenCue?.name ?? '', on = onNow();
  if (app.saveUnseen()) app.toastUndo(on ? `"${name}" saved: it's the look on stage, the lights have it now` : `"${name}" saved. The stage didn't change`);
  else ui.toast(`"${name}" is as it was: nothing changed`);
}
// another look while one is being changed: the first one's changes have their way back
export function editUnseen(list: string, cue: string) { if (app.unseen) leaveUnseen(); app.editUnseen(list, cue); }
export function leaveUnseen() {
  const name = app.unseenCue?.name ?? '', was = app.leaveUnseen();
  if (!was || (!Object.keys(was.values).length && !was.fx.length)) return;
  ui.toast(`Left: "${name}" stays as it was`, 8000, { label: 'Go on editing', run: () => {
    editUnseen(was.list, was.cue);
    app.programmer = was.values;
    for (const id of was.fx) app.toggleEffect(id);
  } });
}
