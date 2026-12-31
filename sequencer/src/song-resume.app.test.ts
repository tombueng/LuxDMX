// @vitest-environment happy-dom
// The song after the page went away mid-song (review 40): a browser restart (a new tab, the tab's
// own copy gone) brings the song back with the cues, playing on where it is by now, the stage the
// song's for now before anything goes out, and Play doesn't go to cue 1 (R40-5); after a reload
// or a crash the song's look for now is on at once, not the one from before the page went, and the
// song goes on from where it is when it really starts (R40-9), and from that very moment: a cue the
// song passes while its sound is still waking goes out on time (R40-9b).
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
    // the song where it is by now: about 25 s, cue 12 (13 on a busy machine: the start took a while);
    // before R40-5 it was at 0:00 on cue 2
    expect(app.timeline.position).toBeGreaterThan(24.5);
    const k = Math.floor(app.timeline.position / 2);
    expect(k).toBeGreaterThanOrEqual(12);
    expect(app.engine.status('S').index).toBe(k);
    // the first frame that goes out is that cue (the box takes what the engine has)
    again.tick();
    // (the frame plays the song first, round 59: on a busy machine it may have gone on into the next
    // cue since k was read, so it is the cue for where the song is at that frame)
    expect(again.sent.at(-1)?.data[0]).toBe(Math.floor(app.timeline.position / 2) + 1);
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
    // right after start: already the cue for now, cue 12 at about 25 s (13 on a busy machine where
    // the start took a while)
    const k = Math.floor(app.timeline.position / 2);
    expect(k).toBeGreaterThanOrEqual(12);
    expect(app.engine.status('S').index).toBe(k);
    again.tick();
    expect(again.sent.at(-1)?.data[0]).toBe(k + 1);
    // once it plays, from where it is by then, not from where the reload began
    await wait(300);
    expect(app.timeline.playing).toBe(true);
    expect(app.timeline.position).toBeGreaterThan(25);
  });

  it('the output thread is told where the song is as it is put back, before the page\'s first frame (R55-F2a)', async () => {
    const first = await freshApp();
    songShow(first.app);
    first.app.timeline.seek(5);
    await first.app.timeline.play(false);
    first.tick(3);
    first.app.savePlayback(performance.now() + 1e6);
    first.app.timeline.pause();
    const raw = JSON.parse(sessionStorage.getItem('luxdmx.seq.playing')!);
    raw.data.at -= 20_000;
    sessionStorage.setItem('luxdmx.seq.playing', JSON.stringify(raw));
    const again = await freshApp({ keepStorage: true });
    const { app } = again;
    // (no frame yet: on a loaded machine the first one came 1.9 s later, after the app was drawn, and
    // it let the output go before its song played the cue it had passed meanwhile; the thread, told
    // nothing, sent a frame of the cue before)
    expect(app.timeline.playing).toBe(true);
    const told = (app.thread as unknown as { songSent: { run: number } | null }).songSent;
    expect(told?.run).toBe(app.timeline.runs);
  });

  it('a frame that comes late plays what the song passed before it goes out, not after (R55-F2a)', async () => {
    const first = await freshApp();
    songShow(first.app);
    first.app.timeline.seek(5);
    await first.app.timeline.play(false);
    first.tick(3);
    first.app.savePlayback(performance.now() + 1e6);
    first.app.timeline.pause();
    // the crash: the song 0.3 s before its next cue by the time the page is back
    const raw = JSON.parse(sessionStorage.getItem('luxdmx.seq.playing')!);
    raw.data.tl.pos = 5; raw.data.at = Date.now() - 20_700;
    sessionStorage.setItem('luxdmx.seq.playing', JSON.stringify(raw));
    const T0 = raw.data.at - 5000;
    const again = await freshApp({ keepStorage: true });
    const { app } = again;
    again.tick(2);
    // then no frame until the song is 0.2 s past that cue (the app being drawn, a loaded machine),
    // and one frame: already the cue for now (it was the cue before, the song's tick came after it)
    const next = Math.ceil((Date.now() - T0) / 2000 + 1e-3) * 2000;
    await wait(Math.max(0, T0 + next + 200 - Date.now()));
    again.tick();
    const cue = Math.floor((Date.now() - T0) / 2000);
    expect(again.sent.at(-1)?.data[0]).toBe(cue + 1);
    expect(app.engine.status('S').index).toBe(cue);
  });

  it('the song runs on from the first frame, even while the sound device is still waking (R40-9b)', async () => {
    const first = await freshApp();
    songShow(first.app);
    first.app.timeline.seek(5);
    await first.app.timeline.play(false);
    first.tick(3);
    first.app.savePlayback(performance.now() + 1e6);
    first.app.timeline.pause();
    // a sound device slow to wake (a headless browser, a Bluetooth speaker): play() waited up to
    // 0.4 s for it after a reload, the stage stood on the resumed cue, and a cue the song passed in
    // that time went out late (a frame or two of the cue before on the wire)
    const Real = (globalThis as any).AudioContext;
    (globalThis as any).AudioContext = class { state = 'suspended'; currentTime = 0; addEventListener() {} resume() { return new Promise(() => {}); } };
    try {
      // the crash: the song 0.25 s before its next cue by the time the page is back
      const raw = JSON.parse(sessionStorage.getItem('luxdmx.seq.playing')!);
      raw.data.tl.pos = 5; raw.data.at = Date.now() - 20_750;
      sessionStorage.setItem('luxdmx.seq.playing', JSON.stringify(raw));
      const T0 = raw.data.at - 5000;                                  // song time 0 on the wall clock
      const again = await freshApp({ keepStorage: true });
      const { app } = again;
      // playing from the first frame, not once the sound has answered
      expect(app.timeline.playing).toBe(true);
      // past the next cue (the song's own moment, whatever the start took): the frame after the one
      // in which the song stepped it (a frame goes out before the song's tick, as on the page)
      const next = Math.ceil((Date.now() - T0) / 2000 + 1e-3) * 2000;
      await wait(Math.max(0, T0 + next + 60 - Date.now()));
      again.tick(2);
      const cue = Math.floor((Date.now() - T0) / 2000);
      expect(again.sent.at(-1)?.data[0]).toBe(cue + 1);
      expect(app.engine.status('S').index).toBe(cue);
    } finally { if (Real) (globalThis as any).AudioContext = Real; else delete (globalThis as any).AudioContext; }
  });
});
