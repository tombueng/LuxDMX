// @vitest-environment happy-dom
// Round 33 (a dance school recital: 25 pieces, each with its own music file, parent volunteers on
// the desk). The songs' music: kept by what it is, not by its file's name (R33-1); missing music
// said before Play, never a silent show unasked (R33-2); the sound coming back after a slow device,
// a call or the lock screen, on the song's clock (R33-3); the music given back keeps the song's
// tempo, parts and cues (R33-4).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, settle } from './app.harness';

// the browser's song store, in memory (the real key function)
const mem = new Map<string, Blob>();
afterEach(() => { vi.doUnmock('./store/audio'); mem.clear(); delete (globalThis as any).AudioContext; });

// An audio context that "decodes" a file to as many seconds as its first byte says, and whose
// clock and state the test moves
class FakeCtx {
  static last: FakeCtx;
  static resumeAfter = 0;          // ms a resume() takes to get the device running (-1: never)
  state: AudioContextState = 'suspended';
  currentTime = 0;
  destination = {};
  starts: { when: number; offset: number }[] = [];
  listeners: ((e: Event) => void)[] = [];
  constructor() { FakeCtx.last = this; }
  addEventListener(n: string, f: (e: Event) => void) { if (n === 'statechange') this.listeners.push(f); }
  set(s: AudioContextState) { this.state = s; for (const f of this.listeners) f(new Event('statechange')); }
  resume() {
    if (this.state === 'running' || FakeCtx.resumeAfter < 0) return Promise.resolve();
    if (!FakeCtx.resumeAfter) { this.set('running'); return Promise.resolve(); }
    return new Promise<void>((ok) => setTimeout(() => { this.set('running'); ok(); }, FakeCtx.resumeAfter));
  }
  createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
  createBufferSource() { const c = this; return { buffer: null, connect() {}, disconnect() {}, start(when: number, offset: number) { c.starts.push({ when, offset }); }, stop() {} }; }
  decodeAudioData(b: ArrayBuffer) { const n = new Uint8Array(b)[0]; return Promise.resolve({ duration: n, length: n * 100, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(n * 100) }); }
}
// a music file of `secs` seconds, with something of its own in it (two files, two recordings)
const file = (name: string, secs: number, salt = 0) => new File([new Uint8Array([secs, salt, 7, 7])], name, { type: 'audio/mpeg' });

async function recital() {
  FakeCtx.resumeAfter = 0;
  (globalThis as any).AudioContext = FakeCtx;
  vi.doMock('./store/audio', async (orig) => ({
    ...(await orig<object>()),
    putSong: async (k: string, b: Blob) => { mem.set(k, b); },
    getSong: async (k: string) => mem.get(k),
    songKeys: async () => new Set(mem.keys()),
    songSizes: async () => new Map([...mem].map(([k, b]) => [k, b.size])),
    deleteSongs: async (ks: string[]) => { for (const k of ks) mem.delete(k); },
  }));
  const r = await freshApp();
  const { ui } = await import('./ui/ui.svelte');
  const tl = await import('./model/timeline');
  return { ...r, ui, tl };
}

describe('R33-1 a song is kept by what it is', () => {
  it('two different files both called "01 Track 1.mp3": two recordings, each song plays its own', async () => {
    const { app, tl } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('01 Track 1.mp3', 60, 1));
    tl.addSong(app.show, { duration: 240, items: [] });
    app.pickSong(1);
    await app.timeline.loadFile(file('01 Track 1.mp3', 90, 2));
    const [a, b] = tl.songsOf(app.show) as any[];
    expect(a.audio.store).not.toBe(b.audio.store);
    expect(a.audio.store).toMatch(/^(sha256|h53)-/);
    app.pickSong(0);
    await app.timeline.prepare();
    expect(app.timeline.missing).toBe('');
    expect(app.timeline.song.duration, 'song 1 decodes its own 60 s, not song 2\'s 90 s').toBe(60);
    expect(mem.size).toBe(2);
  });
  it('the same recording in two songs is kept once', async () => {
    const { app, tl } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('Finale.mp3', 30, 5));
    tl.addSong(app.show, { duration: 240, items: [] });
    app.pickSong(1);
    await app.timeline.loadFile(file('Finale (encore).mp3', 30, 5));
    const [a, b] = tl.songsOf(app.show) as any[];
    expect(a.audio.store).toBe(b.audio.store);
    expect(mem.size).toBe(1);
  });
  it('an old key two songs share: the first keeps the file (moved to its content key), the other is flagged', async () => {
    const { app, tl, ui } = await recital();
    mem.set('show1:Musik.mp3', file('Musik.mp3', 60, 1));
    app.show.timeline = { duration: 60, items: [], audio: { name: 'Musik.mp3', duration: 60, store: 'show1:Musik.mp3' } };
    tl.addSong(app.show, { duration: 90, items: [], audio: { name: 'Musik.mp3', duration: 90, store: 'show1:Musik.mp3' } });
    app.pickSong(1);
    await app.timeline.prepare();
    expect(app.timeline.missing, 'the second song never plays the first one\'s file').toBe('Musik.mp3');
    expect(app.timeline.missingWhy).toBe('shared');
    app.pickSong(0);
    await app.timeline.prepare(); await settle(20);
    const [a, b] = tl.songsOf(app.show) as any[];
    expect(app.timeline.missing).toBe('');
    expect(a.audio.store).toMatch(/^(sha256|h53)-/);
    expect(mem.has(a.audio.store)).toBe(true);
    expect(mem.has('show1:Musik.mp3'), 'the old entry stays (versions, other shows)').toBe(true);
    expect(b.audio.store).toBeUndefined();
    expect(ui.said).toMatch(/had a file of the same name as "Musik".*load the music for the other one again/);
    app.pickSong(1);
    await app.timeline.prepare();
    expect(app.timeline.missingWhy).toBe('shared');
  });
  it('a kept file of another length than the song is not played under it, and said', async () => {
    const { app } = await recital();
    mem.set('show1:Musik.mp3', file('Musik.mp3', 90, 2));
    app.show.timeline = { duration: 60, items: [], audio: { name: 'Musik.mp3', duration: 60, store: 'show1:Musik.mp3' } };
    await app.timeline.prepare();
    expect(app.timeline.missing).toBe('Musik.mp3');
    expect(app.timeline.missingWhy).toBe('length:90');
    expect(app.timeline.song).toBeUndefined();
    const { missingText } = await import('./timeline/missing');
    expect(missingText('Musik', app.timeline.missingWhy, 60)).toBe('The music kept for "Musik" is another recording (1:30, the song is 1:00): it isn\'t played under this song. Load this song\'s file again.');
  });
});

