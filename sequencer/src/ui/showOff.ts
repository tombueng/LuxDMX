// "Show it off": whatever lights are patched, a little show on them right now, to show a friend.
// The demo beat when no song is loaded, its looks placed by "Light this song for me" on the beat's
// own parts, the 3D stage, and Play. Undo takes it all back; Pause stops it.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { lightIt } from './lightIt';
import { BAR_S, sectionStarts } from '../timeline/beat';

export async function showOff(): Promise<void> {
  // (locked for the service: a kid tapped it during the sermon and the church got a techno beat)
  if (app.locked) { ui.toast('Locked for the show: unlock to play a demo', 3000); return; }
  if (!app.show.fixtures.length) { ui.toast('No lights yet: add a few first', 5000, { label: 'Add lights', run: () => (ui.modal = 'myLights') }); return; }
  // (on Live it's the room, maybe a band playing: the looks on the Autopilot, no song, no sound, R45-7)
  if (app.view === 'live') return showOffLive();
  const P = app.timeline, showId = app.showId;
  // (blind with a box there: the friend is looking at the real lights)
  if (app.output === 'blind' && app.bridges.some((b) => b.state === 'ready') && !(await app.askOnStage())) return;
  if (P.playing) P.pause();
  const t = app.show.timeline;
  if (!t || (!t.audio && !t.demo)) P.useDemo();
  const T = app.show.timeline!;
  const starts = sectionStarts();
  const parts = T.demo && !T.sections?.length ? starts.map((x) => ({ name: x.name, at: x.at, energy: x.energy })) : undefined;
  // (R44-8) busy: a change every few bars and the heads moving, not a song lit for an evening. With no
  // band about (no band name, no band on the 3D stage) and heads or pixel bars in the rig, the DJ's
  // looks (they move and chase), not the band's starter looks. Same rig, same show: every time.
  const s0 = app.show.settings, band = s0.stage3d?.act === 'band' || !!s0.bandName;
  const odd = app.show.fixtures.some((f) => app.caps(f.id).position || app.caps(f.id).cells > 1);
  await lightIt(parts, undefined, { busy: true, dj: !band && odd });
  if (app.showId !== showId || !app.show.timeline?.items.length) return;
  // (a few lights with no room picked: the small pub stage, in the big hall they were dots)
  const s3 = app.show.settings.stage3d;
  if (app.show.fixtures.length <= 10 && !s3?.room && !s3?.model) app.show.settings.stage3d = { ...(s3 ?? {}), room: 'pub' };
  ui.stage3d = true;
  // (the demo beat: from just before its first drop, not its quiet intro: the friend sees it go)
  const drop = T.demo ? starts.find((x) => /drop/i.test(x.name)) : undefined;
  P.seek(drop ? Math.max(0, drop.at - 2 * BAR_S) : 0);
  await P.play();
}

// Show it off from Live (R45-7): at a session the band is the music. The looks the rig has (starter
// looks made for it when there are fewer than two; the DJ's, heads moving, on a rig with heads or bars
// and no band), and the Autopilot through them, following ♪ when it can listen, else on the show's
// tempo. No song is loaded, nothing sounds, every key stays the busker's (P stops the Autopilot,
// Backspace and the looks work as ever). Undo takes the looks back.
export async function showOffLive(): Promise<void> {
  const showId = app.showId;
  if (app.output === 'blind' && app.bridges.some((b) => b.state === 'ready') && !(await app.askOnStage())) return;
  let l = app.liveList, made = 0;
  if (!l || l.cues.length < 2) {
    const s0 = app.show.settings, band = s0.stage3d?.act === 'band' || !!s0.bandName;
    const odd = app.show.fixtures.some((f) => app.caps(f.id).position || app.caps(f.id).cells > 1);
    made = app.makeStarterLooks(!band && odd);
    if (!made) { ui.toast('No lights it could make looks for (only fog, machines or lasers)', 6000); return; }
    l = app.liveList;
  }
  if (app.showId !== showId || !l) return;
  const said = app.autopilot ? `Autopilot on: a new look every ${app.autoGo} bar${app.autoGo === 1 ? '' : 's'}` : await app.setAutopilot(true);
  ui.toast(`${made ? `Made ${made} looks for your lights. ` : ''}${said.replace(/\.$/, '')}. No song, no sound: your keys still play (P stops the Autopilot)${made ? ', Undo takes the looks back' : ''}.`, 10000);
}
