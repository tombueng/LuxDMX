// "Show it off": whatever lights are patched, a little show on them right now, to show a friend.
// The demo beat when no song is loaded, its looks placed by "Light this song for me" on the beat's
// own parts, the 3D stage, and Play. Undo takes it all back; Pause stops it.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { lightIt } from './lightIt';
import { sectionStarts } from '../timeline/beat';

export async function showOff(): Promise<void> {
  // (locked for the service: a kid tapped it during the sermon and the church got a techno beat)
  if (app.locked) { ui.toast('Locked for the show: unlock to play a demo', 3000); return; }
  if (!app.show.fixtures.length) { ui.toast('No lights yet: add a few first', 5000, { label: 'Add lights', run: () => (ui.modal = 'myLights') }); return; }
  const P = app.timeline, showId = app.showId;
  // (blind with a box there: the friend is looking at the real lights)
  if (app.output === 'blind' && app.bridges.some((b) => b.state === 'ready') && !(await app.askOnStage())) return;
  if (P.playing) P.pause();
  const t = app.show.timeline;
  if (!t || (!t.audio && !t.demo)) P.useDemo();
  const T = app.show.timeline!;
  const parts = T.demo && !T.sections?.length ? sectionStarts().map((x) => ({ name: x.name, at: x.at, energy: x.energy })) : undefined;
  await lightIt(parts);
  if (app.showId !== showId || !app.show.timeline?.items.length) return;
  // (a few lights with no room picked: the small pub stage, in the big hall they were dots)
  const s3 = app.show.settings.stage3d;
  if (app.show.fixtures.length <= 10 && !s3?.room && !s3?.model) app.show.settings.stage3d = { ...(s3 ?? {}), room: 'pub' };
  ui.stage3d = true;
  P.seek(0);
  await P.play();
}
