// How much a fog machine may run: at most `on` seconds of fog in any `per` seconds, every press
// counted (a Fog pad hit on every drop, a stuck controller sending note-on after note-on, the Drop's
// own burst). Without it each press was capped, but the next one started a new burst at once, and a
// small club filled up and tripped the smoke detector (review 26). Per machine, so two machines
// pressed by two buttons each keep their own count. Pure (times in ms).

export interface Duty { on: number; per: number }
export const FOG_DUTY: Duty = { on: 30, per: 300 };
/** the show's limit (none set: the default; `on` 0 or at least `per`: no limit) */
export const dutyOf = (d: Duty | undefined): Duty | null => {
  const x = d ?? FOG_DUTY;
  return x.on > 0 && x.on < x.per ? x : null;
};

export class FogDuty {
  // each machine's runs: [start, end] in ms (end in the future while it runs)
  private runs = new Map<string, [number, number][]>();

  /** seconds of fog `id` had in the window ending at `now` */
  used(id: string, now: number, per: number): number {
    const from = now - per * 1000;
    let ms = 0;
    for (const [a, b] of this.runs.get(id) ?? []) ms += Math.max(0, Math.min(b, now) - Math.max(a, from));
    return ms / 1000;
  }
  /**
   * How long a press may fog these machines now (seconds, at most `want`): what's left of the
   * least used up one's share. 0: none left. `again`: seconds until there's some again.
   */
  allow(ids: string[], now: number, want: number, d: Duty | null): { secs: number; again: number } {
    if (!d || !ids.length) return { secs: want, again: 0 };
    const left = Math.min(...ids.map((id) => d.on - this.used(id, now, d.per)));
    if (left >= 0.5) return { secs: Math.min(want, left), again: 0 };
    // (when enough of the oldest fog leaves the window for half a second's worth)
    let again = d.per;
    for (const id of ids) {
      for (let t = 1; t <= d.per; t++) if (d.on - this.used(id, now + t * 1000, d.per) >= 0.5) { again = Math.min(again, t); break; }
    }
    return { secs: 0, again };
  }
  /** they fog from `now` until `until` (ms) */
  start(ids: string[], now: number, until: number) {
    for (const id of ids) {
      const r = (this.runs.get(id) ?? []).filter(([, b]) => b > now - 3600_000);
      // (pressed again while it still runs: one run, to the later end)
      const last = r[r.length - 1];
      if (last && last[1] > now) last[1] = Math.max(last[1], until); else r.push([now, until]);
      this.runs.set(id, r);
    }
  }
  /** let go early: they stopped at `now` */
  stop(ids: string[], now: number) {
    for (const id of ids) { const r = this.runs.get(id), last = r?.[r.length - 1]; if (last && last[1] > now) last[1] = Math.max(last[0], now); }
  }
  clear() { this.runs.clear(); }
}
