// Where the 1 is, guessed from the music: dance music changes on the one, and on the first beat of a
// phrase most of all. The kick coming back after a breakdown (the drop) is the strongest clue there
// is; the kick stopping (a breakdown's first beat) and the music starting after silence are good
// ones; which of the four beats is louder (an accent, a bass note or a crash on the one) is a weak
// one that only counts over many bars. Each clue votes for one of the four places in the bar; the
// votes fade over a few minutes, so the next track can say otherwise.
//
// The DJ's own "this is the 1" and a MIDI clock's Start always win over this (app.svelte.ts).
// Pure, tested with built tracks.
import type { BeatInfo } from './energy';

export type OneWhy = 'drop' | 'breakdown' | 'start' | 'accent';
export interface OneGuess { k: number; sure: number; why: OneWhy; phrase: boolean }

const WEIGHT: Record<OneWhy, number> = { drop: 3, breakdown: 2, start: 1.5, accent: 0.4 };
const FADE = 0.995;        // per beat: a vote counts half after about 140 beats

export class DownbeatGuess {
  private votes = [0, 0, 0, 0];
  private strong: BeatInfo[] = [];      // the last kicks, for the accent
  private best = -1;

  /** how sure (0..1) the bar starts on beats with k % 4 === phase */
  sureOf(phase: number) {
    const total = this.votes.reduce((a, b) => a + b, 0);
    if (total <= 0) return 0;
    const top = this.votes[phase], second = Math.max(...this.votes.filter((_, i) => i !== phase));
    return Math.max(0, Math.min(1, ((top - second) / total) * Math.min(1, top / 2)));
  }
  get phase() { return this.best; }

  /** a clue: beat `k` is a 1. Returns the guess when it's one worth taking */
  clue(k: number, why: OneWhy): OneGuess | null {
    this.votes[((k % 4) + 4) % 4] += WEIGHT[why];
    return this.decide(k, why);
  }

  /** each beat summed up: votes fade, the accent is weighed every bar */
  beat(b: BeatInfo): OneGuess | null {
    for (let i = 0; i < 4; i++) this.votes[i] *= FADE;
    if (b.kick) { this.strong.push(b); if (this.strong.length > 64) this.strong.shift(); }
    if (((b.k % 4) + 4) % 4 !== 3 || this.strong.length < 32) return null;
    // the mean strength and bass at each place in the bar, over the last kicks
    const s = [0, 0, 0, 0], n = [0, 0, 0, 0];
    for (const x of this.strong) { const p = ((x.k % 4) + 4) % 4; s[p] += x.strength + 4 * x.bass; n[p]++; }
    if (n.some((c) => c < 6)) return null;
    const m = s.map((v, i) => v / n[i]), order = [0, 1, 2, 3].sort((a, b) => m[b] - m[a]);
    if (m[order[0]] < 1.12 * m[order[1]]) return null;          // all four alike: no accent to go by
    const one = b.k - 3 + ((order[0] - ((b.k - 3) % 4) + 8) % 4);
    this.votes[order[0]] += WEIGHT.accent;
    return this.decide(one, 'accent');
  }

  private decide(k: number, why: OneWhy): OneGuess | null {
    const p = ((k % 4) + 4) % 4, sure = this.sureOf(p);
    if (this.votes[p] <= Math.max(...this.votes.filter((_, i) => i !== p))) return null;   // the clue lost to what came before (or only drew)
    this.best = p;
    // (a drop or a breakdown is where a phrase starts: always said, so phrases count from it; an
    // accent only once it's sure, and only when it says something new)
    if (why !== 'accent') { this.said = p; return { k, sure, why, phrase: true }; }
    if (p === this.said || sure < 0.3) return null;
    this.said = p;
    return { k, sure, why, phrase: false };
  }
  private said = -1;
  reset() { this.votes = [0, 0, 0, 0]; this.strong = []; this.best = -1; this.said = -1; }
}
