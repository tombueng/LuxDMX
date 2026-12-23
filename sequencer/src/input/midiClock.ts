// MIDI clock from a keyboard, a drum machine or the DAW: 24 ticks a beat. The tempo is the steady
// pulse of the last beat's ticks (input/tempo.ts, the same estimator Tap and the microphone use: one
// late tick from a busy page doesn't pull it), and Start / every 24th tick after it is a beat, so
// chases and tempo effects step with the band's sequencer. Start is the song's first beat (bar
// one), Song Position Pointer and Continue go on from where the DAW is: the 1 stays the DAW's 1.
// Pure, to be tested.
import { steadyPulse } from './tempo';

export class MidiClock {
  private times: number[] = [];
  private ticks = -1;          // ticks since the song's start (-1: no Start or Song Position seen, no beat phase)
  private running = false;
  /** a tick at `t` ms; returns { bpm } once a beat's worth came, beat: true on a beat, and on a beat
   * whose place in the song is known, n: which (0 the first: the 1 of the song's first bar) */
  tick(t: number): { bpm?: number; beat: boolean; n?: number } {
    const last = this.times[this.times.length - 1];
    if (last !== undefined && (t - last > 250 || t <= last)) this.times = [];   // (a pause: under 10 BPM is no clock, a new run)
    this.times = [...this.times, t].slice(-25);
    let beat = false, n: number | undefined;
    if (this.running && this.ticks >= 0) { beat = this.ticks % 24 === 0; if (beat) n = this.ticks / 24; this.ticks++; }
    const at = n !== undefined ? { n } : {};
    if (this.times.length < 13) return { beat, ...at };
    const p = steadyPulse(this.times);
    if (!p) return { beat, ...at };
    return { bpm: Math.round(Math.max(20, Math.min(300, 60000 / (p.period * 24))) * 10) / 10, beat, ...at };
  }
  start() { this.ticks = 0; this.running = true; }      // the next tick is beat one
  stop() { this.running = false; }                      // (where it stopped is kept, for Continue)
  /** Continue: on from where it stopped, or from a Song Position sent meanwhile */
  continue() { if (this.ticks < 0) this.ticks = 0; this.running = true; }
  /** Song Position Pointer: `p16` sixteenths from the song's start (6 ticks each) */
  position(p16: number) { if (Number.isFinite(p16) && p16 >= 0) this.ticks = Math.round(p16) * 6; }
  /** the clock went quiet (unplugged, the DAW closed): nothing to follow */
  quiet(t: number) { const last = this.times[this.times.length - 1]; return last === undefined || t - last > 1000; }
}
