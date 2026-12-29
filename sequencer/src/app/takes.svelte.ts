// Rec presses (R21-13, round 49): what a busker does while it records lands on the timeline, at the
// moment it was done. A take runs from the first press of a play of the song (or from Live's Record
// with no song: the take then runs on the app's clock and the timeline grows with it, R49-1) until the
// song stops, Rec is switched off or another show opens.
//
// Every press goes through here (press, hold, fader, tempo), from the app's own entry points: a look
// (tile, key, pad, Ctrl+K, the command line, GO, Back), Blackout from anywhere, the flashes, Strobe,
// Blinder and Drop, effects on and off (one a look runs too), Release all, Stop effects, Tap and The 1,
// and every fader (looked at once a frame, so a fader moved from the console, a MIDI controller or a
// phone counts the same), thinned to a few values a second.
//
// While a take runs its presses are kept here, not in the show (R49-6): a press costs the same at the
// 3000th as at the first (no whole show made into text, no undo step folded per press). The Timeline
// shows them meanwhile. They go into the show as one undo step when the take ends; until then they're
// in the browser's storage about once a second (TAKE), so a reload or a crash keeps them (R49-7).
import { ui } from '../ui/ui.svelte';
import { untrack } from 'svelte';
import { burstSecs, songIndex, spanOf, type FaderKey, type TimelineAction, type TimelineItem } from '../model/timeline';
import { newId } from './ids';
import { TAKE } from '../store/kept';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

export const THIN_S = 0.2;              // a fader's values at most this often (and its last one)
const SAVE_MS = 1000;                   // the take into the browser's storage at most this often
const GROW_S = 120;                     // a take on the app's clock: the timeline this far ahead of it

const DEFAULT: Record<string, number> = { grand: 1, fxSpeed: 1, fxSize: 1 };

export class Takes {
  // Rec presses on (the Timeline's button, R, Live's Record)
  armed = $state(false);
  // the take's presses not in the show yet; `n` counts every change (the Timeline and the chip read it)
  items: TimelineItem[] = [];
  n = $state(0);
  free = $state(false);                 // this take runs on the app's clock (no song): the timeline grows with it
  from = $state(0);                     // song time the take started at
  private run = -1;                     // the play of the song (its runs) the take is of; -1: none open
  private open = new Map<string, { id: string; t: number }>();      // a bar or a moment held: its item, its start
  private seen = new Map<string, number>();                         // each fader as last recorded (or put there by the timeline)
  private pend = new Map<string, { v: number; t: number; fade?: number }>();   // a fader's newest value, waiting for THIN_S
  private lastAt = new Map<string, number>();                       // when each fader was last recorded
  private saveAt = 0;
  private grewAt = -1;
  private dirty = false;
  private durWas = 0;                   // the timeline's length before a take on the app's clock
  private step = { depth: -1, snap: '' };   // the undo step the last take went into (a bar let go after it folds in)
  constructor(private app: App) {}

  get on() { return this.run >= 0; }
  get count() { void this.n; return this.items.length; }

  // What a take can't play back (a colour tapped over the looks, the haze switched on or off): said
  // once a take, as it's pressed
  private told = new Set<string>();
  notRecorded(what: string) {
    if (this.timeAt() === undefined || this.told.has(what)) return;
    this.told.add(what);
    ui.toast(`${what} isn't recorded on the take (the looks, flashes, faders and tempo are)`, 3500);
  }

  // ---- arming
  arm(on: boolean) {
    if (on === this.armed) return;
    if (!on) this.end();
    this.armed = on;
  }

  // The song time a press at `at` (performance.now() ms, the event's own) lands at: never past what
  // the song's clock has played (rounded down to the ms: rounded up, the next frame played it once
  // more, a second jump onto the look that skipped its fade, R49-5). Undefined when nothing records.
  timeAt(at?: number): number | undefined {
    const T = this.app.timeline;
    if (!this.armed || !T.playing || !this.app.show.timeline) return undefined;
    return Math.max(T.start, Math.floor(T.timeAt(at ?? performance.now()) * 1000) / 1000);
  }

