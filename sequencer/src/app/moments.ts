// How the stage was before the last press on Live (a look, GO, Release, an effect, the masters): a
// wrong one is put right with one press, whatever it was. Not Ctrl+Z, which changes the show.
import type { Show, Values } from '../model/types';

export interface Moment {
  lists: { list: string; cue: string; exact: boolean; history: string[] }[];   // playing, in the order they were started
  fx: string[];                                             // effects running by hand
  programmer: Record<string, Values>;                       // what was set by hand on the stage
  gm: number;
  autoGo: number;
  blackout: boolean;
}
const KEEP = 12;
export class Moments {
  private all: Moment[] = [];
  push(m: Moment) {
    if (same(this.all[this.all.length - 1], m)) return;
    this.all.push(m);
    if (this.all.length > KEEP) this.all.shift();
  }
  // the last one that's different from how it is now (presses that changed nothing are skipped)
  pop(now: Moment): Moment | undefined {
    let m = this.all.pop();
    while (m && same(m, now)) m = this.all.pop();
    return m;
  }
  // the one pop would give, left where it is (what "Before" says on a staff page)
  peek(now: Moment): Moment | undefined {
    for (let i = this.all.length - 1; i >= 0; i--) if (!same(this.all[i], now)) return this.all[i];
    return undefined;
  }
  clear() { this.all = []; }
}
// (which lists and looks, not the order of their starting. The looks played before it count: they left lights on)
const key = (m: Moment) => JSON.stringify([m.lists.map((l) => `${l.list}/${l.history.join()}/${l.cue}`).sort(), [...m.fx].sort(), m.programmer, Math.round(m.gm * 100), m.autoGo, m.blackout]);
// the same but for the master
export const sameBut = (a: Moment, b: Moment) => key({ ...a, gm: 1 }) === key({ ...b, gm: 1 });
const same = (a: Moment | undefined, b: Moment) => !!a && key(a) === key(b);

// what it was, in a few words
export function momentSaid(show: Show, m: Moment): string {
  if (m.blackout) return 'blackout';
  const names = m.lists.map((l) => show.cueLists.find((x) => x.id === l.list)?.cues.find((c) => c.id === l.cue)?.name).filter(Boolean) as string[];
  const fx = m.fx.map((id) => show.effects.find((e) => e.id === id)?.name).filter(Boolean) as string[];
  const all = [...names.reverse(), ...fx];
  return all.length ? all.slice(0, 2).join(' and ') + (all.length > 2 ? ` and ${all.length - 2} more` : '') : 'nothing on';
}
