// Plays the timeline: the song (a file, or the demo beat) and, on its clock, what's placed on it,
// and the crowd's sound. It lives with the app (not the Timeline view), so it keeps playing in Live
// or the 3D stage. The app's 40 Hz tick calls tick(): whatever's due since the last tick happens, in
// order. A jump (seek) puts the stage where it would be at that point, without fades. The song's
// clock runs from the start of the time before the song (`start`, below 0) to the end of the time
// after it (`end`); the song itself plays from 0 to its `duration`.
import type { Show } from '../model/types';
import { AROUND_MAX, songName, songsOf, spanOf, type Timeline, type TimelineAction, type TimelineItem } from '../model/timeline';
import { dueNow } from './dueIndex';
import { CrowdSound } from '../audio/crowd';
import { ui } from '../ui/ui.svelte';
import { DEMO_BPM, DEMO_SECONDS, demoPeaks, playDemo } from './beat';
import { barAfter, partAfter, partAt, partsOf, startOf, type Part } from './gig';
import { beatAt, timeOfBeat } from '../model/tempomap';
import { contentKey, getSong, isContentKey, putSong, songKeys } from '../store/audio';
import { CROWD_ON, CROWD_VOLUME, LIGHTS_LAG, SOUND_HERE, VOLUME } from '../store/kept';
import { playedAction } from '../model/tempomap';
import { SongPeaks } from './peaks';
import { engineNow, sleptFor, wallNow } from '../app/clock';
import { appleTouch, audioForPlayback } from '../app/platform';

export interface TimelineHost {
  readonly show: Show;
  readonly showId: string;
  early?(): number;            // the lights this many s ahead of a clock or timecode followed (R41-6)
  checkpoint(): void;
  markDirty(delay?: number): void;
  // (`ago`: how long ago it was due, seconds: done as of that moment, R39-1; `item`: the item's id,
  // so the output thread knows the commands for one it did itself in a stall, R40-8)
  doTimeline(a: TimelineAction, catchUp: boolean, ago?: number, item?: string): void;
  // the stage as it is at t. soft: lists without a cue there keep what they have (playing from the
  // top: never a dark moment); playing: the song goes on from there at once
  putTimelineState(t: number, soft?: boolean, playing?: boolean): void;
  timelinePaused?(): void;            // stopped in the middle: the stage stays the song's there
  timelineOver?(): void;              // at its end, or put back to its start: nothing of it goes on
  clockWord?(): void;                 // a followed clock said where the song is (round 60: to the output thread at once)
  songEnded?(): void;                 // the song played to its end by itself
  fromTop?(): void;                   // played from its very top: the masters a take can leave behind are put back (R49-4)
  // the computer slept while the song played (R40-10): it went on to where it is now (`to`, or its
  // end), `lost` seconds on; said
  songSlept?(lost: number, to: number, ended: boolean): void;
  // Play pressed on a song whose music isn't here (R33-2): asked what to do (find the file, or play
  // the lights without it); playSilent(fresh) goes on without it
  musicMissing?(fresh: boolean): void;
  // a pyro moment the song passed while a part was held or looped (R40-7): never handed on, noted
  pyroHeld?(item: string): void;
}

// a song picked for one show that arrived after another was opened
export class ShowChanged extends Error { constructor() { super('another show is open now'); } }
// a file that was looked at and not taken (its length didn't fit, and the answer was no)
export class Declined extends Error { constructor() { super('not taken'); } }

export class TimelinePlayer {
  playing = $state(false);
  position = $state(0);
  peaks = $state.raw<number[]>([]);
  // the song's waveform at the zoom's resolution (R33-6; null: the demo beat, no song)
  fine = $state.raw<SongPeaks | null>(null);
  missing = $state('');               // a song this browser doesn't have (opened on another computer)
  // why it's missing, when it isn't simply not here: the file kept under its key is another length
  // than the song (another recording: never played under it, R33-1), or it shared a file name
  // with an earlier song of the set and that one kept the file
  missingWhy = $state('');
  // the keys of the songs this browser keeps (null: not looked yet): which songs of the set have
  // no music here, said on Live before one of them is up (R33-2). Looked at again with prepare().
  stored = $state.raw<Set<string> | null>(null);
  private async lookStored() { try { this.stored = await songKeys(); } catch { /* no store here: nothing said */ } }
  // the songs of the set (not the one up) whose music isn't on this device
  get setMissing(): Timeline[] {
    const k = this.stored;
    if (!k) return [];
    return songsOf(this.app.show).filter((t) => t !== this.tl && t.audio && !t.audio.catalog && (!t.audio.store || !k.has(t.audio.store)));
  }
  // how loud (0..1), kept per browser
  volume = $state(VOLUME.get());
  // "The band plays live": no sound out of this browser's speakers (kept per browser). The song's
  // clock runs on, and a recording of the stage still gets the song (it hangs off the bus).
  soundHere = $state(SOUND_HERE.get());
  // The crowd (audio/crowd.ts): how loud against the song, and whether it's heard at all (kept per
  // browser). It goes into the same bus as the song: the speakers and a recording both get it.
  readonly crowd = new CrowdSound();
  crowdVolume = $state(CROWD_VOLUME.get());
  crowdOn = $state(CROWD_ON.get());
  count = $state(0);                  // counting in: the click it's on (1, 2, 3, 4), else 0
  // Next part, waiting for the next bar line: when (on the song's clock) and where to
  pending = $state<{ at: number; to: Part } | null>(null);
  clock = 0;                          // the song's clock as the last tick had it (below 0 while counting in)
  private countTo = -Infinity;        // the first downbeat a count-in leads to
  private countN = 0;
  private gain: GainNode | undefined;
  private ctx: AudioContext | undefined;
  private buffer: AudioBuffer | undefined;
  private bufferFor = '';
  private stopSound: (() => void) | undefined;
  private starting = 0;               // the play() under way (0: none); a second Play meanwhile is the same one
  private token = 0;                  // every start and every stop counts up: a start that was overtaken gives up
  private loading: Promise<void> | undefined;
  private loadingFor = '';
  private startedAt = 0;              // where position 0 would have been, on the clock in use
  private perfClock = false;          // the AudioContext won't run (no sound device, a policy): the page's clock
  private last = 0;

  constructor(private app: TimelineHost) {
    this.crowd.setVolume(this.crowdVolume, this.crowdOn);
    // (back to the page after a call, the lock screen, another app: the sound asked back, R33-3)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.askSoundBack(); });
  }
  get tl(): Timeline | undefined { return this.app.show.timeline; }
  // the song's length; the show on the timeline runs from `start` (0, or below 0 with time before
  // the song) to `end` (the song's end, or later with time after it)
  get duration() { return this.tl?.duration ?? 0; }
  get start() { return spanOf(this.tl).from; }
  get end() { return spanOf(this.tl).to; }
  // stopped at the top (a show opened, another song up): Play starts from the very start
  private top = true;

  // a timeline for this show (empty), if it hasn't got one
  ensure(): Timeline {
    if (!this.app.show.timeline) this.app.show.timeline = { duration: 240, bpm: this.app.show.settings.bpm, items: [] };
    return this.app.show.timeline;
  }

