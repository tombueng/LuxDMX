// The strobe limit as a promise on the wire (R41-2): no light starts a flash sooner than 1 / limit
// seconds after its last one, whatever made it (a Strobe effect, a chase, the level blink of a light
// without a strobe channel, a flash button tapped fast, Blackout tapped on and off, a tempo that
// moved under an effect an hour old). The effects are shaped to the limit first (stateless, see
// engine.ts runEffects); this gate is the backstop, after every master, in the one render the page
// and the output thread both run.
//
// The show stores the limit as `strobeMax`, a share of FLASH_HZ (20 flashes a second): 0.15 is 3 a
// second, what photosensitivity guidance asks for. Not set: that, the default for every show
// (R45-2, format 1.20.0: a Drop on a key next to Enter strobed 20 a second in a show with no
// setting); 1: no limit, set on purpose.

/** the fastest flash the old share meant: strobeMax x FLASH_HZ is flashes a second */
export const FLASH_HZ = 20;
/** what photosensitivity guidance asks for (about 3 flashes a second), the DJ default */
export const SAFE_HZ = 3;
/** a light's own strobe channel when its type doesn't say: assumed 1 flash a second at its slow end up to this at its fast end */
export const STROBE_CH_HZ = 25;
/** how far a light's level has to rise (0..1, after the masters) to count as a flash */
export const FLASH_RISE = 0.25;

/** the limit a show has when it says none (R45-2): SAFE_HZ */
export const DEFAULT_STROBE_MAX = SAFE_HZ / FLASH_HZ;
/** `strobeMax` for "no limit", set on purpose (not set is the default limit) */
export const NO_STROBE_LIMIT = 1;
/** the show's strobe limit as a share, the default when it says none */
export const strobeMaxOf = (m: number | undefined): number => (typeof m === 'number' ? m : DEFAULT_STROBE_MAX);
/** flashes a second for this share (undefined or 1 and over: no limit; the show's own goes through strobeMaxOf first) */
export function limitHz(strobeMax: number | undefined, gentle?: number): number {
  const share = Math.min(strobeMax ?? 1, gentle !== undefined ? gentle : 1);
  return share >= 1 ? Infinity : Math.max(0, share) * FLASH_HZ;
}
/** the strobe channel's share of its range that flashes at most `hz` a second (1..STROBE_CH_HZ across it) */
export function strobeChannelShare(hz: number): number {
  if (!Number.isFinite(hz)) return 1;
  if (hz <= 0) return 0;
  return Math.max(0, Math.min(1, (hz - 1) / (STROBE_CH_HZ - 1)));
}
/** the fewest frames (at `fps`) a level blink stays on and off so it flashes at most `hz` a second */
export function blinkFloor(hz: number, fps: number): number {
  return Number.isFinite(hz) && hz > 0 ? Math.ceil(fps / (2 * hz)) : 0;
}

/** a light's level as one number: its own and its brightest cell */
export function levelOf(s: { intensity?: number; cells?: { intensity?: number }[]; cellLvl?: Float64Array }): number {
  let v = s.intensity ?? 0;
  if (s.cells) for (const c of s.cells) v = Math.max(v, c.intensity ?? 0);
  if (s.cellLvl) for (let k = 0; k < s.cellLvl.length; k++) v = Math.max(v, s.cellLvl[k]);
  return v;
}
function scaleLevel(s: { intensity?: number; cells?: { intensity?: number }[]; cellLvl?: Float64Array }, k: number) {
  s.intensity = (s.intensity ?? 0) * k;
  if (s.cells) for (const c of s.cells) c.intensity = (c.intensity ?? 0) * k;
  if (s.cellLvl) { const l = Float64Array.from(s.cellLvl); for (let i = 0; i < l.length; i++) l[i] *= k; s.cellLvl = l; }
}

// Per light: lit or not (a flash is a rise of FLASH_RISE from the lowest since it last went down,
// it ends with a fall of as much from its highest), the lowest / highest, when its last flash began.
interface GateState { lit: boolean; lo: number; hi: number; on: number }

/**
 * The gate itself. It has memory (when each light's last flash began): what a frame sends depends
 * on the last 1 / limit seconds only where the limit holds a flash back; otherwise it changes
 * nothing and the frame is what the moment says (DESIGN.md, determinism). A clock that goes back or
 * jumps on by more than a few seconds starts it afresh.
 */
export class FlashGate {
  private st = new Map<string, GateState>();
  private last = -Infinity;
  /** lights held back in the last frame (for the app to say) */
  held = 0;
  reset() { this.st.clear(); this.last = -Infinity; this.held = 0; }
  /** after every master: holds back each flash that starts sooner than 1 / hz after the light's last */
  apply(stage: Record<string, { intensity?: number; cells?: { intensity?: number }[]; cellLvl?: Float64Array }>, hz: number, now: number) {
    if (!Number.isFinite(hz)) { if (this.st.size) this.reset(); return; }
    if (now < this.last || now - this.last > 5) this.st.clear();
    this.last = now;
    // (0 means no strobe at all: everything else still gets the photosensitive gap)
    const gap = 1 / (hz > 0 ? hz : SAFE_HZ);
    let held = 0;
    for (const id in stage) {
      const s = stage[id];
      if (!s) continue;
      const v = levelOf(s);
      let g = this.st.get(id);
      // (first seen lit: that counts as a flash beginning now)
      if (!g) { g = { lit: v >= FLASH_RISE, lo: v, hi: v, on: v >= FLASH_RISE ? now : -Infinity }; this.st.set(id, g); continue; }
      if (g.lit) {
        g.hi = Math.max(g.hi, v);
        if (g.hi - v >= FLASH_RISE) { g.lit = false; g.lo = v; }
        continue;
      }
      g.lo = Math.min(g.lo, v);
      if (v - g.lo < FLASH_RISE) continue;
      if (now - g.on >= gap - 1e-9) { g.lit = true; g.hi = v; g.on = now; continue; }
      // too soon: it stays where it was (its lowest), until the gap is over
      scaleLevel(s, v > 0 ? g.lo / v : 0);
      held++;
    }
    this.held = held;
  }
}
