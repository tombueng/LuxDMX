// The show on a clock of its own, for rendering a video: its own engine, the timeline's items on
// that clock, nothing sent anywhere. The live show (the app's engine, the output thread, the boxes)
// never hears of it: a render can run while the show goes on. It starts from the look as it is
// (the lists playing, the effects on, the masters), then the timeline's state at the start point,
// as Play does: from the top, lists the song has no cue for yet keep what they have.
import { beatAt, bpmAt, playedAction, playedItems } from '../model/tempomap';
import { Engine } from '../engine/engine';
import { burstSecs, burstsAt, due, type BurstAttr, type Timeline, type TimelineAction } from '../model/timeline';
import type { Resolved, Show, Values } from '../model/types';

export interface ShowAtHost {
  readonly show: Show;                                           // a copy, as it was at the start
  burstValues(attr: BurstAttr): Record<string, Values>;          // what a burst on the timeline holds on
  // what the pictures draw from a frame (LED pixels as their port powers them)
  shown(stage: Record<string, Resolved>, frames: Map<number, Uint8Array>): Record<string, Resolved>;
}
export interface StartLook {
  lists: { id: string; index: number }[];   // the lists playing, in the order they were started
  fx: string[];                             // the effects on
  programmer?: Record<string, Values>;      // what's in the programmer (only when it's asked for)
  blackout: boolean;
  grandMaster: number;
  groupMasters: Record<string, number>;
}
export interface Moment { stage: Record<string, Resolved>; drawn: Record<string, Resolved>; beats: number }

export class ShowAt {
  readonly engine: Engine;
  private t: number;
  private last: number;
  private holds = new Map<string, { until: number; values: Record<string, Values> }>();
  constructor(private host: ShowAtHost, start: StartLook, from: number, private tl?: Timeline, top = false) {
    this.t = from;
    const e = (this.engine = new Engine(() => host.show, () => this.t));
    e.grandMaster = start.grandMaster; e.groupMasters = { ...start.groupMasters }; e.blackout = start.blackout;
    e.programmer = start.programmer ?? {};
    e.sound = 1;                                                    // (sound effects at full, as when nothing's listening)
    for (const l of start.lists) if (host.show.cueLists.some((x) => x.id === l.id)) e.jumpQuiet(l.id, l.index, 0, false);
    for (const id of start.fx) if (host.show.effects.some((x) => x.id === id)) e.startEffect(id);
    if (tl) {
      // (the song's tempo where it starts: a song can change tempo at a part, R33-7)
      const bpm = bpmAt(tl, from) ?? host.show.settings.bpm;
      e.bpm = bpm;
      e.locate(from, { items: playedItems(tl), soft: top, beat: beatAt(tl, from) ?? (from - (tl.offset ?? 0)) * bpm / 60 });
      for (const b of burstsAt(tl.items, from)) this.hold(b.attr, b.left);
    }
    // (a moment placed right at the start happens too)
    this.last = from - 1e-3;
  }
  get now() { return this.t; }
  // the show at t (seconds on the song's clock; never back in time)
  step(t: number): Moment {
    t = Math.max(t, this.t);
    this.t = t;
    const tl = this.tl;
    if (tl) {
      for (const i of due(tl.items, this.last, t)) this.act(playedAction(tl, i));
      const bpm = bpmAt(tl, t);
      if (bpm) { this.engine.bpm = bpm; this.engine.syncBeats(beatAt(tl, t)!); }
    }
    this.last = t;
    // bursts (fog, confetti, a blinder hit): on top while they last, as the live show holds them
    const live: Record<string, Values> = {};
    for (const [id, h] of this.holds) {
      if (t >= h.until) { this.holds.delete(id); continue; }
      for (const [f, v] of Object.entries(h.values)) live[f] = { ...live[f], ...v };
    }
    this.engine.live = live;
    const { frames, stage } = this.engine.tick();
    return { stage, drawn: this.host.shown(stage, frames), beats: this.engine.beatCount };
  }
  // what a timeline item does (the app's doTimeline, on this engine)
  private act(a: TimelineAction) {
    if (a.do === 'effect') { if (a.on) this.engine.startEffect(a.effect, 0); else this.engine.stopEffect(a.effect, 0.1); return; }
    if (a.do === 'burst') { this.hold(a.attr, burstSecs(a.seconds)); return; }
    this.engine.act(a);
  }
  private hold(attr: BurstAttr, secs: number) {
    const values = this.host.burstValues(attr);
    if (Object.keys(values).length) this.holds.set(`tl:${attr}`, { until: this.t + secs, values });
  }
}