  // ---- the sound
  // `forShow`: the show it was picked for (a download takes a while: if another show is open by
  // then, it isn't put on that one). `fresh`: another song than before, so the last one's tempo,
  // first downbeat and parts go with it (in the same undo step). Hands back the decoded song (a file
  // of your own: its tempo and parts are found from it).
  // `accept`: asked with the decoded song before it's taken (a length that doesn't fit). `kept`
  // after it: the song kept its tempo, first downbeat and parts (not fresh, or the very same
  // recording loaded again).
  kept = false;
  async loadFile(f: File, forShow = this.app.showId, fresh = false, accept?: (buf: AudioBuffer) => Promise<boolean>): Promise<AudioBuffer> {
    const ctx = this.audio(), data = await f.arrayBuffer();
    if (!ctx) throw new Error('This browser can\'t play sound here');
    const buf = await ctx.decodeAudioData(data.slice(0));
    // (kept under what it is, R33-1: two files called "Track 1.mp3" are two songs)
    const key = await contentKey(data);
    if (this.app.showId !== forShow) throw new ShowChanged();
    if (accept && !(await accept(buf))) throw new Declined();
    if (this.app.showId !== forShow) throw new ShowChanged();
    if (fresh && this.tl?.audio?.store === key) fresh = false;
    this.kept = !fresh;
    this.stop();
    const tl = this.ensure();
    this.app.checkpoint();
    // (its music given back under another file name: the song keeps the name it has in the set)
    if (!fresh && !tl.name?.trim() && tl.audio?.name && tl.audio.name !== f.name) tl.name = songName(tl);
    tl.audio = { name: f.name, duration: buf.duration, store: key };
    delete tl.demo;
    if (fresh) { delete tl.sections; delete tl.bpm; delete tl.offset; }
    tl.duration = buf.duration;
    // (a set recorded without a song and longer than the song put under it now: the time after the
    // song keeps what's there, as the song's tail, R49-1)
    const end = Math.max(0, ...tl.items.map((i) => i.at + (i.len ?? 0)));
    if (end > buf.duration) tl.tail = Math.min(AROUND_MAX, Math.max(tl.tail ?? 0, Math.ceil(end - buf.duration + 1)));
    this.buffer = buf; this.bufferFor = key;
    this.peaks = peaksOf(buf, 1600); this.fine = new SongPeaks(buf);
    this.missing = ''; this.missingWhy = '';
    this.app.markDirty(0);
    try { await putSong(key, f); } catch { /* it plays now; next time it asks for the file again */ }
    void this.lookStored();
    return buf;
  }
  // The song coming in under a show that already runs (the demo the app opens on starts at once and
  // its song comes down meanwhile, R37-2): no undo step, nothing stopped, the sound joins where the
  // show is. `still`: asked once the song is decoded; false (the show was changed, another one
  // opened, on stage) and nothing is put on it. True when the song went on.
  // the song on its way for that show (said on the timeline while it comes down)
  coming = $state<{ show: string; title: string } | null>(null);
  async joinSong(f: File, forShow: string, still: () => boolean): Promise<boolean> {
    const ctx = this.audio();
    if (!ctx) return false;
    const data = await f.arrayBuffer();
    const buf = await ctx.decodeAudioData(data.slice(0));
    const key = await contentKey(data);
    if (this.app.showId !== forShow || !still()) return false;
    const tl = this.ensure();
    tl.audio = { name: f.name, duration: buf.duration, store: key };
    delete tl.demo;
    tl.duration = buf.duration;
    this.buffer = buf; this.bufferFor = key;
    this.peaks = peaksOf(buf, 1600); this.fine = new SongPeaks(buf);
    this.missing = ''; this.missingWhy = '';
    // (playing with the sound running: it comes in now, where the song's clock is. On the page's
    // clock still, waiting for a tap: it comes in with the rest of the sound, bringBack)
    if (this.playing && !this.perfClock && ctx.state === 'running') {
      try { this.stopSound?.(); } catch { /* gone */ }
      this.stopSound = this.sound(ctx, this.now());
    }
    try { await putSong(key, f); } catch { /* it plays now; next time it asks for the file again */ }
    return true;
  }
  useDemo() {
    this.stop();
    const tl = this.ensure();
    this.app.checkpoint();
    delete tl.audio; tl.demo = true; tl.duration = DEMO_SECONDS; tl.bpm = DEMO_BPM; tl.offset = 0;
    this.buffer = undefined; this.bufferFor = '';
    this.peaks = demoPeaks(1600); this.fine = null; this.missing = ''; this.missingWhy = '';
    this.app.markDirty(0);
  }
  // the song of the show that's open (after a show is opened or the view comes up)
  // one decode per song, however many ask for it at once (the view, Play)
  prepare(): Promise<void> {
    // (at the top: the playhead where Play starts, before the song when there's time before it)
    if (this.top && !this.playing && this.position === 0) this.position = this.start;
    if (this.tl?.crowd?.length) this.crowd.prepare();
    void this.lookStored();
    const key = this.tl?.demo ? 'demo' : this.tl?.audio?.store ?? '';
    if (this.loading && this.loadingFor === key) return this.loading;
    this.loadingFor = key;
    const p = (this.loading = this.load().finally(() => { if (this.loading === p) this.loading = undefined; }));
    return p;
  }
  private async load() {
    const tl = this.tl;
    this.missingWhy = '';
    if (!tl) { this.peaks = []; this.fine = null; this.buffer = undefined; this.bufferFor = ''; return; }
    if (tl.demo) { if (!this.peaks.length || this.bufferFor) { this.peaks = demoPeaks(1600); this.fine = null; this.bufferFor = ''; this.buffer = undefined; } return; }
    // (a song with a file but no key: it shared a file name with an earlier song, which kept it)
    if (!tl.audio?.store) { this.peaks = []; this.fine = null; this.buffer = undefined; this.bufferFor = ''; if (tl.audio?.name) { this.missing = tl.audio.name; this.missingWhy = 'shared'; } return; }
    const key = tl.audio.store;
    if (this.bufferFor === key) return;
    // (the song before isn't this show's: never played under it while this one loads or is missing)
    this.buffer = undefined; this.bufferFor = '';
    // A key from before R33-1 (`<show>:<file name>`) that two songs of the set name: the file under
    // it is whichever was loaded last. The first song keeps it (if its length fits); the others
    // have to be given their music again.
    const old = !isContentKey(key), sharing = old ? songsOf(this.app.show).filter((t) => t.audio?.store === key) : [];
    if (sharing.length > 1 && sharing[0] !== tl) { this.missing = tl.audio.name; this.missingWhy = 'shared'; this.peaks = []; this.fine = null; return; }
    try {
      const blob = await getSong(key);
      if (this.tl?.audio?.store !== key) return;            // another show meanwhile
      if (!blob) { this.missing = tl.audio.name; this.peaks = []; this.fine = null; return; }
      const ac = this.audio();
      if (!ac) { this.missing = tl.audio.name; return; }
      const buf = await ac.decodeAudioData(await blob.arrayBuffer());
      if (this.tl?.audio?.store !== key) return;
      // another recording than the song was made on (more than a second longer or shorter): not
      // played under its cues, said (R33-1)
      const want = tl.audio.duration;
      if (Number.isFinite(want) && want > 0 && Math.abs(buf.duration - want) > 1) {
        this.missing = tl.audio.name; this.missingWhy = `length:${buf.duration}`; this.peaks = []; this.fine = null; return;
      }
      this.buffer = buf; this.bufferFor = key; this.peaks = peaksOf(buf, 1600); this.fine = new SongPeaks(buf); this.missing = '';
      if (old) await this.rekey(tl, key, blob, sharing);
    } catch { if (this.tl?.audio?.store === key) this.missing = tl.audio.name; }
  }
  // An old key becomes the song's content key (the file is stored once more under it; the old entry
  // stays for versions and other shows that name it, until Free up space finds nobody does). Songs
  // that shared the old key lose it: they're "music missing" and say why. Not an undo step.
  private async rekey(tl: Timeline, old: string, blob: Blob, sharing: Timeline[]) {
    let key: string;
    try { key = await contentKey(blob); await putSong(key, blob); } catch { return; }
    if (this.tl !== tl || tl.audio?.store !== old) return;
    tl.audio.store = key; this.bufferFor = key;
    const others = sharing.filter((t) => t !== tl && t.audio?.store === old);
    for (const t of others) delete t.audio!.store;
    this.app.markDirty(0);
    if (others.length) {
      const all = songsOf(this.app.show), name = (t: Timeline) => `"${songName(t, all.indexOf(t))}"`;
      ui.warn(`${others.map(name).join(' and ')} had a file of the same name as ${name(tl)} ("${tl.audio.name}"), and this browser kept only one of them. ${name(tl)} keeps it; load the music for ${others.length > 1 ? 'the others' : 'the other one'} again.`, 15000);
    }
  }
  // the song, decoded (after prepare()); undefined for the demo beat or a missing file. For a render
  // (render/audio.ts): the mix is made from it, not from what the speakers play.
  get song(): AudioBuffer | undefined { return this.tl?.audio && this.bufferFor === this.tl.audio.store ? this.buffer : undefined; }
  // (undefined: this browser can't make sound here; the show plays on the page's clock)
  private audio(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    // (the songs are media: on an iPad or iPhone they play in Silent Mode too, where it can be said, R42-3)
    this.session = audioForPlayback();
    try { this.ctx = new AudioContext(); } catch { return undefined; }
    const ctx = this.ctx;
    try { ctx.addEventListener?.('statechange', () => this.onState(ctx)); } catch { /* an old browser: watchSound still notices */ }
    return ctx;
  }
  // Every sound goes into the bus: the speakers get it at the volume, a recording at full (a muted
  // laptop still records the song).
  private bus: GainNode | undefined;
  private out() {
    const ctx = this.audio()!;
    if (!this.bus || !this.gain) {
      this.bus = ctx.createGain(); this.gain = ctx.createGain();
      this.bus.connect(this.gain); this.gain.connect(ctx.destination);
      if (this.tap) this.bus.connect(this.tap);
    }
    this.gain.gain.value = this.soundHere ? this.volume : 0;
    return this.bus;
  }
  // the sound as a stream (for recording the stage with its music); undefined without sound. Asked
  // for on a click (Record): the sound wakes up then, and a silent source keeps the track going
  // while nothing plays (before the first Play, paused, between songs), or a recorder waits for
  // sound that never comes and the file stays empty.
  private tap: MediaStreamAudioDestinationNode | undefined;
  audioStream(): MediaStream | undefined {
    const ctx = this.audio();
    if (!ctx) return undefined;
    if (!this.tap) {
      this.tap = ctx.createMediaStreamDestination();
      this.bus?.connect(this.tap);
      try { const hush = ctx.createConstantSource(); hush.offset.value = 0; hush.connect(this.tap); hush.start(); } catch { /* an old browser: as before */ }
    }
    void ctx.resume().catch(() => undefined);
    return this.tap.stream;
  }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); if (this.gain) this.gain.gain.value = this.soundHere ? this.volume : 0; VOLUME.set(this.volume); }
  setCrowd(volume: number, on = this.crowdOn) {
    this.crowdVolume = Math.max(0, Math.min(1, volume)); this.crowdOn = on;
    this.crowd.setVolume(this.crowdVolume, on);
    CROWD_VOLUME.set(this.crowdVolume); CROWD_ON.set(on);
  }
  setSoundHere(on: boolean) {
    this.soundHere = on;
    if (this.gain) this.gain.gain.value = on ? this.volume : 0;
    SOUND_HERE.set(on);
  }
  // The lights later (ms; below 0 earlier) than the sound out of this device (R33-5: a Bluetooth
  // speaker or the hall's mixer plays the music late). Only the sound moves: it runs that far ahead
  // of the song's clock, and the lights follow the clock as ever, so the same song time is always the
  // same stage. Kept per browser (the speaker is this device's). Changed while playing: the sound
  // comes in again where it belongs, the lights don't jump.
  lag = $state(LIGHTS_LAG.get());
  private get lagS() { return this.lag / 1000; }
  // what this device says its own sound takes to come out (ms; 0: unknown, or no sound yet)
  get reportedLatency() { const c = this.ctx, l = c ? (c.outputLatency || 0) + (c.baseLatency || 0) : 0; return l > 0.005 ? Math.round(l * 1000) : 0; }
  setLag(ms: number) {
    const v = Math.round(Math.max(-500, Math.min(1000, Number.isFinite(ms) ? ms : 0)));
    if (v === this.lag) return;
    this.lag = v; LIGHTS_LAG.set(v);
    const ctx = this.ctx;
    if (!this.playing || this.perfClock || !ctx || ctx.state !== 'running') return;
    try { this.stopSound?.(); } catch { /* gone */ }
    this.stopSound = this.sound(ctx, this.now());
  }

  // "Tap on the click" (R33-5): `n` clicks out of this device's speaker, `period` s apart, and when
  // each one was sent on the page's clock (performance.now() ms), against which the taps are timed
  async clickTrack(period = 0.8, n = 24): Promise<{ at: number[]; stop: () => void } | undefined> {
    const ctx = this.audio();
    if (!ctx) return undefined;
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 600))]);
    if (ctx.state !== 'running') return undefined;
    this.out();
    const c0 = ctx.currentTime + 0.4, times = Array.from({ length: n }, (_, k) => c0 + k * period);
    const shift = performance.now() - ctx.currentTime * 1000;
    const stop = clicks(ctx, this.gain!, times);
    return { at: times.map((t) => t * 1000 + shift), stop };
  }

  // ---- transport
  // `fresh`: Play pressed (a moment placed right where it starts happens); a restart after a
  // jump or a scrub fires nothing at the spot it lands on
  async play(fresh = true) {
    if (this.playing || this.starting) return;
    const press = fresh;
    // (right where a jump or a scrub landed: a moment there was jumped to, not played into. Play
    // goes on from just after it: Go to a CO2 moment, Space, doesn't fire the CO2. Back at the very
    // start it's the song from the top: what's on the start happens.)
    if (this.landed > this.start + 1e-6 && Math.abs(this.position - this.landed) < 1e-6) fresh = false;
    this.landed = Number.NaN;
    // (the sound woken in the press itself, before anything is waited for: a phone's browser lets a
    // page start sound only inside the tap, and the song's read and decode come after it, R33-3)
    this.wake();
    const go = (this.starting = ++this.token);
    this.ensure();
    await this.prepare();
    if (this.starting !== go) return;                       // paused (or another show) meanwhile
    // (the music isn't here: never a silent show unasked, R33-2. With no sound out of this device
    // the band plays it, nothing is missing)
    if (this.missing && this.tl?.audio && this.soundHere && !this.silentOk.has(this.tl)) {
      this.starting = 0;
      if (this.app.musicMissing) { this.app.musicMissing(fresh); return; }
    }
    const ctx = this.audio();
    if (ctx && ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 400))]);
    if (this.starting !== go) return;
    this.starting = 0;
    const tl = this.ensure();                               // (this show's, as it is now)
    const span = spanOf(tl);
    // (at the end: a press plays it again from the top; a restart after a jump, a reload or a
    // Continue from the DAW stays there, never the song from the top, R40-2)
    if (this.position >= span.to - 0.05) { if (!press) return; this.position = span.from; this.top = true; }
    // From the top (Play at the very start, after Next song, after the end): on the band's "one", a
    // beat before the first downbeat or after a bar of clicks (gig.ts). What's placed before that
    // point happens at the press, as if the silence played; nothing is released first (the look
    // that's up stays up: never a dark moment between songs). With time before the song, the show
    // starts there (the clicks, if any, still lead into the song).
    const atTop = this.position <= span.from + 1e-6 || (this.top && this.position === 0);
    // (following a clock: where the clock is by now, no count-in: the DAW counts; R40-1)
    const top = fresh && atTop && !this.ext && !this.plain ? startOf(tl, this.app.show.setlist?.countIn) : undefined;
    this.plain = false;
    const from = this.ext ? Math.max(span.from, Math.min(span.to, this.extNow())) : top ? Math.min(span.from < 0 ? span.from : top.from, top.from) : this.position;
    this.top = false;
    // No running audio clock yet (a sound device slow to wake, a browser waiting for a tap): the
    // show starts on the page's own clock, silently, and the sound comes in where the song is as
    // soon as the device runs (bringBack); said if it hasn't after a moment. Never silent for good.
    this.perfClock = !ctx || ctx.state !== 'running' || (this.appClock && !top?.clicks.length);
    this.ctxSeen = { at: -1, perf: performance.now() }; this.soundLost = false;
    if (!ctx || this.perfClock) {
      this.stopSound = undefined; this.startedAt = this.pnow() - from;
    } else {
      const now = ctx.currentTime, stops: (() => void)[] = [];
      const snd = this.sound(ctx, from, now);
      if (snd) stops.push(snd);
      // (the clicks are for the band: the speakers, not a recording of the stage)
      if (top?.clicks.length) { this.out(); stops.push(clicks(ctx, this.gain!, top.clicks.map((c) => now + c - from - this.lagS).filter((c) => c >= now - 1e-3))); }
      this.stopSound = stops.length ? () => { for (const s of stops) s(); } : undefined;
      this.startedAt = now - from;                    // (silent: the context's clock all the same)
    }
    // starting somewhere in the middle: the stage as it would be there; and a moment placed right
    // where it starts happens too (the next tick takes (last, now])
    if (top) this.app.fromTop?.();
    if (top) this.putState(span.from < 0 ? from : 0, true, true); else this.putState(from, false, true);
    this.countTo = top?.clicks.length ? top.downbeat : -Infinity;
    this.countN = top?.clicks.length ?? 0;
    this.last = top ? Math.min(from, 0) - 1e-3 : fresh ? from - 1e-3 : from;
    this.clock = from; this.position = Math.max(span.from, from);
    this.segment++; this.segLast = this.last; this.segWhy = 'jumped'; this.wallAt = null;
    this.playing = true;
    if (ctx && this.perfClock && !this.appClock) this.waitSound();
    if (ctx && this.soundHere && !this.appClock) this.silentHint();
  }
  // A take on the app's clock (Live's Record with no song, R49-1): the clock runs from `from` this
  // very moment and nothing on the timeline is put on stage for it (arming changes nothing that goes
  // out): what's on stays on, the presses go on from there.
  playFree(from = this.position) {
    if (this.playing || !this.tl) return;
    this.starting = 0; ++this.token;
    this.landed = Number.NaN; this.plain = false; this.top = false;
    try { this.stopSound?.(); } catch { /* gone */ }
    this.stopSound = undefined; this.soundBuf = undefined;
    const to = Math.max(this.start, from);
    this.perfClock = true; this.startedAt = this.pnow() - to;
    this.ctxSeen = { at: -1, perf: performance.now() }; this.soundLost = false;
    this.countTo = -Infinity; this.countN = 0;
    this.last = to; this.clock = to; this.position = to;
    this.segment++; this.segLast = to; this.segWhy = 'jumped'; this.wallAt = null;
    this.playing = true;
  }
  // An iPad or iPhone whose browser can't be told the songs are media: Silent Mode mutes them while
  // the lights go on, and nothing in the page can see it (the sound device says it runs). Said once
  // a visit, the first time a song plays with sound here (R42-3).
  private session = false;
  private silentSaid = false;
  private silentHint() {
    if (this.silentSaid || this.session || !appleTouch()) return;
    this.silentSaid = true;
    ui.toast('No sound? On an iPad or iPhone, Silent Mode mutes the browser: turn it off (the bell in Control Center, or the switch on the side), and check the volume.', 9000);
  }
  // The song's sound from song time `from` on (the file or the demo beat, and the crowd), into the
  // bus; how to stop it. `now`: the context's time that is song time `from`.
  // (the sound runs `lagS` ahead of the lights' clock, R33-5: what plays at `now` is song time
  // from + lagS, so it comes out of a late speaker when the lights get there)
  private sound(ctx: AudioContext, from: number, now = ctx.currentTime): (() => void) | undefined {
    const tl = this.tl, stops: (() => void)[] = [];
    if (!tl) return undefined;
    const a0 = from + this.lagS;
    this.soundBuf = this.buffer && tl.audio ? this.buffer : undefined;
    if (this.buffer && tl.audio) {
      const src = ctx.createBufferSource(); src.buffer = this.buffer; src.connect(this.out());
      if (a0 < 0) src.start(now - a0, 0); else src.start(0, a0);     // (counting in: it comes in after the clicks)
      stops.push(() => { try { src.stop(); } catch { /* already */ } src.disconnect(); });
    } else if (tl.demo) stops.push(playDemo(ctx, this.out(), a0));
    // the crowd: on the same clock, into the same bus (only when the song has one)
    if (tl.crowd?.length) {
      try { this.crowd.start(ctx, this.out(), a0); stops.push(() => this.crowd.stop()); } catch { /* no crowd here: the show plays on */ }
    }
    return stops.length ? () => { for (const s of stops) s(); } : undefined;
  }

  // ---- the sound staying with the song (R33-3)
  // The lights follow the song's clock whatever the sound does (the determinism rule); the sound
  // is brought back to where that clock is, never the other way round.
  noSound = $state(false);            // playing, but nothing comes out of the speakers: said, with Sound on
  private quietTimer: ReturnType<typeof setTimeout> | undefined;
  private wake() { const ctx = this.audio(); if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined); }
  // playing on the page's clock while the device wakes: a tap anywhere asks again (the browser
  // wants one), and it's said if no sound has come within a moment and a half
  private waitSound() {
    this.ctxMark = this.ctx?.currentTime ?? 0;
    this.listenTaps(true);
    clearTimeout(this.quietTimer);
    this.quietTimer = setTimeout(() => {
      if (!this.playing || !this.perfClock || !this.soundHere || this.noSound) return;
      this.noSound = true;
      ui.warn('No sound yet (the speaker is slow to wake, or the browser wants a tap first). The lights go on with the song; tap Sound on.', 15000, { label: 'Sound on', run: () => this.soundOn() });
    }, 1500);
  }
  // Sound on (a tap: the browser lets the page start sound now)
  soundOn() {
    const ctx = this.audio();
    if (!ctx) return;
    void ctx.resume().then(() => this.bringBack(), () => undefined);
    setTimeout(() => { if (this.playing && this.perfClock && ctx.state !== 'running') ui.toast('The sound is still held back: check the speaker or Bluetooth, then tap Sound on again', 6000); }, 1500);
  }
  private askSoundBack() { const ctx = this.ctx; if (ctx && this.playing && this.perfClock) void ctx.resume().then(() => this.bringBack(), () => undefined); }
  private onState(ctx: AudioContext) {
    if (ctx !== this.ctx || !this.playing) return;
    if (ctx.state === 'running') { this.bringBack(); return; }
    // (suspended or interrupted mid-song: asked back at once; watchSound moves the show onto the
    // page's clock meanwhile)
    if (ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
  }
  private tapsOn = false;
  private onTap = () => { if (!this.playing || !this.perfClock) { this.listenTaps(false); return; } this.askSoundBack(); };
  private listenTaps(on: boolean) {
    if (typeof addEventListener === 'undefined' || on === this.tapsOn) return;
    this.tapsOn = on;
    for (const n of ['pointerdown', 'keydown'] as const) { if (on) addEventListener(n, this.onTap, true); else removeEventListener(n, this.onTap, true); }
  }
  // the device runs again: the sound comes in where the song's clock is now
  private bringBack() {
    const ctx = this.ctx;
    // (a timeline on the app's clock has no sound to bring back: it stays on that clock, R49-1)
    if (!this.playing || !this.perfClock || !ctx || ctx.state !== 'running' || this.appClock) return;
    const pos = this.now();
    try { this.stopSound?.(); } catch { /* gone */ }
    this.perfClock = false;
    this.startedAt = ctx.currentTime - pos;
    this.ctxSeen = { at: -1, perf: performance.now() };
    this.stopSound = this.sound(ctx, pos);
    const said = this.noSound || this.soundLost;
    this.soundQuiet();
    if (said) this.sayBack();
  }
  // (and its "No sound yet" goes: about a song that isn't playing any more, it stayed over My lights
  // after the demo, R42-8)
  private soundQuiet() { if (this.noSound) ui.untoast('No sound yet'); this.noSound = false; this.soundLost = false; clearTimeout(this.quietTimer); this.listenTaps(false); }
  pause() {
    this.starting = 0; this.token++;
    this.pending = null; this.count = 0; this.countTo = -Infinity; this.relock = null;
    if (!this.playing) return;
    this.soundQuiet();
    this.wallAt = null;
    this.position = Math.max(this.start, Math.min(this.end, this.now()));
    this.stopSound?.(); this.stopSound = undefined;
    this.playing = false;
    this.app.timelinePaused?.();
  }
  // another song is up: stopped at its very start, nothing waiting (and no part of the last one looping)
  reset() { this.pause(); this.ext = null; this.follow = ''; this.position = this.start; this.clock = this.position; this.landed = Number.NaN; this.missing = ''; this.missingWhy = ''; this.top = true; this.loop = null; this.endHold(); this.app.timelineOver?.(); }
  // A part of the song played over and over while it's worked on (Loop this part): at its end, back
  // to its start, as a jump (the stage as it is there, no moment fires on the way back). Only when
  // playing reaches its end: a jump past it plays on from there. Not kept with the show.
  loop = $state<{ name: string; from: number; to: number } | null>(null);
  // (a show opened, another song file: Play starts from the top)
  stop() { this.pause(); this.ext = null; this.follow = ''; this.top = true; this.endHold(); this.app.timelineOver?.(); }
  // after a reload: where the song was (and going on if it was playing). Without a click on the
  // page the browser may keep it silent: the first touch brings the sound in where it is.
  // The stage is the song's for now at once, before the first frame goes out (the lists put back
  // from before the reload were what was on when it went: 1.4 s of that look after a crash, R40-9),
  // and the song runs on from that moment, on the page's clock, without waiting for anything. It
  // used to start through play(), which first reads the song and waits up to 0.4 s for the sound
  // device: the stage stood on the resumed cue meanwhile, and when the song passed a cue in that
  // window the box got a frame or two of the cue before (R40-9b). The sound comes in where the song
  // is once the device runs and the file is read (bringBack, soundWith).
  resumeAt(pos: number, playing: boolean) {
    if (!this.tl) return;
    this.position = Math.max(this.start, Math.min(this.end, pos));
    this.top = false;
    if (!playing || this.position >= this.end - 0.05) { this.putState(this.position); return; }
    this.runFrom(this.position);
  }
  // Playing from `from` this very moment, on the page's own clock: what play() does once it has
  // waited, minus the waiting (no count-in, nothing at the spot itself happens: it was jumped to).
  private runFrom(from: number) {
    this.starting = 0;
    const go = ++this.token;
    this.landed = Number.NaN; this.plain = false;
    try { this.stopSound?.(); } catch { /* gone */ }
    this.stopSound = undefined; this.soundBuf = undefined;
    this.perfClock = true; this.startedAt = this.pnow() - from;
    this.ctxSeen = { at: -1, perf: performance.now() }; this.soundLost = false;
    this.putState(from, false, true);
    this.countTo = -Infinity; this.countN = 0;
    this.last = from; this.clock = from; this.position = from;
    this.segment++; this.segLast = from; this.segWhy = 'jumped'; this.wallAt = null;
    this.playing = true;
    // the sound: woken (the first touch brings it in if the browser holds it back: waitSound)
    const ctx = this.audio();
    if (ctx && !this.appClock) { this.wake(); this.waitSound(); }
    // the song's file, read meanwhile: in where the song is by then. (No music here: it played
    // without it before the reload, it goes on without it, nothing asked.)
    void this.prepare().then(() => {
      if (this.token !== go || !this.playing) return;
      const tl = this.tl;
      if (this.missing && tl?.audio) this.silentOk.add(tl);
      this.soundWith();
    }, () => undefined);
  }
  // The decoded song came after the sound had started without it: in, where the song is now.
  private soundBuf: AudioBuffer | undefined;
  private soundWith() {
    const ctx = this.ctx;
    if (!this.playing || this.perfClock || !ctx || ctx.state !== 'running' || !this.buffer || this.soundBuf === this.buffer) return;
    try { this.stopSound?.(); } catch { /* gone */ }
    this.stopSound = this.sound(ctx, this.now());
  }
  toggle() { if (this.playing) this.pause(); else void this.play(); }
  // Played from t as if Play were pressed there (a MIDI Start, R33-5): what's placed right at t happens
  // `plain`: from exactly there, no count-in and no beat before the downbeat (the DAW counts in)
  playFrom(t: number, plain = false) {
    this.pause();
    this.position = Math.max(this.start, Math.min(this.end, t));
    this.top = false; this.landed = Number.NaN;
    this.plain = plain;
    void this.play(true);
  }
  private plain = false;
  // The song that's up plays without its music this time (asked for: Play without music). Lights
  // and moments on the song's clock as ever. Kept until the show is opened again.
  private silentOk = new WeakSet<object>();
  private silentRev = $state(0);      // (the set above isn't reactive: this is, for what shows it)
  get silentAllowed() { void this.silentRev; return !!this.tl && this.silentOk.has(this.tl); }
  playSilent(fresh = true) { const tl = this.tl; if (!tl) return; this.silentOk.add(tl); this.silentRev++; void this.play(fresh); }
  // A jump (a click on the ruler, Home, End, the arrows): the stage as it would be there, the same
  // from either side: cues as far into their fades, effects at their step, blackout, a strobe or a
  // blinder that's going on. No confetti, flames, sparks, CO2 or fog burst fires from jumping (the
  // pictures show it).
  seek(t: number) {
    const was = this.playing;
    if (was) this.pause();
    this.position = Math.max(this.start, Math.min(this.end, t));
    this.top = false;
    this.putState(this.position);
    // (to the very end: it stays there, it doesn't start over)
    if (was && this.position < this.end - 0.05) void this.play(false);
    else this.landed = this.position;
  }
  private landed = Number.NaN;    // where the last jump or scrub stopped (see play)
  // Dragging the playhead: the same, all the way (and playing on from where it's let go)
  private scrubWas = false;
  scrubbing = $state(false);
  scrubStart() { this.scrubWas = this.playing || !!this.starting; this.pause(); this.scrubbing = true; this.top = false; }
  // (a big show takes a moment to work a place out: then once a frame, the latest, not at every
  // step of the mouse)
  scrub(t: number) {
    this.position = Math.max(this.start, Math.min(this.end, t));
    if (this.putMs > 4 && performance.now() - this.putAt < 25 + this.putMs) { this.putDue = true; return; }
    this.putNow();
  }
  private putAt = -1e9; private putMs = 0; private putDue = false;
  private putNow() {
    const t0 = performance.now();
    this.putDue = false;
    this.putState(this.position);
    this.putAt = performance.now(); this.putMs = this.putAt - t0;
  }
  scrubEnd(t: number) {
    this.position = Math.max(this.start, Math.min(this.end, t)); this.putNow(); this.scrubbing = false;
    if (this.scrubWas && this.position < this.end - 0.05) void this.play(false);
    else this.landed = this.position;
    this.scrubWas = false;
  }
  // (the sound device gone mid-song, a USB interface pulled: the AudioContext's clock stops and the
  // cues with it, while it still said playing. Noticed within about 300 ms: the show goes on on the
  // page's clock from where it was, silently, and says so; review 16)
  private ctxSeen = { at: -1, perf: 0 };
  private ctxMark = 0;                // the context's clock when the show went onto the page's
  private watchSound() {
    const ctx = this.ctx;
    // (a song-less timeline stays on the app's clock: there's no sound to follow)
    if (this.perfClock && this.appClock) return;
    // (on the page's clock: once the context's clock really moves again, the sound comes back. A
    // missed statechange, or a device that came back without one)
    if (this.perfClock) { if (ctx && ctx.state === 'running' && ctx.currentTime - this.ctxMark > 0.1) this.bringBack(); return; }
    if (!ctx) return;
    const p = performance.now();
    if (ctx.currentTime !== this.ctxSeen.at) { this.ctxSeen = { at: ctx.currentTime, perf: p }; if (ctx.state === 'running') return; }
    if (ctx.state === 'running' && p - this.ctxSeen.perf < 300) return;
    const pos = this.now();
    try { this.stopSound?.(); } catch { /* gone with the device */ }
    this.stopSound = undefined;
    this.perfClock = true;
    this.startedAt = this.pnow() - pos;
    this.soundLost = true; this.noSound = this.soundHere; this.ctxMark = ctx.currentTime;
    this.listenTaps(true);
    void ctx.resume().catch(() => undefined);
    if (this.soundHere) ui.warn('The sound stopped (a call, the screen locked, another app took it, or the speaker went away). The lights go on with the song, and the sound comes back by itself when it can; or tap Sound on.', 15000, { label: 'Sound on', run: () => this.soundOn() });
  }
  soundLost = $state(false);
  // (the warnings about it go, and it's said that it's back)
  private sayBack() { ui.untoast('No sound yet'); ui.untoast('The sound stopped'); ui.toast('The sound is back', 2500); }
  // One stretch of playing without a jump (a Play, a restart after a jump or a scrub, a resume after a
  // reload, a jump to a followed clock): counts up with each, and from where on its items are due
  // (`segLast`: the items after it). The pyro goes by it (app/pyro.svelte.ts): what's before it is
  // skipped, never fired late.
  segment = 0;
  segLast = 0;
  segWhy: 'jumped' | 'slept' = 'jumped';  // why what's before segLast didn't play: a jump, or the computer slept (R40-10)
  // where the song was at a moment on the page's clock (performance.now() ms; a key's or a tap's own
  // time): a press handled late still lands where it was pressed. Playing only.
  get runs() { return this.token; }        // (counts every start and stop: one play of the song is one value)
  // (never past what the clock has played yet: a thing put there now would be played once more by
  // the next tick, a look pressed twice)
  // the song's place this very moment (not its last frame's): playing, its clock now inside the
  // stretch it plays over; else where it stands
  placeNow(): number { if (!this.playing) return this.position; const sp = spanOf(this.tl); return Math.max(sp.from, Math.min(sp.to, this.now())); }
  timeAt(perfMs: number): number { return Math.max(this.start, Math.min(this.end, this.last, this.now() - Math.max(0, performance.now() - perfMs) / 1000)); }
  private now() { return this.ext ? this.extNow() : this.ownNow(); }
  // the player's own clock: the sound device's, or the page's
  private ownNow() { return this.perfClock ? this.pnow() - this.startedAt : this.ctx ? this.ctx.currentTime - this.startedAt : this.position; }
  // A song-less timeline (no music, not the demo beat: a set recorded with Rec presses, R49-1) runs on
  // the app's clock, the one the cues and effects run on (the e2e clock hook steps it too); a song on
  // the page's own (performance.now) while its sound device wakes
  // (a crowd track is sound too: that one goes by the sound device like a song)
  get appClock() { const tl = this.tl; return !!tl && !tl.audio && !tl.demo && !tl.crowd?.length; }
  private pnow() { return this.appClock ? engineNow() : performance.now() / 1000; }

  // ---- following a clock from outside (R40-1)
  // A followed MIDI clock says where the song is at every tick (app.chaseClock): the song's place is
  // the clock's, a function of its tick count, not of how long it has been playing. Between two ticks
  // it runs on at the clock's tempo, at most `max` seconds (a tick and a half): a clock that stalls
  // stalls the song with it.
  private ext: { pos: number; at: number; rate: number; max: number } | null = null;
  get followed() { return !!this.ext; }
  // the clock's last word (the output thread works out the song's place from it the same way, round 60)
  get extWord(): Readonly<{ pos: number; at: number; rate: number; max: number }> | null { return this.ext; }
  // how fast the song's clock runs against the page's (1, or the followed clock's tempo against the song's)
  get rate() { return this.ext?.rate ?? 1; }
  // what Live says: following the clock, it was somewhere else and the song jumped there, or it went
  // quiet and the song waits for it
  follow = $state<'' | 'on' | 'resynced' | 'lost'>('');
  resyncs = 0;                        // (how often it jumped to the clock, for the tests and the chip)
  private followTimer: ReturnType<typeof setTimeout> | undefined;
  // (the lights a set time ahead of the clock or timecode followed, app.early, R41-6: the song's place,
  // and so the beat drawn from it, page and output thread alike)
  private extNow(p = performance.now()) { const e = this.ext!; return e.pos + (Math.min(e.max, Math.max(0, (p - e.at) / 1000)) + (this.app.early?.() ?? 0)) * e.rate; }
  // the clock says the song is at `pos` at `at` (performance.now() ms). Further from where the song
  // is than this, it's a jump (a loop in the DAW, a locate without a Song Position, the song having
  // run on its own): the stage as it is there, nothing in between fired.
  static readonly RESYNC = 0.1;
  chase(pos: number, at: number, rate = 1, max = 0.03) {
    const was = this.playing ? this.now() : NaN;
    this.ext = { pos, at, rate: Number.isFinite(rate) && rate > 0 ? Math.min(4, rate) : 1, max };
    if (this.follow !== 'resynced') this.follow = 'on';
    if (!this.playing || !Number.isFinite(was)) return;
    if (Math.abs(this.extNow() - was) > TimelinePlayer.RESYNC) this.resyncTo(this.extNow());
    // (each word to the output thread as it comes, not with the page's next frame: it plays the song
    // on this clock itself, round 60, and a page whose frames come late, a tab in the background,
    // still hears the clock)
    this.app.clockWord?.();
  }
  // playing: the song jumps to t (where the clock is) as a jump does, the sound with it; said
  resyncTo(t: number) {
    if (!this.playing) return;
    const tl = this.tl;
    if (!tl) return;
    const to = Math.max(this.start, Math.min(this.end, t));
    this.pending = null;
    // (the lights holding their look, R40-7: they stay as they are, only the song's place moves)
    if (!this.frozen) this.putState(to, false, true);
    this.last = to; this.clock = to; this.position = to;
    this.segment++; this.segLast = to; this.segWhy = 'jumped';
    this.soundAt(to);
    this.resyncs++;
    this.follow = 'resynced';
    clearTimeout(this.followTimer);
    this.followTimer = setTimeout(() => { if (this.follow === 'resynced') this.follow = this.ext ? 'on' : ''; }, 3000);
  }
  // nothing to follow any more (Stop, the clock gone, following switched off): the song's own clock
  // from where it is
  unfollow() {
    if (!this.ext) { this.follow = ''; return; }
    const t = this.playing ? this.extNow() : this.position;
    this.ext = null; this.follow = ''; clearTimeout(this.followTimer);
    if (this.playing) { this.startedAt = this.perfClock || !this.ctx ? this.pnow() - t : this.ctx.currentTime - t; this.soundAt(t); }
  }
  // the sound from song time t on, now (a jump to the clock); the player's own clock moved with it
  private soundAt(t: number) {
    const ctx = this.ctx;
    this.soundMovedAt = performance.now();
    if (this.perfClock || !ctx || ctx.state !== 'running') { this.startedAt = this.pnow() - t; return; }
    try { this.stopSound?.(); } catch { /* gone */ }
    this.startedAt = ctx.currentTime - t;
    this.stopSound = this.sound(ctx, t);
  }
  private soundMovedAt = -1e9;

  // every app tick: what's due since the last one
  tick() {
    if (this.putDue) this.putNow();
    if (!this.playing) return;
    const tl = this.tl;
    if (!tl) { this.pause(); return; }
    this.watchSound();
    // the computer slept (R40-10): the wall clock went on, the song's own clock didn't
    if (this.wakeCheck()) return;
    const t = this.now();
    // (following a clock: the sound kept with it, brought back when it's more than a few frames off,
    // at most once a second; the lights never wait for the sound)
    if (this.ext && !this.perfClock && this.stopSound && performance.now() - this.soundMovedAt > 1000 && Math.abs(this.ownNow() - t) > 0.08) this.soundAt(t);
    // Next part, its bar line come: what's placed before it plays, then the jump (what it jumps
    // over doesn't happen, like any jump)
    // (a hold pressed on the song's own clock, then a DAW's clock taking over: the DAW decides where
    // the song is, so the hold becomes the lights' own, R40-7)
    if (this.hold && this.ext && !this.hold.light) { this.hold = { ...this.hold, light: true }; this.holdRev++; }
    // the lights holding their look while a followed clock goes on (R40-7): nothing on the song
    // happens, a pyro moment among it is noted as held; let go, on the bar line the stage is put where
    // the song is by then, as a jump
    if (this.frozen) {
      if (this.relock !== null && t >= this.relock) {
        this.relock = null; this.holdRev++;
        const to = Math.max(this.start, Math.min(this.end, t));
        this.putState(to, false, true);
        this.last = to; this.clock = to; this.position = to;
        this.segment++; this.segLast = to; this.segWhy = 'jumped';
        return;
      }
      for (const i of dueNow(tl.items, this.last, t)) if (i.do.do === 'pyro') this.app.pyroHeld?.(i.id);
    } else {
      const p = this.pending;
      if (p && t >= p.at) {
        for (const i of dueNow(tl.items, this.last, p.at)) this.play1(tl, i, t);
        this.pending = null;
        this.jumpTo(Math.min(this.end, p.to.at + (t - p.at)));
        return;
      }
      // a part going round (Hold this part on Live, or Loop this part on the Timeline)
      const h = this.hold, lp = h && !h.light ? h : this.loop;
      if (lp && this.last < lp.to && t >= lp.to) {
        // (what's placed before its end plays; what starts the next part doesn't)
        for (const i of dueNow(tl.items, this.last, lp.to - 1e-3)) this.play1(tl, i, t);
        this.wrapped.push({ from: lp.from, to: lp.to });
        if (h && lp === h) this.holdWraps++;
        this.holdRev++;
        this.jumpTo(lp.from + Math.min(t - lp.to, 0.2));
        return;
      }
      for (const i of dueNow(tl.items, this.last, t)) this.play1(tl, i, t);
    }
    this.last = t; this.clock = t;
    this.count = t < this.countTo ? Math.max(1, this.countN - Math.ceil((this.countTo - t) * (tl.bpm ?? 120) / 60 - 1e-6) + 1) : 0;
    const span = spanOf(tl);
    this.position = Math.max(span.from, Math.min(t, span.to));
    if (tl.crowd?.length) { try { this.crowd.update(tl.crowd, t + this.lagS, this.ctx?.currentTime ?? 0); } catch { /* the crowd never stops the show */ } }
    if (t >= span.to) {
      // the show is over: effect bars that would run on past it stop with it
      for (const i of dueNow(tl.items, t, Number.POSITIVE_INFINITY)) if (i.do.do === 'effect' && !i.do.on) this.app.doTimeline(playedAction(tl, i), false);
      this.pause(); this.position = span.to;
      this.app.timelineOver?.();
      this.app.songEnded?.();
    }
  }
  // ---- the computer slept (R40-10)
  // A real OS sleep (a lid closed, the battery saver) stops the page's clock and the sound device's,
  // so by its own clock the song would go on where it stopped. The rule: the song is where it would
  // be by the wall clock, as if it had played on (the band's backing track did, or the audience's
  // clock did): its place when it slept plus the time it slept, round its held or looped part, through
  // a Next part that was waiting; past its end it's at its end, as having played out. Put there as a
  // jump: nothing it slept over happens, a pyro moment among it is skipped (noted as slept). A song
  // following a clock from outside isn't moved here: that clock says where it is.
  private wallAt: { wall: number; pos: number } | null = null;
  wakeCheck(): boolean {
    if (!this.playing || this.ext) { this.wallAt = null; return false; }
    const wall = wallNow(), pos = this.rawNow(), was = this.wallAt;
    this.wallAt = { wall, pos };
    if (!was) return false;
    const lost = sleptFor(wall, was.wall, pos, was.pos);
    if (!lost) return false;
    this.slept(lost);
    return true;
  }
  // the clock the song's own clock runs on, without its start (a seek or a resume moves the start,
  // never this one): what stands still while the computer sleeps
  private rawNow() { return this.perfClock || !this.ctx ? performance.now() / 1000 : this.ctx.currentTime; }
  // where the song would be `lost` seconds on from t, had it played on (see above)
  whereAfter(t: number, lost: number): number {
    let to = t + lost;
    const p = this.pending;
    if (p && to >= p.at) to = p.to.at + (to - p.at);
    const h = this.hold, lp = h && !h.light ? h : this.loop;
    if (lp && lp.to - lp.from > 0.05 && t < lp.to + 1e-6 && to >= lp.to) to = lp.from + ((to - lp.from) % (lp.to - lp.from));
    return to;
  }
  private slept(lost: number) {
    const tl = this.tl;
    if (!tl) return;
    const t = this.clock, end = spanOf(tl).to;
    const to = Math.min(end, this.whereAfter(t, lost));
    this.pending = null;
    this.putState(to, false, true);
    this.last = to; this.clock = to; this.position = to;
    this.segment++; this.segLast = to; this.segWhy = 'slept';
    this.soundAt(to);
    this.wallAt = { wall: wallNow(), pos: this.rawNow() };
    const ended = to >= end - 1e-6;
    this.app.songSlept?.(lost, to, ended);
    // (played out meanwhile: the end, as when it plays to it, the next tick)
  }

  // A jump while it plays (Next part's bar line come, a part going round): the stage as it is there,
  // the sound from there, playing on at once (no pause between: the safety of a pyro moment coming
  // right after stays as it is). What it jumps over, or lands right on, doesn't happen.
  private jumpTo(to: number) {
    this.putState(to, false, true);
    this.last = to; this.clock = to; this.position = Math.max(this.start, Math.min(this.end, to));
    this.segment++; this.segLast = to; this.segWhy = 'jumped';
    this.landed = Number.NaN;
    this.soundAt(to);
    this.wallAt = null;
  }

  // one thing on the song, played as the clock passes it. A pyro moment in a part that has gone
  // round (held or looped) fires at most once: the first time through, never again on a repeat, and
  // never from the jump back (R40-7)
  private play1(tl: Timeline, i: TimelineItem, t: number) {
    if (i.do.do === 'pyro' && this.pyroHeldAt(i.at)) { this.app.pyroHeld?.(i.id); return; }
    this.itemAt = i.at;
    try { this.app.doTimeline(playedAction(tl, i), false, this.agoOf(i.at, t), i.id); } finally { this.itemAt = null; }
  }
  // how long ago (seconds) the song was at place `x`, now at `t`: on a followed clock by its last word's
  // line, as the output thread works an item's moment out (thread.ts momentOf): the song's seconds
  // against the clock's are its rate apart, and a burst's start taken as song seconds ended a few
  // ms off with a clock faster than the song (R60-2a)
  private agoOf(x: number, t: number) {
    const e = this.ext;
    if (!e) return t - x;
    return (performance.now() - e.at) / 1000 + (this.app.early?.() ?? 0) - (x - e.pos) / e.rate;
  }
  // the song time of the item being played right now (play1), else null: what it does is as of
  // that place on the song (app.fxSpeed: the bars' places then, R54-1)
  itemAt: number | null = null;
  // a pyro moment at song time `at` won't fire now: the lights hold, or its part went round already
  pyroHeldAt(at: number) { return this.frozen || this.wrapped.some((w) => at >= w.from - 1e-6 && at < w.to); }

  // ---- Hold this part (R40-7): the band vamps
  // On the song's own clock the part goes round: at its end (its start plus whole bars) back to its
  // start, as a jump, the sound with it, until it's let go; let go, the song goes on into the next
  // part at the next bar line (in the part's last bar: it simply plays on). Following a DAW's clock
  // (MIDI clock or timecode) the DAW decides where the song is, so the hold is the lights' own: the
  // look and the effects stay as they are (the effects on the beat), nothing on the song happens;
  // let go, on the next bar line the stage is put where the song is by then. Not kept with the show.
  hold = $state<{ name: string; from: number; to: number; light: boolean } | null>(null);
  holdWraps = 0;                      // times round since it was held
  holdRev = 0;                        // counts every change of the hold (the pyro's window looks again)
  private relock: number | null = null;   // a lights-only hold let go: the bar line the stage goes back to the song on
  private wrapped: { from: number; to: number }[] = [];   // the parts that went round in this run
  get frozen() { return !!this.hold?.light || this.relock !== null; }
  // Up to where the output thread may play the song's items itself, before this page gets there
  // (R58-F1, output/thread.ts `own`): the next place the song doesn't just run on through (a held or
  // looped part's end, a Next part's bar line, the song's end). null: never by itself, only in a stall
  // (the lights held; asleep)
  // A clock from outside (round 60): the thread works out the song's place from its last word the same
  // way (at most `max` on from it: a clock that stops stops the song there too), so it plays them too.
  threadUntil(): number | null {
    if (!this.playing || this.frozen) return null;
    let to = this.end;
    if (this.pending) to = Math.min(to, this.pending.at);
    const h = this.hold, lp = h && !h.light ? h : this.loop;
    if (lp && this.last < lp.to) to = Math.min(to, lp.to - 1e-3);
    return to;
  }
  get relocking() { return this.relock !== null; }
  // held now, or let go now; what it held (undefined: no song)
  toggleHold(cueName?: (i: TimelineItem) => string): { held: boolean; part: Part; light: boolean } | undefined {
    const tl = this.tl;
    if (!tl) return undefined;
    const h = this.hold;
    if (h) { this.releaseHold(cueName); return { held: false, part: { name: h.name, at: h.from }, light: h.light }; }
    const parts = partsOf(tl, cueName), at = this.playing ? Math.max(this.start, this.now()) : this.position;
    const cur = partAt(parts, at), next = partAfter(parts, at);
    const from = cur?.at ?? 0;
    const to = holdEnd(tl, from, next?.at ?? tl.duration);
    const light = !!this.ext;
    this.pending = null;
    this.relock = null;
    this.hold = { name: cur?.name || (cur ? '' : 'the start'), from, to, light };
    this.holdWraps = 0; this.holdRev++;
    return { held: true, part: cur ?? { name: '', at: from }, light };
  }
  // let go: into the next part at the next bar line (see above)
  releaseHold(cueName?: (i: TimelineItem) => string) {
    const h = this.hold, tl = this.tl;
    this.hold = null; this.holdRev++;
    if (!h || !tl || !this.playing) return;
    const t = this.now(), bar = barAfter(tl, t);
    if (h.light) { this.relock = Math.max(t, bar); return; }
    if (h.to >= this.duration - 0.05 || bar >= h.to - 0.05 || t >= h.to) return;
    const next = partAfter(partsOf(tl, cueName), h.from);
    this.pending = { at: bar, to: { name: next?.name ?? '', at: h.to } };
  }
  private endHold() { this.hold = null; this.relock = null; this.holdWraps = 0; this.wrapped = []; this.holdRev++; }

  // Next part: on the song's next bar line (at once while it's stopped), a jump to the start of the
  // part after the one it's in, so the song (and a backing track played here) comes in on a 1 with
  // the band, not two beats off (R40-6; it waited for the next beat before); pressed again while it waits, the part after that. What it jumps over
  // never fires. Undefined: there's no part after it. `cueName`: what a cue placed on a song
  // without parts is called.
  nextPart(cueName?: (i: TimelineItem) => string): Part | undefined {
    const tl = this.tl;
    if (!tl) return undefined;
    // (in the time before the song: the song's first part; counting in: the one after it)
    const to = partAfter(partsOf(tl, cueName), this.pending?.to.at ?? (this.playing ? Math.max(this.start, this.now()) : this.position));
    if (!to) return undefined;
    if (this.playing) this.pending = { at: this.pending?.at ?? barAfter(tl, this.now()), to };
    else this.seek(to.at);
    return to;
  }
  // the stage as the timeline says it is at t (its lists, effects, moments, blackout)
  private putState(t: number, soft = false, playing = false) { if (this.tl?.items.length) this.app.putTimelineState(t, soft, playing); }
}

