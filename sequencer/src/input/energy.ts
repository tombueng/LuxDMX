// What the music is doing, beat by beat: the kick running (a groove), gone (a breakdown), gone and
// the rest getting louder (a build), back after a breakdown (the drop). From what the beat follower
// already hears: the kicks on its grid and the loudness, averaged over each beat. A DJ set is mostly
// four-on-the-floor, so "is there a kick" says more than any loudness curve: the loudness only tells
// a build from a breakdown.
//
// Nothing here changes a light by itself: Auto GO looks at `section` when it decides, and the drop
// is an event it may act on (app.svelte.ts). Pure (beats in, sections out), tested with built tracks.

/** one beat of the music, as heard (on the follower's grid) */
export interface BeatInfo {
  k: number;           // the beat's number, counted on from the first one heard
  t: number;           // its time on the grid (audio seconds)
  kick: boolean;       // a kick landed on it
  strength: number;    // how much it stood out (0: none)
  onsets: number;      // onsets in it (on the grid or not: a snare roll, hats)
  bass: number;        // the bass's loudness, the beat's mean
  loud: number;        // all of it (RMS), the beat's mean
}
export type Section = 'none' | 'groove' | 'breakdown' | 'build' | 'drop';

const GONE = 4;          // beats without a kick: a breakdown
const LONG = 8;          // a breakdown this long (or longer) ends in a drop when the kick comes back
const DROP = 32;         // beats a drop counts as one (then it's the groove again)

export class EnergyTracker {
  section: Section = 'none';
  /** the beat the section started on */
  since = 0;
  /** 0..1: how loud the last bar was against the loudest stretch of the set so far */
  energy = 0;
  private beats: BeatInfo[] = [];
  private noKick = 0;
  private kicks = 0;
  private gapFrom = -1;              // the first beat without a kick, while there's none
  private gapLow = Infinity;         // the quietest bar in it
  private top = 0;                   // the loudest 16 beats so far (slowly forgotten)
  private kickStrength: number[] = [];
  /** a section changed: `at` is the beat it started on (a breakdown: its first beat without a kick) */
  onChange: (s: Section, at: number) => void = () => {};

  /**
   * A kick on the grid, as soon as it's heard (not half a beat later when its beat is summed up):
   * the drop is acted on on the drop. Returns true when this kick is the drop.
   */
  kick(k: number, strength: number): boolean {
    if (this.section !== 'breakdown' && this.section !== 'build') return false;
    // (a pad's stab on a beat isn't the kick back: as strong as the kicks were, nearly)
    const ks = [...this.kickStrength].sort((a, b) => a - b), typical = ks.length ? ks[ks.length >> 1] : 0;
    if (typical && strength < 0.5 * typical) return false;
    const long = k - this.gapFrom >= LONG;
    this.set(long ? 'drop' : 'groove', k);
    this.noKick = 0; this.gapFrom = -1;
    return long;
  }

  /** a beat summed up (half a beat after it) */
  beat(b: BeatInfo) {
    this.beats.push(b);
    if (this.beats.length > 64) this.beats.shift();
    if (b.kick) { this.kickStrength.push(b.strength); if (this.kickStrength.length > 32) this.kickStrength.shift(); }
    const last = (n: number) => this.beats.slice(-n);
    const mean = (xs: BeatInfo[]) => (xs.length ? xs.reduce((s, x) => s + x.loud, 0) / xs.length : 0);
    // how loud: the last bar against the loudest 16 beats there were (forgotten over a few minutes)
    const m16 = mean(last(16));
    this.top = Math.max(this.top * 0.998, m16);
    this.energy = this.top > 0 ? Math.min(1, mean(last(4)) / this.top) : 0;

    // (a weak hit in a breakdown that kick() didn't take as the kick back: the gap goes on)
    if (b.kick && this.section !== 'breakdown' && this.section !== 'build') {
      this.kicks++;
      if (this.noKick) this.noKick = 0;
      if (this.section === 'none' && this.kicks >= 4 && last(4).every((x) => x.kick)) this.set('groove', b.k - 3);
      if (this.section === 'drop' && b.k - this.since >= DROP) this.set('groove', b.k);
      return;
    }
    this.noKick++;
    if (this.noKick === 1) { this.gapFrom = b.k; this.gapLow = Infinity; }
    if (this.section === 'none') return;
    if (this.noKick >= GONE && (this.section === 'groove' || this.section === 'drop')) this.set('breakdown', this.gapFrom);
    if (this.section !== 'breakdown' && this.section !== 'build') return;
    // breakdown or build: the bar's loudness against the quietest bar of the gap, and the one before
    const m4 = mean(last(4)), prev = mean(this.beats.slice(-8, -4));
    if (this.noKick >= 4) this.gapLow = Math.min(this.gapLow, m4);
    const rising = this.noKick >= 8 && m4 > 1.12 * prev && m4 > 1.5 * this.gapLow;
    if (this.section === 'breakdown' && rising) this.set('build', b.k);
    // (it went quiet again: a second breakdown, not a build)
    else if (this.section === 'build' && m4 < 0.8 * prev && m4 < 1.2 * this.gapLow) this.set('breakdown', b.k);
  }

  /** the input went silent: nothing to say until the music's back */
  silence() { this.set('none', this.beats[this.beats.length - 1]?.k ?? 0); this.beats = []; this.noKick = 0; this.kicks = 0; this.gapFrom = -1; }
  reset() { this.silence(); this.top = 0; this.energy = 0; this.kickStrength = []; }

  private set(s: Section, at: number) {
    if (s === this.section) return;
    this.section = s; this.since = at;
    this.onChange(s, at);
  }
}
