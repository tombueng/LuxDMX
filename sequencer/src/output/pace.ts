// When a box can't take every frame (a slow laptop, the box's little window starved, a big pixel rig
// through one box), its pixel-only universes give way first: they go out every n-th frame, the
// others (dimmers, PARs, heads, the house lights) every frame as before (review 28).
//
// A box's page sends one message at a time and waits for the box's answer before the next; what's
// waiting is kept per universe, the newest only, in the order the universes came in. When it falls
// behind, it replaces frames ("drops") and every universe waits its turn behind all the others: with
// 32 pixel universes always changing, the house lights got the same 1 frame a second as the wall.
// Its page says once a second how many it sent and how many it replaced; from that:
// - it replaced frames: the pixel universes go as often as what it sent (all it could) leaves room
//   for, after the plain ones, with a margin (16 pixel universes, 700 sent, 80 of them plain: every
//   2nd frame); still behind at that, half as often again; down to every 40th frame, once a second
//   (a starved box's window managed 70 messages a second, 16 pixel universes at 5 a second left the
//   house lights 7);
// - nothing replaced for a while: twice as often again. The wait grows each time a step up had to be
//   taken back (3 s, 6 s, ... up to 48 s), so it doesn't see-saw every few seconds.
export const PACE_MAX = 40;
// Behind: at least 3 frames replaced in a second, and more than 15 % of what it was given (sent on
// plus replaced); calm: fewer than 3, or under 10 %. (A box whose window takes a frame a little late
// now and then replaces a few of universe 0's 40 a second: that's jitter, not a box that can't keep
// up, and it kept the pixels at once a second for good.)
const BEHIND = 3, BEHIND_PART = 0.15, CALM_PART = 0.1;
const CALM_S = 3;

// A universe only pixel lights play: every light on it is LEDs and nothing else (no dimmer, no pan,
// no fog), a strip or a matrix. (A pixel bar next to the PARs on one universe: not pixel-only, it
// keeps the PARs' pace.)
export interface Patched { universes: number[]; pixel: boolean }
export function pixelOnly(lights: Patched[], ports: number[] = []): Set<number> {
  const pix = new Set<number>(ports), plain = new Set<number>();
  for (const l of lights) for (const u of l.universes) (l.pixel ? pix : plain).add(u);
  for (const u of plain) if (!ports.includes(u)) pix.delete(u);
  return pix;
}

export class Pace {
  every = 1;                    // the pixel universes go on every n-th frame
  private calm = 0;             // reports in a row with (almost) nothing replaced
  private wait = CALM_S;        // reports of calm before a step up
  private upAt = -1;            // the report a step up was taken at (one that had to be taken back makes the next wait longer)
  private n = 0;                // reports heard
  // the box's page's report for the last second (`fps` sent on, `drops` replaced), and what this
  // side sent it meanwhile: `plain` messages a second of the plain universes, `pixels` pixel-only
  // universes (each wants `rate` frames a second)
  said(fps: number, drops: number, plain = 0, pixels = 0, rate = 40) {
    this.n++;
    const given = fps + drops;
    if (drops >= BEHIND && drops >= given * BEHIND_PART) {
      this.calm = 0;
      if (this.upAt >= 0 && this.n - this.upAt <= 2) this.wait = Math.min(this.wait * 2, CALM_S * 16);
      this.upAt = -1;
      // (not knowing how many: twice as rare)
      const room = fps * 0.85 - plain, fits = !pixels ? 0 : room > 0 ? Math.ceil((pixels * rate) / room) : PACE_MAX;
      this.every = Math.min(PACE_MAX, Math.max(2, fits > this.every ? fits : this.every * 2));
      return;
    }
    if (this.every === 1) { this.calm = 0; return; }
    if (drops >= BEHIND && drops >= given * CALM_PART) { this.calm = 0; return; }     // (in between: as it is)
    if (++this.calm >= this.wait) { this.calm = 0; this.every = Math.max(1, Math.floor(this.every / 2)); this.upAt = this.n; }
  }
  // does universe `uni` (the i-th of the pixel universes) go on frame `frame`?
  lets(frame: number, i: number) { return this.every <= 1 || (frame + i) % this.every === 0; }
  reset() { this.every = 1; this.calm = 0; this.wait = CALM_S; this.upAt = -1; }
}