  // A take begins with the first press of a play of the song (or Live's Record): what the stage
  // depends on that a press doesn't say is written at its start, so its replay starts from there
  // (R49-4): the faders that aren't at their default, the show's tempo and beat; Live's Record with no
  // song (`fresh`: nothing on the timeline put the stage there) also the looks and effects already on,
  // and Blackout.
  private begin(t: number, fresh = false) {
    const app = this.app, T = app.timeline, tl = app.show.timeline!;
    if (this.on) this.commit();
    this.run = T.runs;
    this.free = !tl.audio && !tl.demo;
    this.from = t;
    this.durWas = tl.items.length ? this.grewFrom ?? tl.duration : 0;
    this.grewFrom = null;
    this.items = []; this.open.clear(); this.pend.clear(); this.lastAt.clear(); this.told.clear();
    this.seen = this.faders();
    for (const [k, v] of this.seen) if (Math.abs(v - (DEFAULT[k] ?? 1)) > 0.004) this.push(this.faderLane(k), this.faderAction(k, v), t);
    if (app.tempoSource === 'show') this.push('tempo', this.tempoNow(), t);
    if (fresh) {
      const lists = app.show.cueLists.map((l) => ({ l, s: app.engine.status(l.id) })).filter(({ s }) => s.running && !s.releasing && !s.flashing && s.cue).sort((a, b) => a.s.stamp - b.s.stamp);
      for (const { l, s } of lists) this.push(`list:${l.id}`, { do: 'goto', list: l.id, cue: s.cue!, fade: 0 }, t);
      const held = new Set(app.engine.heldEffects());
      for (const id of app.engine.liveEffects()) if (!held.has(id)) this.openBar(`fx:${id}`, 'fx', { do: 'effect', effect: id, on: true }, t);
      if (app.blackout) this.push('special', { do: 'blackout', on: true }, t);
    }
    this.save(true);
  }
  // Live's Record with no song (R49-1): the song-less timeline's clock starts now, after what's on
  // it already, and nothing on it is put on stage (arming changes nothing that goes out)
  startFree(): boolean {
    const app = this.app, T = app.timeline, tl = T.ensure();
    if (tl.audio || tl.demo) return false;
    if (T.playing) { this.armed = true; return true; }
    app.checkpoint();                   // (what was before, a step of its own: the take and its timeline are one)
    // (an empty timeline: the show's own tempo, so Tap and The 1 work and are recorded)
    if (!tl.items.length) { delete tl.bpm; delete tl.offset; delete tl.sections; }
    const after = Math.max(0, ...tl.items.map((i) => i.at + (i.len ?? 0)));
    const from = tl.items.length ? Math.ceil(after + 1) : 0;
    if (tl.duration < from + GROW_S) tl.duration = from + GROW_S;
    this.armed = true;
    T.playFree(from);
    const t = this.timeAt();
    if (t !== undefined) this.begin(t, true);
    return true;
  }

