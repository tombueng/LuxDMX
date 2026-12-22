// MIDI clock from a keyboard, a drum machine or the DAW: 24 ticks a beat. The tempo is the steady
// pulse of the last beat's ticks (input/tempo.ts, the same estimator Tap and the microphone use: one
// late tick from a busy page doesn't pull it), and Start / every 24th tick after it is a beat, so
// chases and tempo effects step with the band's sequencer. Pure, to be tested.
import { steadyPulse } from './tempo';

export class MidiClock {
  private times: number[] = [];
  private ticks = -1;          // ticks since Start (-1: no Start seen, no beat phase)
  /** a tick at `t` ms; returns { bpm } once a beat's worth came, and beat: true on a beat */
  tick(t: number): { bpm?: number; beat: boolean } {
    const last = this.times[this.times.length - 1];
    if (last !== undefined && (t - last > 250 || t <= last)) this.times = [];   // (a pause: under 10 BPM is no clock, a new run)
    this.times = [...this.times, t].slice(-25);
    let beat = false;
    if (this.ticks >= 0) { beat = this.ticks % 24 === 0; this.ticks++; }
    if (this.times.length < 13) return { beat };
    const p = steadyPulse(this.times);
    if (!p) return { beat };
    return { bpm: Math.round(Math.max(20, Math.min(300, 60000 / (p.period * 24))) * 10) / 10, beat };
  }
  start() { this.ticks = 0; }                            // the next tick is beat one
  stop() { this.ticks = -1; }
  /** the clock went quiet (unplugged, the DAW closed): nothing to follow */
  quiet(t: number) { const last = this.times[this.times.length - 1]; return last === undefined || t - last > 1000; }
}
