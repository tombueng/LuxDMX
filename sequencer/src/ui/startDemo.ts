// Starting the big demo, from the welcome or the command palette: on a real song when it comes down
// (the lights cued to its parts), on the demo beat when it doesn't (offline, its site blocked here)
// or when that's what was picked. Picked in the welcome, the song comes down first (its progress on
// the tile), so the show starts with its music. The demo the app opens on doesn't wait (openDemo).
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { CATALOG, GENRES, type CatalogSong } from '../timeline/catalog';
import { creditOf, downloadSong, SongError } from '../timeline/download';
import { DEMO_SONG } from '../timeline/beat';
import { keepDemoSongs, keptIds, keptSong } from '../store/songCache';
import { DEMO_SHOW, SONGS_OFFERED, STAGE_3D_MINE } from '../store/kept';
import { draws3dFast } from '../perf/gpu';
import type { DemoInfo } from '../content/demos';
import { leaveStage } from './leave';

export { DEMO_SONG };
// the songs of the demos and the templates' shows
export async function demoSongIds(): Promise<string[]> {
  const [{ DEMOS }, { TEMPLATE_SHOWS }] = await Promise.all([import('../content/demos'), import('../content/templateShows')]);
  return [...new Set([...DEMOS.map((d) => d.song), ...Object.values(TEMPLATE_SHOWS).map((t) => t.song)].filter((x): x is string => !!x && !!demoSong(x)))];
}

// A line where megabytes cost: data saver on, a mobile connection, or a slow one (Chrome's
// navigator.connection; a browser that doesn't say counts as not lean). `slow`: only data saver
// and 2G (where even the demo's own song doesn't come down unasked).
type Conn = { saveData?: boolean; effectiveType?: string; type?: string };
export function leanLine(slow = false): boolean {
  const c = typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: Conn }).connection : undefined;
  if (!c) return false;
  if (c.saveData || c.effectiveType === '2g' || c.effectiveType === 'slow-2g') return true;
  return !slow && (c.type === 'cellular' || c.effectiveType === '3g');
}
// "92 MB"
export const mbOf = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

// The demos' and templates' songs not kept here yet: how many, and their size. The demos are made to
// play at a venue without internet only once these are kept (R37-2: they came down by themselves
// after the first demo, 100 MB without asking. Now only asked for: Keep the demo songs).
export async function demoSongsMissing(): Promise<{ ids: string[]; bytes: number }> {
  const all = await demoSongIds(), have = await keptIds(all);
  const ids = all.filter((id) => !have.has(id));
  return { ids, bytes: ids.reduce((n, id) => n + (demoSong(id)?.bytes ?? 8e6), 0) };
}
// Keep them, one after the other in the background (Shows: Keep the demo songs for offline, or the
// toast offering it). `progress`: how many are done of how many.
export async function keepTheDemoSongs(progress: (done: number, of: number) => void = () => {}): Promise<number> {
  const { ids } = await demoSongsMissing();
  let done = 0;
  progress(0, ids.length);
  await keepDemoSongs(ids, async (id) => { try { await downloadSong(demoSong(id)!, () => {}); } finally { progress(++done, ids.length); } });
  return (await demoSongsMissing()).ids.length;
}
// Once, after a demo has played with its song: the other demos' songs offered for offline, with
// their size. Never on a lean line (data saver, mobile, slow): Shows has the button for then.
async function offerTheDemoSongs() {
  if (SONGS_OFFERED.get() || leanLine() || typeof caches === 'undefined') return;
  const { ids, bytes } = await demoSongsMissing();
  if (!ids.length) return;
  const id = app.showId;
  // (after the show has had its start: the toast about the show comes first)
  await new Promise((r) => setTimeout(r, 9000));
  // (only while that demo is still open: it came up on Live in the person's own show, R42-8; asked
  // another time then. A browser that doesn't say what line it's on (Safari): "on Wi-Fi" said)
  if (app.showId !== id) return;
  SONGS_OFFERED.set(true);
  const unknownLine = typeof navigator === 'undefined' || !(navigator as Navigator & { connection?: unknown }).connection;
  ui.toast(`For a venue without internet: the other demos' songs (${ids.length}, ${mbOf(bytes)}) can be kept in this browser${unknownLine ? ' (best on Wi-Fi, not on mobile data)' : ''}.`, 12000, {
    label: `Keep them (${mbOf(bytes)})`,
    run: async () => { ui.toast('The demo songs come down in the background…', 3000); const left = await keepTheDemoSongs(); ui.toast(left ? `${left} of the demo songs didn't come down: Shows, Keep the demo songs, tries again.` : 'The demo songs are kept: every demo plays without internet now.', 5000); },
  });
}
export const demoSong = (id: string | null) => (id ? CATALOG.find((s) => s.id === id) : undefined);