  // ---- a press
  private faderLane(k: string) { return k.startsWith('list:') ? k : 'faders'; }
  private faderAction(k: string, v: number, fade?: number): TimelineAction {
    if (k.startsWith('list:')) return { do: 'master', list: k.slice(5), level: Math.round(v * 1000) / 1000 };
    return { do: 'fader', fader: k as FaderKey, v: Math.round(v * 1000) / 1000, ...(fade ? { fade: Math.round(fade * 100) / 100 } : {}) };
  }
  private tempoNow(): TimelineAction {
    const e = this.app.engine;
    return { do: 'tempo', bpm: Math.round(e.bpm * 100) / 100, beat: Math.round(e.beatTarget * 1000) / 1000, one: e.downbeat };
  }
  // the take's item for this press (the same thing at the same moment twice, a key's echo: once)
  private push(lane: string, a: TimelineAction, t: number, len?: number): TimelineItem {
    const its = this.items, txt = JSON.stringify(a);
    for (let k = its.length - 1; k >= 0 && k >= its.length - 24; k--) {
      const x = its[k];
      if (x.lane === lane && Math.abs(x.at - t) < 0.05 && JSON.stringify(x.do) === txt) return x;
    }
    const it: TimelineItem = { id: newId('t'), at: t, lane, do: a, ...(len !== undefined ? { len } : {}) };
    its.push(it);
    this.changed();
    return it;
  }
  private changed() { this.dirty = true; untrack(() => this.n++); }
  // is a take going (a press now would land), starting one if this is its first press
  private at(at?: number): number | undefined {
    const t = this.timeAt(at);
    if (t === undefined) return undefined;
    if (this.run !== this.app.timeline.runs) this.begin(t);
    return t;
  }
  // a press that is one thing at one moment (a look, Blackout, Release all)
  press(lane: string, a: TimelineAction, at?: number) {
    const t = this.at(at);
    if (t !== undefined) this.push(lane, a, t);
  }
  private openBar(key: string, lane: string, a: TimelineAction, t: number) {
    const it = this.push(lane, a, t, a.do === 'effect' ? 0.5 : undefined);
    this.open.set(key, { id: it.id, t });
  }
  // something held (a flash, a Blinder, an effect switched on): it starts at the press and ends
  // where it's let go, whatever lets it go (its key, Release all, Stop effects, a cue, the take's end)
  hold(key: string, down: boolean, lane: string, a: TimelineAction, at?: number) {
    if (down) {
      if (this.open.has(key)) return;
      const t = this.at(at);
      if (t !== undefined) this.openBar(key, lane, a, t);
      return;
    }
    this.close(key, at);
  }
  // let go of what's held at `at` (its bar's length, its moment's seconds)
  close(key: string, at?: number) {
    const o = this.open.get(key);
    if (!o) return;
    this.open.delete(key);
    const T = this.app.timeline;
    const t = T.playing ? T.timeAt(at ?? performance.now()) : T.position, held = Math.max(0.1, Math.round((t - o.t) * 1000) / 1000);
    const set = (it: TimelineItem) => { const a = it.do; if (a.do === 'burst' || a.do === 'flash') it.do = { ...a, seconds: burstSecs(held) }; else it.len = Math.max(0.5, held); };
    const mine = this.items.find((x) => x.id === o.id);
    if (mine) { set(mine); this.changed(); return; }
    // (let go after the take went into the show: the bar there, folded into the take's undo step
    // while nothing else changed since)
    const tl = this.app.show.timeline, it = tl?.items.find((x) => x.id === o.id);
    if (!it || !tl) return;
    this.app.takeEdit(() => { set(it); tl.items = [...tl.items]; }, this.step);
  }
  // every effect bar whose effect isn't on any more ends now (R49-3: Release all, Stop effects, a cue
  // that stops it, Ready for the next performance)
  closeStopped(at?: number) {
    if (!this.open.size) return;
    const live = new Set(this.app.engine.liveEffects());
    for (const k of [...this.open.keys()]) if (k.startsWith('fx:') && !live.has(k.slice(3))) this.close(k, at);
  }
  closeAll(at?: number) { for (const k of [...this.open.keys()]) this.close(k, at); }
  isOpen(key: string) { return this.open.has(key); }

