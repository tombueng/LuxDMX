// MIDI clock from a keyboard, a drum machine or the DAW: 24 ticks a beat. The tempo is the steady
// pulse of the last beat's ticks (input/tempo.ts, the same estimator Tap and the microphone use: one
// late tick from a busy page doesn't pull it), and Start / every 24th tick after it is a beat, so
// chases and tempo effects step with the band's sequencer. Start is the song's first beat (bar
// one), Song Position Pointer and Continue go on from where the DAW is: the 1 stays the DAW's 1.
// A clock with no Start (DJ software's clock just running, R35-3): every 24th tick from the first
// one of the run is a beat, so the beat stays on the clock's grid; which of the ticks is the beat
// nobody knows, so The 1 or a tap says it (phase()): the tick nearest the press becomes the beat
// (and with The 1 the 1 of a bar), every 24th from there.
// Pure, to be tested.
import { steadyPulse } from './tempo';

export class MidiClock {
  private times: number[] = [];
  private ticks = -1;          // ticks since the song's start (-1: no Start or Song Position seen, no beat phase)
  private running = false;
  private free = -1;           // no Start: ticks since this run's first one (-1: none yet)
  private base = 0;            // ... and the one that's a beat (with `one`, the 1 of a bar)
  private one = false;         // the 1 said by a press (The 1): beats come with their number
  /** a tick at `t` ms; returns { bpm } once a beat's worth came, beat: true on a beat, and on a beat
   * whose place in the song is known, n: which (0 the first: the 1 of the song's first bar);
   * `free`: a beat counted with no Start (its n, when there is one, is from The 1) */
  tick(t: number): { bpm?: number; beat: boolean; n?: number; free?: true } {
    const last = this.times[this.times.length - 1];
    if (last !== undefined && (t - last > 250 || t <= last)) { this.times = []; this.free = -1; this.one = false; }   // (a pause: under 10 BPM is no clock, a new run)
    this.times = [...this.times, t].slice(-25);
    let beat = false, n: number | undefined, free = false;
    if (this.free < 0) { this.free = 0; this.base = 0; } else this.free++;
    if (this.running && this.ticks >= 0) { beat = this.ticks % 24 === 0; if (beat) n = this.ticks / 24; this.ticks++; }
    else {
      const d = this.free - this.base;
      beat = ((d % 24) + 24) % 24 === 0; free = beat;
      if (beat && this.one && d >= 0) n = d / 24;
    }
    const at = { ...(n !== undefined ? { n } : {}), ...(free ? { free: true as const } : {}) };
    if (this.times.length < 13) return { beat, ...at };
    const p = steadyPulse(this.times);
    if (!p) return { beat, ...at };
    return { bpm: Math.round(Math.max(20, Math.min(300, 60000 / (p.period * 24))) * 10) / 10, beat, ...at };
  }
  /** Start or Song Position came: the DAW says where the beat and the 1 are (phase() can't move it) */
  get started() { return this.running && this.ticks >= 0; }
  /** Where the DAW is, in ticks from its bar 1 (24 a beat): the tick that comes next (after a Stop or
   * a Song Position, where Continue goes on from), -1 when no Start or Song Position came yet. The
   * song follows it (R40-1): the tick just handled by tick() is count - 1. */
  get count() { return this.ticks; }
  /** A press at `t` ms says where the beat is (`one`: and that it's the 1): the tick nearest it is a
   * beat from now on. Returns that tick's time (ms), or undefined (no clock running, or it has a Start). */
  phase(t: number, one: boolean): number | undefined {
    const n = this.times.length;
    if (this.started || n < 2 || this.free < 0) return undefined;
    const last = this.times[n - 1], g = steadyPulse(this.times)?.period ?? (last - this.times[0]) / (n - 1);
    if (!(g > 0)) return undefined;
    const k = Math.round((t - last) / g), at = this.free + k;
    if (one) { this.base = at; this.one = true; }
    // (a tap: the beat moves onto it; a 1 said before stays the 1 of the bar it's nearest)
    else if (this.one) this.base = at - 24 * Math.round((at - this.base) / 24);
    else this.base = at;
    return last + k * g;
  }
  start() { this.ticks = 0; this.running = true; }      // the next tick is beat one
  stop() { this.running = false; }                      // (where it stopped is kept, for Continue)
  /** Continue: on from where it stopped, or from a Song Position sent meanwhile */
  continue() { if (this.ticks < 0) this.ticks = 0; this.running = true; }
  /** Song Position Pointer: `p16` sixteenths from the song's start (6 ticks each) */
  position(p16: number) { if (Number.isFinite(p16) && p16 >= 0) this.ticks = Math.round(p16) * 6; }
  /** the clock went quiet (unplugged, the DAW closed): nothing to follow */
  quiet(t: number) { const last = this.times[this.times.length - 1]; return last === undefined || t - last > 1000; }
  /** ms since the last tick (Infinity: none yet); the pyro's safety goes down after a short silence */
  silentFor(t: number) { const last = this.times[this.times.length - 1]; return last === undefined ? Infinity : t - last; }
}