type Playable = Pick<DemoInfo, 'name' | 'build'>;
// `song`: a catalog id, or null for the demo beat. `ready`: the song is here (or isn't coming), the
// show is about to open. `stage`: which demo (content/demos.ts: festival, club, party, truss), or
// `t:` and a template's name: the template with its show (content/templateShows.ts).
// Thrown only when `signal` aborts it.
export async function startDemo(song: string | null = DEMO_SONG, progress: (got: number, total: number) => void = () => {}, signal?: AbortSignal, ready?: () => void, stage = 'festival', say = true) {
  const s = demoSong(song);
  let file: File | undefined, why = '';
  if (s) {
    try { file = await downloadSong(s, progress, signal); }
    catch (e) {
      if (signal?.aborted) throw e;
      why = e instanceof SongError ? e.message : `"${s.title}" can't be downloaded right now`;
    }
  }
  if (signal?.aborted) throw new DOMException('cancelled', 'AbortError');
  const d = await playable(stage);
  if (signal?.aborted) throw new DOMException('cancelled', 'AbortError');
  ready?.();
  await run(d, file ? s : undefined, file, why, say);
}
async function playable(stage: string): Promise<Playable> {
  const { demoById } = await import('../content/demos');
  const tpl = stage.startsWith('t:') ? (await import('../content/templateShows')).templatePlayable(stage.slice(2)) : undefined;
  return tpl ?? demoById(stage) ?? demoById('festival')!;
}
// the show opened and playing. `s` with no `file`: cued to that song, which comes later (openDemo)
async function run(d: Playable, s: CatalogSong | undefined, file: File | undefined, why: string, say: boolean) {
  await app.startShow(d.build(s));
  // (in 3D where it's drawn at speed, like a template or My lights; in software or on a weak chip in 2D,
  // the 3D button is there. 3D switched on by the person themselves stays theirs, R52-1)
  ui.stage3d = STAGE_3D_MINE.get() || draws3dFast();
  // (on the timeline with its stage beside it; on a phone, where the timeline has no room for the
  // stage, on the stage itself: the show is what's to see)
  const phone = typeof window !== 'undefined' && window.innerWidth <= 760;
  app.view = phone ? 'program' : 'timeline';
  if (file && s) {
    try {
      await app.timeline.loadFile(file, app.showId);
      const t = app.timeline.ensure();
      if (t.audio) { t.audio.catalog = s.id; t.audio.credit = creditOf(s); }
      app.markDirty(0);
    } catch { why = `"${s.title}" came down, but it doesn't play in this browser: the show runs without sound`; }
  }
  // (the show as it came, its song on it, is where Undo stops; saved like that, a reload has the song)
  app.forgetUndo();
  if (file) void app.persist(app.lastSnap);
  await app.timeline.play();
  // a demo's song used: the other demos' songs are offered for offline, once, with their size
  if (file && s) void offerTheDemoSongs();
  const len = Math.round(app.timeline.duration / 60), what = `${d.name}: ${app.show.fixtures.length} lights`;
  const s3 = ui.stage3d ? 'full screen on the 3D stage' : 'the stage is in 2D here (3D is slow on this computer), the 3D button is above it';
  if (why) ui.toast(`${why.replace(/\.$/, '')}. The demo plays on the demo beat instead (made here, nothing to download).`, 7000);
  else if (say && s && !file) ui.toast(`${what}. Its song, "${s.title}" by ${s.artist}, is coming down (${mbOf(s.bytes ?? 8e6)}) and comes in when it's here. Space pauses; Live (top) for the buttons; ${s3}.`, 7000);
  else if (say) ui.toast(file && s ? `${what}, to "${s.title}" by ${s.artist} (${GENRES[s.genre]}), cued to its parts. Space pauses; Live (top) for the buttons; ${s3}.`
    : `${what}, ${len} minute${len === 1 ? '' : 's'} on the demo beat. Space pauses; Live (top) for the buttons; ${s3}.`, 6000);
}

