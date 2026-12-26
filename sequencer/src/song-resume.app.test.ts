// @vitest-environment happy-dom
// The song after the page went away mid-song (review 40): a browser restart (a new tab, the tab's
// own copy gone) brings the song back with the cues, playing on where it is by now, the stage the
// song's for now before anything goes out, and Play doesn't go to cue 1 (R40-5); after a reload
// or a crash the song's look for now is on at once, not the one from before the page went, and the
// song goes on from where it is when it really starts (R40-9).
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import type { App } from './app.harness';

// a song with a cue every 2 s, cue k puts dimmer 1 at k + 1 (so the stage says which cue it is)
function songShow(app: App) {
  smallShow(app);
  const cues = Array.from({ length: 60 }, (_, k) => ({ id: `c${k}`, name: `C${k}`, values: { p1: { intensity: (k + 1) / 255 } }, fade: 0, advance: { mode: 'manual' as const } }));
  app.show.cueLists = [{ id: 'S', name: 'Song', end: 'stop', cues }];
  app.show.timeline = { name: 'Opener', duration: 120, bpm: 120, offset: 0, items: cues.map((c, k) => ({ id: `i${k}`, at: 2 * k, lane: 'list:S', do: { do: 'goto', list: 'S', cue: c.id } })) };
  app.show.setlist = { before: [], after: [{ name: 'Second', duration: 30, bpm: 120, offset: 0, items: [] }] };
  app.checkpoint();
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// the browser closed: the old page answers no other tab any more (it would say it's playing)
const gone = (app: App) => { app.timeline.pause(); app.channel?.close(); app.channel = null; };
// what was kept for a cold start, moved `ago` ms into the past (the browser was gone that long)
function agedLastPlayed(id: string, ago: number) {
  const key = `luxdmx.seq.lastplay.${id}`, raw = JSON.parse(localStorage.getItem(key)!);
  raw.data.at -= ago;
  localStorage.setItem(key, JSON.stringify(raw));
  return raw.data;
}

describe('a browser restart mid-song (R40-5)', () => {
  it('the song comes back with the cues, playing on where it is by now; the stage is that cue before anything goes out', async () => {
    const first = await freshApp();
    songShow(first.app);
    first.app.timeline.seek(5);                                       // on cue 2 (4 s)
    await first.app.timeline.play(false);
    first.tick(3);
    first.app.savePlayback(performance.now() + 1e6);
    const kept = agedLastPlayed(first.app.showId, 20_000);            // 20 s later the browser is back
    expect(kept.tl).toMatchObject({ song: 0, name: 'Opener', playing: true });
    expect(kept.tl.pos).toBeGreaterThan(4.9);
    gone(first.app);
    // a new tab: this tab's own copy is gone, localStorage has this evening's
    sessionStorage.removeItem('luxdmx.seq.playing');
    const again = await freshApp({ keepStorage: true });
    const { app } = again;
    await wait(400);                                                  // (the other tabs are asked first)
    // the song where it is by now: about 25 s, cue 12; before R40-5 it was at 0:00 on cue 2
    expect(app.timeline.position).toBeGreaterThan(24.5);
    expect(app.engine.status('S').index).toBe(12);
    // the first frame that goes out is that cue (the box takes what the engine has)
    again.tick();
    expect(again.sent.at(-1)?.data[0]).toBe(13);
    // and it plays on: Play is a pause now, never cue 1 from the top
    expect(app.timeline.playing || app.timeline.runs > 0).toBe(true);
    await wait(50);
    expect(app.timeline.playing).toBe(true);
    app.songPlay();
    expect(app.timeline.playing).toBe(false);
    expect(app.engine.status('S').index).toBeGreaterThanOrEqual(12);
    expect(app.coldStart).toBe(true);
  });

  it('the second song of the set, stopped: it comes back up and stays where it stood; a song that played out meanwhile is at its end', async () => {
    const first = await freshApp();
    songShow(first.app);
    first.app.nextSong();
    first.app.timeline.seek(7);
    first.app.go('S');                                                // (something running, as on a night)
    first.tick(3);
    first.app.savePlayback(performance.now() + 1e6);
    agedLastPlayed(first.app.showId, 60_000);
    gone(first.app);
    sessionStorage.removeItem('luxdmx.seq.playing');
    let { app } = await freshApp({ keepStorage: true });
    await wait(400);
    expect(app.show.timeline?.name).toBe('Second');
    expect(app.timeline.position).toBeCloseTo(7, 1);
    expect(app.timeline.playing).toBe(false);
    // played: Second is 30 s long, 60 s gone, it played out
    app.timeline.seek(20);
    await app.timeline.play(false);
    app.savePlayback(performance.now() + 2e6);
    agedLastPlayed(app.showId, 60_000);
    gone(app);
    sessionStorage.removeItem('luxdmx.seq.playing');
    ({ app } = await freshApp({ keepStorage: true }));
    await wait(400);
    expect(app.show.timeline?.name).toBe('Second');
    expect(app.timeline.playing).toBe(false);
    expect(app.timeline.position).toBe(30);
  });
});

describe('a reload or a crash mid-song (R40-9)', () => {
  it('the song\'s look for now is on at once, before the song has really started again', async () => {
    const first = await freshApp();
    songShow(first.app);
    first.app.timeline.seek(5);
    await first.app.timeline.play(false);
    first.tick(3);
    first.app.savePlayback(performance.now() + 1e6);
    first.app.timeline.pause();
    // the crash: 20 s before the reload
    const raw = JSON.parse(sessionStorage.getItem('luxdmx.seq.playing')!);
    raw.data.at -= 20_000;
    sessionStorage.setItem('luxdmx.seq.playing', JSON.stringify(raw));
    const again = await freshApp({ keepStorage: true });
    const { app } = again;
    // right after start, play() still on its way (the song read, the sound asked): already cue 12
    expect(app.engine.status('S').index).toBe(12);
    again.tick();
    expect(again.sent.at(-1)?.data[0]).toBe(13);
    // once it plays, from where it is by then, not from where the reload began
    await wait(300);
    expect(app.timeline.playing).toBe(true);
    expect(app.timeline.position).toBeGreaterThan(25);
  });
});