describe('R33-2 the music missing on the day', () => {
  it('Play asks first (find it, or the lights without it); without music the lights run on the song clock', async () => {
    const { app, ui, tick } = await recital();
    const { smallShow } = await import('./app.harness');
    smallShow(app);
    app.show.timeline = { duration: 60, items: [{ id: 't1', at: 0.5, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } }], audio: { name: 'Swan Lake.mp3', duration: 60, store: 'sha256-gone' } };
    await app.timeline.prepare();
    expect(app.timeline.missing).toBe('Swan Lake.mp3');
    app.songPlay();
    await settle(30);
    expect(app.timeline.playing, 'never a silent show unasked').toBe(false);
    expect(ui.question?.title).toBe('No music for "Swan Lake"');
    expect(ui.question?.ok).toBe('Find the music…');
    expect(ui.question?.other).toBe('Play without music');
    ui.question!.done('other');
    await settle(30);
    expect(app.timeline.playing).toBe(true);
    expect(app.timeline.silentAllowed).toBe(true);
    FakeCtx.last.currentTime += 1; tick(); tick();
    expect(app.status.L?.cue, 'the cue on the song clock').toBe('c1');
  });
  it('no sound out of this device (the band plays): nothing is missing, Play just plays', async () => {
    const { app, ui } = await recital();
    app.show.timeline = { duration: 60, items: [], audio: { name: 'Swan Lake.mp3', duration: 60, store: 'sha256-gone' } };
    app.timeline.setSoundHere(false);
    await app.timeline.play();
    expect(app.timeline.playing).toBe(true);
    expect(ui.question).toBeNull();
    app.timeline.setSoundHere(true);
  });
  it('the other songs of the set without music are known before they are up', async () => {
    const { app, tl } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('One.mp3', 20, 1));
    tl.addSong(app.show, { duration: 30, items: [], audio: { name: 'Two.mp3', duration: 30, store: 'sha256-two' } });
    await app.timeline.prepare(); await settle(10);
    expect(app.timeline.setMissing.map((t: any) => t.audio.name)).toEqual(['Two.mp3']);
  });
});

describe('R33-3 the sound comes back', () => {
  it('a device slow to wake: the show starts on the page clock, the sound comes in where the song is once it runs', async () => {
    const { app } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('Waltz.mp3', 60, 1));
    FakeCtx.last.state = 'suspended';
    FakeCtx.resumeAfter = 700;
    const p = app.timeline.play();
    await p;
    expect(app.timeline.playing).toBe(true);
    expect(FakeCtx.last.starts.length, 'no sound yet').toBe(0);
    await new Promise((ok) => setTimeout(ok, 500));
    const ctx = FakeCtx.last;
    expect(ctx.state).toBe('running');
    expect(ctx.starts.length, 'the sound came in by itself').toBe(1);
    // (Play waits 400 ms for the device, then starts on the page clock; the device runs at 700 ms)
    expect(ctx.starts[0].offset, 'where the song is by now (about 0.3 s in), not from its top').toBeGreaterThan(0.2);
    expect(app.timeline.noSound).toBe(false);
  });
  it('a call or the lock screen mid-song: said, and back by itself when the device runs again', async () => {
    const { app, ui, tick } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('Waltz.mp3', 60, 1));
    await app.timeline.play();
    const ctx = FakeCtx.last;
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.025; tick(); }
    FakeCtx.resumeAfter = -1;                       // (the call holds the sound)
    ctx.set('interrupted');
    for (let i = 0; i < 20; i++) tick();
    await new Promise((ok) => setTimeout(ok, 350)); tick();
    expect(app.timeline.soundLost).toBe(true);
    expect(ui.said).toMatch(/The sound stopped \(a call, the screen locked/);
    expect(ui.said).not.toMatch(/laptop/);
    // the call ends: the device runs again, nobody touched anything
    ctx.set('running');
    expect(app.timeline.soundLost).toBe(false);
    expect(ctx.starts.length).toBe(2);
    expect(ctx.starts[1].offset).toBeGreaterThan(1.2);
    expect(app.timeline.playing).toBe(true);
  });
  it('Sound on asks again inside the tap', async () => {
    const { app } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('Waltz.mp3', 60, 1));
    FakeCtx.last.state = 'suspended';
    FakeCtx.resumeAfter = -1;
    await app.timeline.play();
    await new Promise((ok) => setTimeout(ok, 1600));
    expect(app.timeline.noSound).toBe(true);
    FakeCtx.resumeAfter = 0;
    app.timeline.soundOn();
    await settle(10);
    expect(app.timeline.noSound).toBe(false);
    expect(FakeCtx.last.starts.length).toBe(1);
  });
});

