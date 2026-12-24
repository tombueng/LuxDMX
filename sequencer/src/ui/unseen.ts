// Save and Leave of a look changed off stage (or a new one built there), and what they say.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { sayEdit } from './recorded';

export function saveUnseen(opt: { cueOnly?: boolean } = {}) { sayEdit(app.saveOffStage(opt)); }
// A new look saved off stage: what it's called and where it went, and the way to put it on stage
export function saidFresh(ok: boolean) { sayEdit(app.freshSaid(ok)); }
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
