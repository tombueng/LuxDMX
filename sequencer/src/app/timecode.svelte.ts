// Following MIDI timecode (R40-4): the playback rig says where it is (input/mtc.ts), the set says
// which song and where in it that is (timeline/tc.ts), and the song goes there, the same chase as a
// followed MIDI clock (timeline/player.svelte.ts chase): the song's place is the timecode's, not how
// long it has been playing. Running timecode plays the song from there; a full frame alone (the rig
// located while it stands) puts the stage there without playing; a gap in the timecode is bridged
// for FREEWHEEL_S (the song runs on at its own speed), then the song stops where it is and Live says
// so, until the timecode comes back. Switched on per browser (Live, MIDI menu); while it's heard it
// owns the song's place, a MIDI clock then only gives the tempo.
import type { app as theApp } from '../app.svelte';
import { MtcReader, parseTc, tcText, type TcPlace, type TcRate } from '../input/mtc';
import { tcPlace, tcStarts } from '../timeline/tc';
import { clockOf, songIndex, songName, songsOf } from '../model/timeline';
import { MIDI_TC } from '../store/kept';
import { ui } from '../ui/ui.svelte';

type App = typeof theApp;
// a gap in the timecode the song runs on over (a lost byte, a glitchy cable), then it stops
export const FREEWHEEL_S = 1;
// the song's pyro safety down after this long without timecode: nothing fires on a freewheel
export const TC_QUIET_S = 0.25;
// heard within this long: the timecode owns the song's place (a MIDI clock then only gives the tempo)
const OWNS_MS = 3000;
// quarter frames this far apart is a gap: freewheeling (they come every 10 to 13 ms)
const GAP_MS = 80;

export class TimecodeIn {
  readonly reader = new MtcReader();
  // what Live says: following it, running on over a gap, stopped for lack of it, or the timecode is
  // outside the set (before its start, between two songs, after the last)
  state = $state<'' | 'on' | 'free' | 'lost' | 'outside' | 'located'>('');
  shown = $state('');                 // the timecode as Live shows it (a few times a second)
  why = $state<'' | 'before' | 'between' | 'after'>('');
  rate = $state<TcRate>(25);
  private shownAt = -1e9;
  private following = false;          // the song is on the timecode's place now
  constructor(private app: App) {}

  // the timecode owns the song's place now (switched on and heard lately)
  owns(now = performance.now()) { return MIDI_TC.get() && this.reader.silentFor(now) < OWNS_MS; }
  silentFor(now = performance.now()) { return this.reader.silentFor(now); }
  // the song follows it and it has gone quiet long enough that nothing may fire (app/pyro.svelte.ts)
  quiet(now = performance.now()) { return this.reader.silentFor(now) > TC_QUIET_S * 1000; }

  // a quarter frame (F1 xx) or a SysEx message from the MIDI input
  in(d: ArrayLike<number>, at: number) {
    if (!MIDI_TC.get()) return;
    const p = d[0] === 0xf1 ? this.reader.quarter(d[1] ?? 0, at) : this.reader.full(d, at);
    if (p) this.take(p);
  }

  take(p: TcPlace) {
    const a = this.app, P = a.timeline, songs = songsOf(a.show);
    this.rate = p.rate;
    if (p.at - this.shownAt > 200 || !p.run) { this.shownAt = p.at; this.shown = tcText(p.sec, p.rate); }
    if (!songs.length) return;
    const spot = tcPlace(songs, a.show.setlist?.tc, p.sec, p.rate);
    if (!spot.in) {
      // (outside the set: the song stands where it is, the look stays)
      if (this.why !== spot.why) this.why = spot.why;
      this.state = 'outside';
      if (this.following && P.playing) { P.pause(); P.unfollow(); }
      this.following = false;
      return;
    }
    this.why = '';
    if (spot.i !== songIndex(a.show)) {
      a.pickSong(spot.i, true);
      ui.toast(`Timecode: ${songName(songs[spot.i], spot.i)} is up`, 3000);
    }
    const tl = a.show.timeline;
    if (!tl || (!tl.items.length && !tl.audio && !tl.demo)) return;
    if (!p.run) {
      // a full frame: a locate. Playing: there at once (a jump); standing: the stage there
      if (P.playing) P.chase(spot.t, p.at, 1, FREEWHEEL_S);
      else { P.unfollow(); P.seek(spot.t); this.state = 'located'; }
      return;
    }
    this.following = true;
    if (this.state !== 'on') this.state = 'on';
    if (!P.playing) {
      // running: the song plays from where the timecode is (no count-in: the rig counts)
      P.chase(spot.t, p.at, 1, FREEWHEEL_S);
      P.seek(spot.t);
      void P.play(false);
      return;
    }
    P.chase(spot.t, p.at, 1, FREEWHEEL_S);
  }

  // every app frame: a gap freewheels, a long one stops the song
  frame(now = performance.now()) {
    if (!this.following) { if (this.state && this.state !== 'outside' && this.state !== 'located' && !this.owns(now)) this.state = ''; return; }
    const P = this.app.timeline, quiet = this.reader.silentFor(now);
    if (quiet > FREEWHEEL_S * 1000) {
      this.following = false;
      this.state = 'lost';
      if (P.playing) {
        P.pause(); P.unfollow();
        ui.warn(`Timecode stopped: the song stands at ${clockOf(P.position, false)}, the look stays. It goes on when the timecode comes back.`, 8000);
      }
      return;
    }
    const s = quiet > GAP_MS ? 'free' : 'on';
    if (this.state !== s) this.state = s;
  }
  // Where the set or the song that's up starts on the timecode, asked (empty: the set at
  // 00:00:00:00, a song right after the one before it). An undo step.
  async askStart(which: 'set' | 'song') {
    const a = this.app, tl = a.show.timeline;
    if (!tl) { ui.toast('No song yet: put one on the Timeline', 3000); return; }
    const i = songIndex(a.show), songs = songsOf(a.show);
    const now = tcStarts(songs, a.show.setlist?.tc, this.rate)[i];
    const was = which === 'set' ? a.show.setlist?.tc ?? '' : tl.tc ?? '';
    const v = await ui.ask(which === 'set' ? 'Timecode: where the set starts' : `Timecode: where "${songName(tl, i)}" starts`, was, {
      label: 'HH:MM:SS:FF', ok: 'Set', empty: true,
      body: which === 'set' ? 'The first song starts there, each next one right after the one before (a song with its own start moves it and the ones after it). Empty: 00:00:00:00.'
        : `Empty: right after the song before it${Number.isFinite(now) ? ` (now ${tcText(now, this.rate)})` : ''}. Frames at the timecode's own rate.`,
      check: (t) => (!t.trim() || parseTc(t, 30) !== undefined ? '' : 'Like 01:00:00:00 (hours, minutes, seconds, frames)'),
    });
    if (v === null) return;
    const t = v.trim();
    a.checkpoint();
    if (which === 'set') {
      a.show.setlist ??= { before: [], after: [] };
      if (t) a.show.setlist.tc = t; else delete a.show.setlist.tc;
    } else if (t) tl.tc = t; else delete tl.tc;
    a.markDirty(0);
    ui.toast(t ? `Timecode ${t}: ${which === 'set' ? 'the set' : songName(tl, i)} starts there` : which === 'set' ? 'The set starts at 00:00:00:00' : `${songName(tl, i)} starts right after the song before it`, 3500);
  }
  // switched off: the song stays where it is, on its own clock
  off() {
    const P = this.app.timeline;
    if (this.following && P.followed) P.unfollow();
    this.following = false; this.state = ''; this.why = ''; this.shown = '';
  }
}
