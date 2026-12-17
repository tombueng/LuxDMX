// A look changed while the stage goes on with another one: its own small engine shows it in Program
// (the plan, the 3D stage, the panels), and nothing of it reaches a light until it's saved. The app
// keeps one (app.unseen); its engine never sends, and never fires a machine (it isn't armed).
import { Engine } from '../engine/engine';
import type { Cue, CueList, Show, Values } from '../model/types';

export interface Unseen {
  readonly engine: Engine;
  readonly list: string;
  readonly cue: string;
  // Program shows it: app.programmer holds the edit's changes, `aside` the ones on the stage. Any
  // other view (Live, a phone's tap): the other way round.
  shown: boolean;
  aside: Record<string, Values>;
}

export function openUnseen(show: () => Show, list: CueList, cue: Cue, bpm: number): Unseen {
  const engine = new Engine(show);
  engine.bpm = bpm; engine.sound = 1;
  engine.jumpQuiet(list.id, list.cues.findIndex((c) => c.id === cue.id), 0);
  return { engine, list: list.id, cue: cue.id, shown: false, aside: {} };
}