  // ---- faders and the tempo
  // every fader as it is now: the grand master, FX speed and size, the haze, each group's master,
  // each list's (a list that isn't on: its level for when it comes)
  private faders(): Map<string, number> {
    const app = this.app, m = new Map<string, number>();
    m.set('grand', app.gmFade ? app.gmFade.to : app.grandMaster);
    m.set('fxSpeed', app.fxSpeed); m.set('fxSize', app.fxSize);
    for (const [g, v] of Object.entries(app.groupMasters)) m.set(`group:${g}`, v);
    for (const l of app.show.cueLists) { const s = app.engine.status(l.id); if (s.running && !s.releasing) m.set(`list:${l.id}`, s.master); }
    return m;
  }
  // the timeline put them where they are (a fader moment played, a jump): no press
  rebase() { if (this.on) this.seen = this.faders(); }
  // the grand master's Fade out: one moment with its seconds, not the ramp
  fadeOut(to: number, seconds: number) {
    const t = this.at();
    if (t === undefined) return;
    this.pend.delete('grand');
    this.push('faders', this.faderAction('grand', to, seconds), t);
    this.seen.set('grand', to); this.lastAt.set('grand', t);
  }
  // the show's tempo changed by a hand (Tap, The 1, the Tempo fader, the phone's Tap): its tempo, beat
  // and 1 now (only while the show's own tempo is the one that counts: a song's, the music's or a
  // clock's isn't the hands')
  tempo() {
    if (this.app.tempoSource !== 'show') return;
    const t = this.at();
    if (t === undefined) return;
    const was = this.lastAt.get('tempo');
    if (was !== undefined && t - was < THIN_S) { this.pend.set('tempo', { v: 0, t }); return; }
    this.pend.delete('tempo');
    this.push('tempo', this.tempoNow(), t); this.lastAt.set('tempo', t);
  }
  // Once a frame while a take runs: each fader moved by a hand since (thinned: at most every THIN_S,
  // its last value always), the bars whose effect stopped, and a take on the app's clock keeps the
  // timeline ahead of itself
  frame() {
    // (armed on a song-less timeline that plays, nothing pressed yet: it doesn't end at its end
    // either, the first press may come late; given back when no take came of it)
    if (!this.on) {
      const T = this.app.timeline, tl = this.app.show.timeline;
      if (this.armed && T.playing && tl && !tl.audio && !tl.demo && tl.duration < T.position + GROW_S / 2) {
        this.grewFrom ??= tl.duration;
        tl.duration = Math.ceil(T.position + GROW_S);
      }
      return;
    }
    const app = this.app, T = app.timeline, tl = app.show.timeline;
    if (!T.playing || !tl || T.runs !== this.run) return;
    const t = this.timeAt();
    if (t === undefined) return;
    const now = this.faders();
    for (const [k, v] of now) {
      if (k === 'grand' && app.gmFade) { this.seen.set(k, v); continue; }
      const was = this.seen.get(k) ?? (k.startsWith('list:') ? 1 : DEFAULT[k] ?? 1);
      if (Math.abs(v - was) > 0.004) { this.pend.set(k, { v, t }); this.seen.set(k, v); }
    }
    for (const [k, p] of this.pend) {
      const last = this.lastAt.get(k);
      if (last !== undefined && t - last < THIN_S) continue;
      this.pend.delete(k);
      this.lastAt.set(k, p.t);
      if (k === 'tempo') this.push('tempo', this.tempoNow(), p.t);
      else this.push(this.faderLane(k), this.faderAction(k, p.v), p.t);
    }
    this.closeStopped();
    // (an effect bar still on grows on the track as it runs)
    if (this.open.size && t - this.grewAt > 0.25) {
      this.grewAt = t;
      for (const [k, o] of this.open) if (k.startsWith('fx:')) { const it = this.items.find((x) => x.id === o.id); if (it) it.len = Math.max(0.5, Math.round((t - o.t) * 1000) / 1000); }
      this.changed();
    }
    if (this.free && tl.duration < t + GROW_S / 2) tl.duration = Math.ceil(t + GROW_S);
    if (this.dirty && performance.now() - this.saveAt > SAVE_MS) this.save();
  }

