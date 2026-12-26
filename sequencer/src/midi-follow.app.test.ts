// @vitest-environment happy-dom
// A touring band's backing tracks from Ableton driving the set (review 40): with the MIDI clock
// followed, the song's place is the clock's tick count, every tick, so a DAW at another tempo, a loop
// or a stall is followed (R40-1); a Song Position past the song's end goes on into the songs after it
// and Continue never plays song 1 from the top (R40-2); Song Select and (switched on) Program Change
// pick the song, and the DAW's Start then plays that one (R40-3).
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { freshApp, settle, smallShow } from './app.harness';
import { dawPlace, songBeats } from './timeline/daw';
import type { Timeline } from './model/timeline';

const mk = (name: string, o: Partial<Timeline> = {}): Timeline => ({ name, duration: 60, bpm: 120, offset: 0, items: [
  { id: `${name}a`, at: 0, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } },
  { id: `${name}b`, at: 30, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } },
], ...o });
// three 60 s songs at 120 BPM (30 bars each), the first one up
async function band() {
  const h = await freshApp();
  smallShow(h.app);
  h.app.show.timeline = mk('One');
  h.app.show.setlist = { before: [], after: [mk('Two'), mk('Three')] };
  h.app.checkpoint();
  const { MIDI_CLOCK, MIDI_PC_SONG } = await import('./store/kept');
  MIDI_CLOCK.set(true);
  onTestFinished(() => { MIDI_CLOCK.set(false); MIDI_PC_SONG.set(-1); });
  return h;
}
afterEach(() => { vi.useRealTimers(); });

describe('the DAW\'s place in the set (timeline/daw.ts)', () => {
  it('songs one after the other from the base song, each from its first downbeat to its end, rounded up to a bar', () => {
    const songs = [mk('A'), mk('B', { duration: 61 }), mk('C', { skip: true }), mk('D')];
    expect(songBeats(songs[0], 120)).toBe(120);                          // 60 s at 120: 30 bars
    expect(songBeats(songs[1], 120)).toBe(124);                          // 122 beats: 31 bars
    expect(dawPlace(songs, 0, 8, 120)).toEqual({ i: 0, t: 4, past: false });
    expect(dawPlace(songs, 0, 128, 120)).toEqual({ i: 1, t: 4, past: false });  // bar 33: song B, 4 s in
    // C is not tonight: it takes no room, D comes after B
    expect(dawPlace(songs, 0, 120 + 124 + 2, 120)).toEqual({ i: 3, t: 1, past: false });
    // a base later in the set: its first downbeat is the DAW's bar 1
    expect(dawPlace(songs, 1, 0, 120)).toEqual({ i: 1, t: 0, past: false });
    // past the last song: its end, said as past
    expect(dawPlace(songs, 0, 10000, 120)).toEqual({ i: 3, t: 60, past: true });
    // the first downbeat late in the file: bar 1 is there
    expect(dawPlace([mk('E', { offset: 1.5 })], 0, 4, 120).t).toBeCloseTo(3.5, 9);
  });
});

describe('following a MIDI clock (R40-1)', () => {
  it('the DAW at twice the song\'s tempo: the song goes where the ticks say, beat for beat, not on its own clock', async () => {
    const { app } = await band();
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'performance', 'Date'] });
    const P = app.timeline;
    app.clockIn(0xfa, performance.now()); await settle(30);
    expect(P.playing).toBe(true);
    // 240 BPM for 2 s: 192 ticks, 8 beats; the song is mapped at 120, so 8 beats are 4 s of it
    const per = 60000 / 240 / 24;
    for (let i = 0; i < 192; i++) { vi.advanceTimersByTime(per); app.clockIn(0xf8, performance.now()); if (i % 2) app.tick(); }
    app.tick();
    const songBeat = P.clock * 120 / 60;
    // before R40-1: the song at 2.0 s (beat 4.0) while the DAW was at beat 7.9
    expect(songBeat).toBeGreaterThan(7.8);
    expect(songBeat).toBeLessThan(8.1);
    expect(P.follow).toBe('on');
    P.pause();
  });

  it('a vamp looped in the DAW with no Song Position: back to where the ticks say, as a jump, and said', async () => {
    const { app } = await band();
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'performance', 'Date'] });
    const P = app.timeline;
    app.clockIn(0xfa, performance.now()); await settle(30);
    const per = 500 / 24;
    const ticks = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(per); app.clockIn(0xf8, performance.now()); if (i % 2) app.tick(); } app.tick(); };
    ticks(24 * 64);                                                     // 64 beats: 32 s, past the cue at 30 s
    expect(app.status.L.cue).toBe('c2');
    // the DAW jumps back to bar 1 by itself (a loop brace); clock-wise that's a Song Position 0
    (app as any).midiClock.position(0);
    ticks(24 * 2);
    expect(P.clock).toBeLessThan(1.2);
    expect(P.follow).toBe('resynced');
    expect(app.status.L.cue).toBe('c1');                                // the stage as it is there
    vi.advanceTimersByTime(3200);
    ticks(2);
    expect(P.follow).toBe('on');
    P.pause();
  });

  it('a stalled clock stalls the song; Stop lets go of it', async () => {
    const { app } = await band();
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'performance', 'Date'] });
    const P = app.timeline;
    app.clockIn(0xfa, performance.now()); await settle(30);
    for (let i = 0; i < 48; i++) { vi.advanceTimersByTime(500 / 24); app.clockIn(0xf8, performance.now()); app.tick(); }
    const at = P.clock;
    expect(at).toBeCloseTo(1, 1);
    vi.advanceTimersByTime(1500);                                       // no ticks for 1.5 s
    app.tick();
    expect(P.clock - at).toBeLessThan(0.05);                            // it waited (a tick and a half at most)
    expect(P.follow).toBe('lost');
    app.clockIn(0xfc, performance.now());
    expect(P.playing).toBe(false);
    expect(P.followed).toBe(false);
  });
});

