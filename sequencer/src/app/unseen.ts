// A look changed while the stage goes on with another one: its own small engine shows it in Program
// (the plan, the 3D stage, the panels), and nothing of it reaches a light until it's saved. The app
// keeps one (app.unseen); its engine never sends, and never fires a machine (it isn't armed).
// A new look is built the same way (`fresh`): the engine starts dark, nothing plays in it, and Save
// (or Record) adds it to the list as a new cue. The stage only gets it when somebody fires it.
import { Engine } from '../engine/engine';
import type { Cue, CueList, Show, Values } from '../model/types';
import { engineNow } from './clock';

export interface Unseen {
  readonly engine: Engine;
  readonly list: string;
  readonly cue: string;          // '' for a new look
  readonly fresh?: boolean;      // a new look from dark, not a cue of the list
  // Program shows it: app.programmer holds the edit's changes, `aside` the ones on the stage. Any
  // other view (Live, a phone's tap): the other way round.
  shown: boolean;
  aside: Record<string, Values>;
}

export function openUnseen(show: () => Show, list: CueList, cue: Cue, bpm: number): Unseen {
  const engine = new Engine(show, engineNow);
  engine.bpm = bpm; engine.sound = 1;
  engine.jumpQuiet(list.id, list.cues.findIndex((c) => c.id === cue.id), 0);
  return { engine, list: list.id, cue: cue.id, shown: false, aside: {} };
}
// A new look off stage: nothing plays in its engine, every light starts dark (from scratch, the same
// whatever is on stage right now). `list`: where it goes when it's saved ('' the open one then).
export function openFresh(show: () => Show, list: string, bpm: number): Unseen {
  const engine = new Engine(show, engineNow);
  engine.bpm = bpm; engine.sound = 1;
  return { engine, list, cue: '', fresh: true, shown: false, aside: {} };
}