// The big demo the app opens on (and Shows' Play the demo with its intro), at once: it never waits
// for its song (R37-2: 7 MB before anything showed, 17 s on a good line, 80 on a slow one). Kept
// here from before: with it. Else it starts on the song's cues, the half minute before the song
// first (the crowd waiting, the house lights), and the song joins where the show is when it's
// down. Offline, data saver or 2G: on the demo beat, nothing to download.
// Nothing of the person's is ever replaced (R37-1): something done meanwhile (an edit, another
// show, a dialog, a box, on stage) and it doesn't open; the song coming late only goes on the demo
// as it came. `asked`: Shows' button, not the opening: on stage it asks first (leaveStage).
// False: not opened.
export async function openDemo(say = true, asked = false): Promise<boolean> {
  if (asked && !await leaveStage()) return false;
  const s = demoSong(DEMO_SONG)!;
  const was = { id: app.showId, undo: app.canUndo, modal: ui.modal, boxes: app.bridges.length, out: app.output };
  const free = () => app.showId === was.id && app.canUndo === was.undo && ui.modal === was.modal && app.bridges.length === was.boxes && app.output === was.out && (asked || app.output !== 'live') && !app.locked;
  const file = await keptSong(s.id) ?? undefined;
  const d = await playable('festival');
  if (!free()) return false;
  const later = !file && (typeof navigator === 'undefined' || navigator.onLine !== false) && !leanLine(true);
  await run(d, file || later ? s : undefined, file, '', say);
  if (later) void songLater(s, d, app.showId);
  return true;
}
// A reload while the opening demo's song was still on its way: it's asked for again (else the demo
// as it came would stay without sound)
export async function songStillComing() {
  const tl = app.show.timeline;
  if (!tl || tl.audio || tl.demo || DEMO_SHOW.get() !== app.showId || app.canUndo || app.locked) return;
  const s = demoSong(DEMO_SONG)!;
  if (Math.abs(tl.duration - s.duration) > 1) return;
  void songLater(s, await playable('festival'), app.showId);
}
// the opening demo's song, coming down after the show started: put on it if the demo is still as
// it came, else only kept (it's here next time)
async function songLater(s: CatalogSong, d: Playable, id: string) {
  const boxes = app.bridges.length, out = app.output;
  // (the demo as it came, nothing done to it, nothing connected or sent to the stage since)
  const still = () => app.showId === id && !app.canUndo && app.bridges.length === boxes && app.output === out && !app.locked;
  let file: File | undefined;
  app.timeline.coming = { show: id, title: s.title };
  try { file = await downloadSong(s, () => {}); } catch { /* below */ } finally { if (app.timeline.coming?.show === id) app.timeline.coming = null; }
  if (!still()) return;
  if (file) {
    try {
      if (await app.timeline.joinSong(file, id, still)) {
        const t = app.timeline.ensure();
        if (t.audio) { t.audio.catalog = s.id; t.audio.credit = creditOf(s); }
        app.markDirty(0);
        // (the demo with its song is still the demo as it came: where Undo stops)
        if (!app.canUndo || still()) { app.forgetUndo(); void app.persist(app.lastSnap); }
        void offerTheDemoSongs();
        return;
      }
    } catch { /* doesn't play here: the demo beat, below */ }
    if (!still()) return;
  }
  // (the song isn't coming: the demo as it came goes to the one on the demo beat, which has sound.
  // Never on stage: there it plays on without its song)
  if (app.output === 'live') { ui.toast(`"${s.title}" can't be downloaded right now: the demo plays on without its song.`, 7000); return; }
  // (the intro and the Start my own show chip go on with the copy: the swap a school's filter caused
  // took both away, R63-8. Undo forgotten before it's the demo again: a show with an Undo step isn't.
  // The copy that had no song goes last: deleting it can take a while, the demo plays meanwhile)
  const old = app.showId, demo = DEMO_SHOW.get(), talking = ui.intro;
  await app.startShow(d.build(undefined), false);
  app.forgetUndo();
  if (!demo || demo === old) DEMO_SHOW.set(app.showId);
  if (talking) ui.intro = true;
  app.view = typeof window !== 'undefined' && window.innerWidth <= 760 ? 'program' : 'timeline';
  await app.timeline.play();
  ui.toast(`"${s.title}" can't be downloaded right now. The demo plays on the demo beat instead (made here, nothing to download).`, 7000);
  if (app.shows.some((x) => x.id === old)) await app.deleteShow(old);
}