// Where a held part goes round: its start plus whole bars (at least one), the nearest to where the
// next part starts, so the song comes back on a downbeat. No tempo: the next part's start itself.
export function holdEnd(tl: Timeline, from: number, to: number): number {
  const b0 = beatAt(tl, from), b1 = beatAt(tl, to);
  if (b0 === undefined || b1 === undefined) return to;
  const bars = Math.max(1, Math.round((b1 - b0) / 4));
  return Math.min(tl.duration, timeOfBeat(tl, b0 + bars * 4) ?? to);
}

// A count-in: a short click on each beat at these times (the first of each bar higher)
function clicks(ctx: AudioContext, out: AudioNode, at: number[]): () => void {
  const osc = at.map((t, k) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = k % 4 === 0 ? 1760 : 1320;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.09);
    return o;
  });
  return () => { for (const o of osc) { try { o.stop(); } catch { /* done */ } o.disconnect(); } };
}

// how loud the song is over time (n buckets, 0..1), for the waveform
export function peaksOf(buf: AudioBuffer, n: number): number[] {
  const ch = buf.getChannelData(0), step = Math.max(1, Math.floor(ch.length / n)), out: number[] = [];
  let max = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * step, e = Math.min(ch.length, j + step); j < e; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; }
    out.push(m); if (m > max) max = m;
  }
  return out.map((v) => v / (max || 1));
}
