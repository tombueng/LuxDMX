// MIDI clock from a keyboard, a drum machine, the DAW or DJ software: 24 ticks a beat. Start / every
// 24th tick after it is a beat, so chases and tempo effects step with the band's sequencer. Start is
// the song's first beat (bar one), Song Position Pointer and Continue go on from where the DAW is:
// the 1 stays the DAW's 1.
// A clock with no Start (DJ software's clock just running, R35-3): every 24th tick from the first
// one of the run is a beat, so the beat stays on the clock's grid; which of the ticks is the beat
// nobody knows, so The 1 or a tap says it (phase()): the tick nearest the press becomes the beat
// (and with The 1 the 1 of a bar), every 24th from there.
// The tempo (R41-1): a straight line through the last 8 beats of ticks (tick number against time,
// least squares), ticks more than a few ms off it left out and the line fitted again, so 1 to 2 ms
// of USB and driver jitter and a tick bunched onto the next one don't move it (one beat's ends moved
// it 126.6 to 129.3 at 1 ms). When the last two beats lean away from it by more than a BPM the tempo
// really changed: the line starts again from them. The tempo said moves by 0.1 BPM or more at once,
// to another tenth that the line has kept for a whole beat.
// A tick with the same time as the one before (or earlier: two in one USB packet) is still a tick:
// the count goes on, the beat stays where it was (it started a new run, The 1 forgotten).
// Pure, to be tested.

/** a line through ticks: ms per tick, from their numbers and times; outliers (over `cut` ms off) dropped once */
export function tickLine(n: number[], t: number[], cut = 4): number | undefined {
  const fit = (keep: (i: number) => boolean) => {
    let k = 0, sx = 0, sy = 0;
    for (let i = 0; i < n.length; i++) if (keep(i)) { k++; sx += n[i]; sy += t[i]; }
    if (k < 8) return undefined;
    const mx = sx / k, my = sy / k;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n.length; i++) if (keep(i)) { const dx = n[i] - mx; sxx += dx * dx; sxy += dx * (t[i] - my); }
    return sxx > 0 ? { b: sxy / sxx, a: my - (sxy / sxx) * mx } : undefined;
  };
  const f = fit(() => true);
  if (!f) return undefined;
  // (the residuals' median spread: a bunched tick is half a tick off, jitter a ms or two)
  const res = n.map((x, i) => Math.abs(t[i] - (f.a + f.b * x)));
  const med = [...res].sort((x, y) => x - y)[res.length >> 1];
  const lim = Math.max(cut, 4 * med);
  const g = fit((i) => res[i] <= lim) ?? f;
  return g.b > 0 ? g.b : undefined;
}
const WINDOW = 192, RECENT = 48;

export class MidiClock {
  private times: number[] = [];
  private nums: number[] = [];  // each kept tick's number in this run (times[i] belongs to nums[i])
  private shown: number | undefined;
  private off = 0;             // ticks the line has sat on another tenth than the one said
  private ticks = -1;          // ticks since the song's start (-1: no Start or Song Position seen, no beat phase)
  private running = false;
  private free = -1;           // no Start: ticks since this run's first one (-1: none yet)
  private base = 0;            // ... and the one that's a beat (with `one`, the 1 of a bar)
  private one = false;         // the 1 said by a press (The 1): beats come with their number
  /** a tick at `t` ms; returns { bpm } once half a beat's worth came, beat: true on a beat, and on a beat
   * whose place in the song is known, n: which (0 the first: the 1 of the song's first bar);
   * `free`: a beat counted with no Start (its n, when there is one, is from The 1) */
  tick(t: number): { bpm?: number; beat: boolean; n?: number; free?: true } {
    const last = this.times[this.times.length - 1];
    // (a pause: under 10 BPM is no clock, a new run; a clock a long way back too)
    if (last !== undefined && Math.abs(t - last) > 250) { this.times = []; this.nums = []; this.free = -1; this.one = false; this.shown = undefined; }
    // (the same moment as the one before, or before it: two ticks in one packet, still a tick)
    const at = last !== undefined && t < last ? last : t;
    let beat = false, n: number | undefined, free = false;
    if (this.free < 0) { this.free = 0; this.base = 0; } else this.free++;
    this.times.push(at); this.nums.push(this.free);
    if (this.times.length > WINDOW) { this.times.splice(0, this.times.length - WINDOW); this.nums.splice(0, this.nums.length - WINDOW); }
    if (this.running && this.ticks >= 0) { beat = this.ticks % 24 === 0; if (beat) n = this.ticks / 24; this.ticks++; }
    else {
      const d = this.free - this.base;
      beat = ((d % 24) + 24) % 24 === 0; free = beat;
      if (beat && this.one && d >= 0) n = d / 24;
    }
    const where = { ...(n !== undefined ? { n } : {}), ...(free ? { free: true as const } : {}) };
    if (this.times.length < 13) return { beat, ...where };
    const bpm = this.tempo();
    return bpm === undefined ? { beat, ...where } : { bpm, beat, ...where };
  }
  // the tempo as said: the line through the window, the window cut to the last two beats when they
  // lean away from it (a real change), moved only by 0.1 BPM or more
  private tempo(): number | undefined {
    const toBpm = (p: number) => 60000 / (p * 24);
    const p = tickLine(this.nums, this.times);
    if (p === undefined) return this.shown;
    let bpm = toBpm(p);
    if (this.times.length > RECENT + 24) {
      const k = this.times.length - RECENT, q = tickLine(this.nums.slice(k), this.times.slice(k));
      if (q !== undefined && Math.abs(toBpm(q) - bpm) > 1) { this.times.splice(0, k); this.nums.splice(0, k); bpm = toBpm(q); }
    }
    bpm = Math.max(20, Math.min(300, bpm));
    // (and a number that sits a tenth away for a whole beat: the first beats' guess isn't kept for good)
    const r = Math.round(bpm * 10) / 10;
    if (this.shown === undefined || Math.abs(bpm - this.shown) >= 0.1 || (r !== this.shown && ++this.off >= 24)) { this.shown = r; this.off = 0; }
    else if (r === this.shown) this.off = 0;
    return this.shown;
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
    const last = this.times[n - 1], g = tickLine(this.nums, this.times) ?? (last - this.times[0]) / (n - 1);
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

/** A clock's beat as its last tick said it (R60-2a): the DAW's beat `b` from its bar 1 at moment `at`,
 * its tempo, and the most it runs on past that tick (a tick and a half: a clock that stalls stalls the
 * beat with it, as it stalls the song). `early`: the lights a set time ahead (app.early). Seconds. */
export interface ClockBeat { b: number; at: number; bpm: number; max: number; early: number }
/** the beat at moment `t` (seconds, on the same clock as `at`): one function for the page and the
 * output thread, so a frame's beat is the clock's wherever that frame falls */
export function clockBeatAt(w: ClockBeat, t: number) { return w.b + (Math.min(w.max, Math.max(0, t - w.at)) + w.early) * w.bpm / 60; }