describe('a Song Position past the song (R40-2)', () => {
  it('one arrangement with the whole set: bar 33 + Continue is song Two 4 s in, never song One from the top', async () => {
    const { app } = await band();
    const P = app.timeline;
    app.clockIn(0xf2, performance.now(), 512);                         // 128 beats: past One's 120
    app.clockIn(0xfb, performance.now()); await settle(30);
    expect(app.show.timeline.name).toBe('Two');
    expect(P.position).toBeGreaterThan(3.9);
    expect(P.position).toBeLessThan(4.3);
    expect(P.playing).toBe(true);
    // a later Song Position in the same arrangement counts from One's bar 1 still (Three at bar 63)
    app.clockIn(0xfc, performance.now());
    app.clockIn(0xf2, performance.now(), (124 + 120) * 4);
    expect(app.show.timeline.name).toBe('Three');
    expect(P.position).toBeCloseTo(2, 1);
    P.pause();
  });

  it('past the end of the set: Continue stays on the last song\'s end, said; the song never starts over', async () => {
    const { app } = await band();
    const P = app.timeline;
    app.clockIn(0xf2, performance.now(), 4 * 1000);
    app.clockIn(0xfb, performance.now()); await settle(30);
    expect(app.show.timeline.name).toBe('Three');
    expect(P.playing).toBe(false);
    expect(P.position).toBe(60);
    // Continue on a song stopped at its end (no Song Position): stays there
    app.clockIn(0xfb, performance.now()); await settle(30);
    expect(P.playing).toBe(false);
    expect(P.position).toBe(60);
  });
});

describe('picking the song from MIDI (R40-3)', () => {
  it('Song Select 1 (the second song), then the DAW\'s Start plays Two\'s lights, not One\'s', async () => {
    const { app } = await band();
    const P = app.timeline;
    app.clockIn(0xf3, performance.now(), 1);
    expect(app.show.timeline.name).toBe('Two');
    expect(app.midiPicked?.i).toBe(1);
    app.clockIn(0xfa, performance.now()); await settle(30);
    expect(app.show.timeline.name).toBe('Two');
    expect(P.playing).toBe(true);
    expect(P.position).toBeLessThan(0.2);
    // a Song Position now counts from Two's bar 1
    app.clockIn(0xfc, performance.now());
    app.clockIn(0xf2, performance.now(), 32);
    expect(app.show.timeline.name).toBe('Two');
    expect(P.position).toBeCloseTo(4, 1);
    // out of the set: said, nothing changes
    app.clockIn(0xf3, performance.now(), 9);
    expect(app.show.timeline.name).toBe('Two');
  });

  it('Song Select works with the clock not followed too; it comes through the MIDI input as F3 nn', async () => {
    const { app } = await band();
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(false);
    const input: any = { name: 'Fake DAW', state: 'connected', onmidimessage: null };
    (navigator as any).requestMIDIAccess = async () => ({ inputs: new Map([['in1', input]]), outputs: new Map(), onstatechange: null });
    onTestFinished(() => { delete (navigator as any).requestMIDIAccess; });
    const midi = await import('./input/midi');
    await midi.enableMidi();
    input.onmidimessage({ data: new Uint8Array([0xf3, 2]), timeStamp: performance.now() });
    expect(app.show.timeline.name).toBe('Three');
  });

  it('Program Change picks the song only when switched on, and a program learned on a button stays the button\'s', async () => {
    const { app } = await band();
    const { MIDI_PC_SONG } = await import('./store/kept');
    (app as any).midiIn.take({ kind: 'pc', ch: 1, num: 2, value: 1 });
    expect(app.show.timeline.name).toBe('One');                          // off: nothing
    MIDI_PC_SONG.set(0);
    (app as any).midiIn.take({ kind: 'pc', ch: 1, num: 2, value: 1 });
    expect(app.show.timeline.name).toBe('Three');
    // learned on a button: the button's
    app.show.pages = [{ id: 'p', name: 'P', widgets: [{ id: 'w', type: 'special', do: 'blackout', label: 'BO', x: 0, y: 0, w: 1, h: 1, midi: { kind: 'pc', ch: 1, num: 0 } }] }] as any;
    (app as any).midiIn.take({ kind: 'pc', ch: 1, num: 0, value: 1 });
    expect(app.show.timeline.name).toBe('Three');
  });
});