  // ---- the take into the show
  // One undo step (one Ctrl+Z takes the take back), whatever ended it: the song stopped or ran out,
  // Rec off, Ctrl+Z, another show. What's still held ends here. A take on the app's clock leaves the
  // timeline as long as it ran.
  // (grown while armed with no take: back to what it was)
  private grewFrom: number | null = null;
  private giveBack() {
    const tl = this.app.show.timeline;
    if (this.grewFrom !== null && tl && !this.on) tl.duration = Math.max(this.grewFrom, Math.ceil(Math.max(0, ...tl.items.map((i) => i.at + (i.len ?? 0)))));
    this.grewFrom = null;
  }
  commit() {
    if (!this.on) { this.giveBack(); return; }
    const app = this.app, T = app.timeline, tl = app.show.timeline;
    const endT = T.playing && T.runs === this.run ? T.timeAt(performance.now()) : T.position;
    this.flushPend();
    this.closeAll();
    const its = this.items, free = this.free;
    this.lastN = its.length;
    this.run = -1; this.items = []; this.open.clear(); this.pend.clear();
    this.changed();
    TAKE.set(null); this.dirty = false;
    if (!tl || (!its.length && !free)) return;
    if (!free) app.checkpoint();        // (what changed before it, a step of its own; a free take's start is part of it)
    if (its.length) tl.items = [...tl.items, ...its];
    if (free) {
      const last = Math.max(endT, ...its.map((i) => i.at + (i.len ?? 0)));
      tl.duration = Math.max(this.durWas, Math.ceil(last + 1));
    }
    app.checkpoint();
    this.step = { depth: app.history.undoDepth, snap: app.lastSnap };
  }
  private flushPend() {
    for (const [k, p] of this.pend) {
      if (k === 'tempo') this.push('tempo', this.tempoNow(), p.t);
      else this.push(this.faderLane(k), this.faderAction(k, p.v), p.t);
    }
    this.pend.clear();
  }
  // the song stopped: the take goes in (Rec stays armed for the next play); it ran out: Rec goes off
  // too, said (nothing could land any more, R49-7)
  private lastN = 0;                    // presses in the last take that went in
  songStopped(ended: boolean) {
    const free = this.free;
    this.commit();
    if (ended && this.armed && !free) {
      this.armed = false;
      const n = this.lastN;
      ui.toast(n ? `The song ended: Rec presses is off, ${n} press${n === 1 ? '' : 'es'} on it` : 'The song ended: Rec presses is off', 5000);
    }
  }
  // Stop recording (the chip, R, Live's Record again): the take goes in; one on the app's clock stops
  // its clock there too
  end() {
    const free = this.free && this.on, T = this.app.timeline;
    this.commit();
    this.armed = false;
    if (free && T.playing) T.pause();
  }

  // ---- kept over a reload (R49-7)
  private save(now = false) {
    if (!now && !this.dirty) return;
    this.saveAt = performance.now(); this.dirty = false;
    const app = this.app;
    if (!this.on) return;
    const T = app.timeline;
    TAKE.set({ show: app.showId, song: songIndex(app.show), free: this.free, to: Math.round(T.position * 1000) / 1000, items: $state.snapshot(this.items) as unknown[] });
  }
  // the tab going away: what's waiting is written now
  saveNow() { if (this.on && this.dirty) this.save(true); }
  // A take left in the browser's storage by a reload or a crash mid-take: its presses go on the song
  // they were made on (one undo step), said. Nothing records after a reload until Rec is pressed again.
  recoveredFree = false;                // the take found after a reload ran on the app's clock
  recover(): number {
    const k = TAKE.get();
    if (!k) return 0;
    const app = this.app, tl = app.show.timeline;
    if (k.show !== app.showId) return 0;
    TAKE.set(null);
    if (!tl || songIndex(app.show) !== k.song) { ui.warn('A take of Rec presses from before the reload belongs to another song of the set: it was left out.', 8000); return 0; }
    const have = new Set(tl.items.map((i) => i.id));
    const its = (k.items as TimelineItem[]).filter((i) => i && typeof i.id === 'string' && Number.isFinite(i.at) && !have.has(i.id));
    if (!its.length) return 0;
    app.checkpoint();
    tl.items = [...tl.items, ...its];
    if (k.free) tl.duration = Math.max(tl.duration, Math.ceil(Math.max(k.to, ...its.map((i) => i.at + (i.len ?? 0))) + 1));
    else tl.duration = Math.max(tl.duration, spanOf(tl).to);
    app.checkpoint();
    this.recoveredFree = k.free;
    ui.warn(`Rec presses stopped with the reload: the ${its.length} press${its.length === 1 ? '' : 'es'} recorded before it ${its.length === 1 ? 'is' : 'are'} on the timeline. Press Record to go on.`, 9000);
    return its.length;
  }
}