describe('R33-4 the music given back keeps what the song has', () => {
  it('a renamed file for a missing song: its tempo, first beat, parts and cues stay', async () => {
    const { app } = await recital();
    const items = [{ id: 't1', at: 2, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } }];
    app.show.timeline = { duration: 60, bpm: 93, offset: 0.31, sections: [{ name: 'Entrance', at: 0 }, { name: 'Adagio', at: 20 }], items, audio: { name: 'Swan Lake.mp3', duration: 60, store: 'sha256-gone' } };
    await app.timeline.prepare();
    expect(app.timeline.missing).toBe('Swan Lake.mp3');
    const { findMusic } = await import('./ui/findMusic');
    expect(await findMusic(file('07 Swan Lake.mp3', 60, 3))).toBe(true);
    const t = app.show.timeline;
    expect({ bpm: t.bpm, offset: t.offset, parts: t.sections.map((x: any) => x.name), cues: t.items.length, file: t.audio.name, name: t.name }).toEqual({ bpm: 93, offset: 0.31, parts: ['Entrance', 'Adagio'], cues: 1, file: '07 Swan Lake.mp3', name: 'Swan Lake' });
    expect(app.timeline.missing).toBe('');
  });
  it('a file of another length is asked about first; no keeps the song as it was', async () => {
    const { app, ui } = await recital();
    app.show.timeline = { duration: 60, bpm: 93, items: [], audio: { name: 'Swan Lake.mp3', duration: 60, store: 'sha256-gone' } };
    await app.timeline.prepare();
    const { findMusic } = await import('./ui/findMusic');
    const p = findMusic(file('Swan Lake.mp3', 40, 3));
    await vi.waitFor(() => expect(ui.question).not.toBeNull());
    expect(ui.question?.title).toBe('Another length');
    expect(ui.question?.body).toContain('"Swan Lake.mp3" is 0:40 long, "Swan Lake" was made on 1:00');
    ui.question!.done(null);
    expect(await p).toBe(false);
    expect(app.show.timeline.audio.store).toBe('sha256-gone');
    expect(app.timeline.missing).toBe('Swan Lake.mp3');
  });
});

describe('R33-9 a piece danced twice', () => {
  it('Duplicate: a copy after it with its cues, parts and tempo, the same music, ids of its own', async () => {
    const { app, tl } = await recital();
    app.timeline.ensure();
    await app.timeline.loadFile(file('Finale.mp3', 50, 9));
    const t = app.show.timeline;
    t.bpm = 96; t.sections = [{ name: 'Bow', at: 40 }];
    t.items.push({ id: 't1', at: 3, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } });
    t.crowd = [{ id: 'c1', at: 45, do: { do: 'cheer', level: 1 }, len: 5 }];
    t.id = 'song1'; t.skip = true;
    tl.addSong(app.show, { duration: 30, items: [] });
    const { newId } = await import('./app.svelte');
    const k = tl.duplicateSong(app.show, 0, newId, 'Finale (again)');
    const songs = tl.songsOf(app.show) as any[];
    expect(k).toBe(1);
    expect(songs.length).toBe(3);
    const [a, b] = songs;
    expect({ name: b.name, bpm: b.bpm, parts: b.sections, store: b.audio.store, cues: b.items.length, skip: b.skip }).toEqual({ name: 'Finale (again)', bpm: 96, parts: [{ name: 'Bow', at: 40 }], store: a.audio.store, cues: 1, skip: undefined });
    expect(b.id).not.toBe(a.id);
    expect(b.items[0].id).not.toBe('t1');
    expect(b.crowd[0].id).not.toBe('c1');
    b.items[0].at = 10;
    expect(a.items[0].at, 'a copy, not the same cues').toBe(3);
    expect(mem.size, 'the music kept once').toBe(1);
  });
});
