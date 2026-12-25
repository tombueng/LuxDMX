// The music of a song that isn't on this device, given back (R33-4): from the Timeline or from
// Live's "Find the music". The file is the song's music whatever it's called now (renamed on the
// stick, "07 Swan Lake.mp3" for "Swan Lake.mp3"); the song keeps its tempo, first downbeat, parts
// and cues. A file of another length is asked about first (a cut or a longer edit puts the cues
// after it off). Finding the tempo and parts again is the message's button, never done unasked.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { clockOf, songIndex, songName } from '../model/timeline';
import { Declined, ShowChanged } from '../timeline/player.svelte';
import { analyzeAudio } from '../timeline/songAnalysis';

export async function findMusic(f: File, say = true): Promise<boolean> {
  const P = app.timeline, tl = app.show.timeline, was = tl?.audio?.duration ?? 0, name = songName(tl, songIndex(app.show));
  const accept = async (b: AudioBuffer) => !(was > 0) || Math.abs(b.duration - was) <= 1
    || ui.confirm('Another length', `"${f.name}" is ${clockOf(b.duration, false)} long, "${name}" was made on ${clockOf(was, false)}. Cues after a cut (or an added bit) come at the wrong time. Use it anyway?`, 'Use it', false);
  try { await P.loadFile(f, app.showId, false, accept); } catch (e) {
    if (e instanceof Declined || e instanceof ShowChanged) return false;
    ui.toast(`"${f.name}" doesn't play here (an mp3, wav, ogg or m4a does)`, 4000);
    return false;
  }
  if (say) ui.toast(`"${f.name}" is the music of "${name}" now. Its tempo, parts and cues are as they were.`, 7000, { label: 'Find tempo and parts again', run: () => findAgain() });
  return true;
}

// the tempo, first downbeat and parts found from the sound once more (asked for: hand-set ones go)
export async function findAgain(): Promise<void> {
  const P = app.timeline, buf = P.song, forShow = app.showId, tl = app.show.timeline;
  if (!buf || !tl) { ui.toast('The song has no music here to listen to', 3000); return; }
  let a;
  try { a = await analyzeAudio(buf); } catch { a = null; }
  if (app.showId !== forShow || app.show.timeline !== tl) return;
  if (!a?.bpm) { ui.toast('No steady beat found: type its tempo (BPM) or tap it', 5000); return; }
  app.checkpoint();
  tl.bpm = a.bpm; tl.offset = a.offset;
  if (a.sections.length) tl.sections = a.sections.map((x) => ({ ...x })); else delete tl.sections;
  app.markDirty(0);
  ui.toast(`${Math.round(a.bpm * 10) / 10} BPM, ${a.sections.length} part${a.sections.length === 1 ? '' : 's'} found (Undo puts yours back)`, 6000);
}

// the file picker for it (from a question or a button: the click that opened it is the one the
// browser wants)
export function pickMusic(): void {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'audio/*';
  inp.setAttribute('aria-label', 'The music for this song');
  inp.onchange = () => { const f = inp.files?.[0]; inp.remove(); if (f) void findMusic(f); };
  inp.hidden = true; document.body.append(inp);
  inp.click();
}
