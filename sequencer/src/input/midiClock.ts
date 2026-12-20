// MIDI clock from a keyboard, a drum machine or the DAW: 24 ticks a beat. The tempo is the mean of
// the last beat's gaps near their middle (one late tick from a busy page doesn't pull it), and Start / every 24th tick
// after it is a beat, so chases and tempo effects step with the band's sequencer. Pure, to be tested.
export class MidiClock {
  private gaps: number[] = [];
  private last = -1;
  private ticks = -1;          // ticks since Start (-1: no Start seen, no beat phase)
  /** a tick at `t` ms; returns { bpm } once a beat's worth came, and beat: true on a beat */
  tick(t: number): { bpm?: number; beat: boolean } {
    if (this.last >= 0) {
      const g = t - this.last;
      if (g > 250 || g <= 0) this.gaps = [];            // (a pause: under 10 BPM is no clock, a new run)
      else this.gaps = [...this.gaps, g].slice(-24);
    }
    this.last = t;
    let beat = false;
    if (this.ticks >= 0) { beat = this.ticks % 24 === 0; this.ticks++; }
    if (this.gaps.length < 12) return { beat };
    const mid = [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 1];
    const good = this.gaps.filter((g) => g > mid / 1.5 && g < mid * 1.5), d = good.reduce((a, b) => a + b, 0) / good.length;
    return { bpm: Math.round(Math.max(20, Math.min(300, 60000 / (d * 24))) * 10) / 10, beat };
  }
  start() { this.ticks = 0; }                            // the next tick is beat one
  stop() { this.ticks = -1; }
  /** the clock went quiet (unplugged, the DAW closed): nothing to follow */
  quiet(t: number) { return this.last < 0 || t - this.last > 1000; }
}
