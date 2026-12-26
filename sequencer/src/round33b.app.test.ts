// @vitest-environment happy-dom
// Round 33 batch B (a dance school recital, cues exactly on the music, fades in counts), in the app:
// the lights later than the sound for a late speaker, only the sound moved (R33-5); MIDI Start,
// Stop, Song Position and Continue drive the song (R33-5); a song's tempo per part on the beat
// clock and in a jump (R33-7); a song cue's fade in counts at the tempo where it's placed (R33-8).
import { afterEach, describe, expect, it } from 'vitest';
import { freshApp, settle, smallShow } from './app.harness';

afterEach(() => { delete (globalThis as any).AudioContext; });

// an audio context whose clock runs when the test says, recording where each song source starts
class FakeCtx {
  static last: FakeCtx;
  state: AudioContextState = 'running';
  currentTime = 100;
  destination = {};
  outputLatency = 0.02; baseLatency = 0.01;
  starts: { when: number; offset: number }[] = [];
  constructor() { FakeCtx.last = this; }
  addEventListener() {}
  resume() { return Promise.resolve(); }
  createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
  createOscillator() { return { frequency: { value: 0 }, connect: () => ({ connect() {} }), start() {}, stop() {}, disconnect() {} }; }
  createBufferSource() { const c = this; return { buffer: null, connect() {}, disconnect() {}, start(when: number, offset: number) { c.starts.push({ when, offset }); }, stop() {} }; }
  decodeAudioData() { return Promise.resolve({ duration: 60, length: 6000, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(6000) }); }
}

const song = (app: any) => {
  smallShow(app);
  app.show.timeline = { duration: 60, bpm: 120, offset: 0.5, items: [
    { id: 'a', at: 1, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } },
    { id: 'b', at: 20, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2', fadeBeats: 4, fade: 2 } },
  ], sections: [{ name: 'Intro', at: 0 }, { name: 'Adagio', at: 16.5, bpm: 60 }] };
};

describe('round 33 batch B', () => {
  it('lights later: the sound starts that far into the song, the lights\' clock where it was; changed while playing, only the sound moves', async () => {
    (globalThis as any).AudioContext = FakeCtx;
    const { app } = await freshApp();
    song(app);
    const P = app.timeline;
    await P.loadFile(new File([new Uint8Array([1, 2, 3])], 'piece.mp3', { type: 'audio/mpeg' }), app.showId, false);
    P.setLag(250);
    expect(JSON.parse(localStorage.getItem('luxdmx.seq.lightsLag')!).data).toBe(250);
    P.seek(10);
    await P.play(false);
    const c = FakeCtx.last;
    expect(c.starts.at(-1)).toEqual({ when: 0, offset: 10.25 });
    expect(P.position).toBe(10);
    c.currentTime += 2; app.tick();
    expect(P.position).toBeCloseTo(12, 6);                 // (the lights' clock: the song's, as ever)
    P.setLag(300);
    expect(c.starts.at(-1)!.offset).toBeCloseTo(12.3, 6);
    c.currentTime += 1; app.tick();
    expect(P.position).toBeCloseTo(13, 6);
    expect(P.reportedLatency).toBe(30);
    P.pause();
    P.setLag(-80);
    P.seek(0.05); await P.play(false);
    // (earlier lights: the sound waits)
    expect(c.starts.at(-1)!.when).toBeCloseTo(c.currentTime + 0.03, 6);
    P.pause(); P.setLag(0);
  });

  it('MIDI clock followed: Start plays the song from its first downbeat, Stop pauses, Song Position goes to that beat, Continue plays on', async () => {
    const { app } = await freshApp();
    song(app);
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    const P = app.timeline;
    app.clockIn(0xfa, performance.now()); await settle(20);
    expect(P.playing).toBe(true);
    expect(Math.abs(P.position - 0.5)).toBeLessThan(0.1);
    app.clockIn(0xfc, performance.now());
    expect(P.playing).toBe(false);
    // bar 9 beat 3 (34 beats = 136 sixteenths): in the adagio at 60 BPM, two beats in = 18.5 s
    app.clockIn(0xf2, performance.now(), 136);
    expect(P.position).toBeCloseTo(18.5, 6);
    app.clockIn(0xfb, performance.now()); await settle(20);
    expect(P.playing).toBe(true);
    P.pause();
    // not followed: the DAW's transport leaves the song alone
    MIDI_CLOCK.set(false);
    app.clockIn(0xfa, performance.now()); await settle(20);
    expect(P.playing).toBe(false);
  });

  it('a jump on a song with a tempo: what goes to the output thread can be sent (a function in it could not, R39-1)', async () => {
    const { app } = await freshApp();
    song(app);
    const sent: unknown[][] = [], was = app.engine.locate.bind(app.engine);
    app.engine.locate = ((...a: unknown[]) => { sent.push(a); return (was as any)(...a); }) as any;
    app.putTimelineState(20.5);
    expect(sent.length).toBeGreaterThan(0);
    // (the page's thread wrapper snapshots the state first: what it can't send is a function)
    const fns = (v: unknown, seen = new Set<unknown>()): number => typeof v === 'function' ? 1 : v && typeof v === 'object' && !seen.has(v) ? (seen.add(v), Object.values(v).reduce((n: number, x) => n + fns(x, seen), 0)) : 0;
    for (const a of sent) expect(fns(a)).toBe(0);
    expect((sent[0][1] as any).tempo?.length).toBeGreaterThan(1);
  });

  it('a part with its own tempo: the beat clock and a jump go by it; a song cue fading over 4 counts takes 4 s in the adagio', async () => {
    const { app } = await freshApp();
    song(app);
    const P = app.timeline;
    app.putTimelineState(20.5);
    expect(app.engine.bpm).toBe(60);
    expect(app.engine.players.get('L').fadeOver).toBe(4);
    // the same cue in the 120 part: 2 s
    app.show.timeline.items[1].at = 12;
    app.putTimelineState(12.5);
    expect(app.engine.bpm).toBe(120);
    expect(app.engine.players.get('L').fadeOver).toBe(2);
    // playing: the tempo everything runs at is the part's
    await P.play(false); await settle(10);
    P.clock = 25;
    expect(app.bpm).toBe(60);
    P.clock = 5;
    expect(app.bpm).toBe(120);
    P.pause();
  });

  it('a file from before keeps every song as it was; a part\'s tempo and a count fade survive a save and reopen', async () => {
    const { app } = await freshApp();
    song(app);
    const { serializeShow, parseShow } = await import('./model/format') as any;
    const text = (serializeShow ?? ((s: any) => JSON.stringify(s)))(app.show);
    const back = parseShow(text);
    expect(back.timeline.sections[1]).toEqual({ name: 'Adagio', at: 16.5, bpm: 60 });
    expect(back.timeline.items[1].do).toEqual({ do: 'goto', list: 'L', cue: 'c2', fadeBeats: 4, fade: 2 });
    const bad = JSON.parse(text); bad.timeline.items[1].do.fadeBeats = 'eight';
    const notes: string[] = [];
    const m = parseShow(JSON.stringify(bad), notes);
    expect(m.timeline.items[1].do.fadeBeats).toBeUndefined();
    expect(notes.some((n) => /fadeBeats/.test(n))).toBe(true);
  });
});
