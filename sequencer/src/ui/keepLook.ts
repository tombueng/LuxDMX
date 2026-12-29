// A busker's moves on Live that are a key and a button both (R45-3, R45-4): keep what's on stage as a
// new look (K), follow the music or not (M). Said in one line each.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { isPlay } from '../model/library';

export function keepLookNow() {
  if (app.locked || app.playOnly) { ui.toast('Locked: the show stays as it is', 3000); return; }
  const l = app.liveList;
  if (l && isPlay(l)) { ui.toast(`${l.name} runs as a play: record its cues in Program (R there)`, 4000); return; }
  const r = app.keepStage();
  if (!r) { ui.toast('No lights to keep yet', 3000); return; }
  // (its key, when the page has one for it: the made-up page numbers the first twenty looks)
  const key = app.pages.flatMap((p) => p.widgets).find((w) => w.type === 'cue' && w.cue === r.cue.id)?.key;
  app.toastUndo(`Kept as "${r.cue.name}", look ${r.list.cues.length} of ${r.list.name}${key ? ` (key ${key.replace('`', '` held + ').replace('⇧', 'Shift+')})` : ''}. The stage stays as it is`);
}

export async function listenNow() {
  try {
    await app.followMusic(!app.music.on);
    ui.toast(app.music.on ? 'Following the music (♪): the tempo, the chases and the Autopilot go by what it hears. M again stops it' : 'Not listening: the show\'s own tempo again', 5000);
  } catch (e) { ui.toast(`Can't listen: ${(e as Error).message}`, 7000); }
}
