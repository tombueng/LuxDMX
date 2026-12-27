// MIDI Time Code (R40-4): where a playback rig (Ableton with a timecode plugin, QLab, Reaper, a
// video server) says it is, in hours, minutes, seconds and frames. Two kinds of message come in:
//  - quarter frames (F1 0n.., four a frame while it runs): eight of them in a row carry one whole
//    time, the time of the frame the first one was sent on; so a reader knows the time only from the
//    eighth on, and then a quarter of a frame more with each one;
//  - a full frame (SysEx F0 7F id 01 01 hh mm ss ff F7): a locate, sent when the rig jumps or stands.
// The rate (24, 25, 29.97 drop frame, 30) comes with the time. LTC (timecode as audio) isn't read.
// Pure, to be tested: times in, seconds out.

export type TcRate = 24 | 25 | 29.97 | 30;
export const TC_RATES: readonly TcRate[] = [24, 25, 29.97, 30];
// how long a frame really is (29.97 drop frame: 1001/30000 s, the frame labels skip numbers instead)
export const frameS = (r: TcRate) => (r === 29.97 ? 1001 / 30000 : 1 / r);

// HH:MM:SS:FF at a rate as real seconds from 00:00:00:00 (drop frame: frames 0 and 1 of every
// minute but each tenth don't exist, so the label runs with the clock)
export function tcSeconds(h: number, m: number, s: number, f: number, r: TcRate): number {
  if (r !== 29.97) return h * 3600 + m * 60 + s + f / r;
  const mins = h * 60 + m, frames = (mins * 60 + s) * 30 + f - 2 * (mins - Math.floor(mins / 10));
  return frames * 1001 / 30000;
}
// "01:02:03:04" (or with ; or . before the frames) at a rate as seconds; undefined if it isn't one
export function parseTc(text: string | undefined, r: TcRate = 25): number | undefined {
  const m = /^\s*(\d{1,2}):(\d{2}):(\d{2})[:;.](\d{2})\s*$/.exec(text ?? '');
  if (!m) return undefined;
  const [h, mi, s, f] = m.slice(1).map(Number);
  if (h > 23 || mi > 59 || s > 59 || f >= Math.ceil(r)) return undefined;
  return tcSeconds(h, mi, s, f, r);
}
// seconds as HH:MM:SS:FF at a rate
export function tcText(sec: number, r: TcRate = 25): string {
  const p = (n: number) => String(n).padStart(2, '0');
  let h: number, m: number, s: number, f: number;
  if (r === 29.97) {
    let n = Math.max(0, Math.floor(sec * 30000 / 1001 + 1e-6));
    const per10 = 17982, per1 = 1798;
    const d = Math.floor(n / per10), rest = n % per10;
    n += 18 * d + (rest > 1 ? 2 * Math.floor((rest - 2) / per1) : 0);
    f = n % 30; s = Math.floor(n / 30) % 60; m = Math.floor(n / 1800) % 60; h = Math.floor(n / 108000) % 24;
  } else {
    const n = Math.max(0, Math.floor(sec * r + 1e-6));
    f = n % r; s = Math.floor(n / r) % 60; m = Math.floor(n / (r * 60)) % 60; h = Math.floor(n / (r * 3600)) % 24;
  }
  return `${p(h)}:${p(m)}:${p(s)}${r === 29.97 ? ';' : ':'}${p(f)}`;
}

// a place the timecode says: `sec` at `at` (performance.now() ms, the message's own time); `run`:
// it's running (quarter frames), else a locate (a full frame)
export interface TcPlace { sec: number; rate: TcRate; at: number; run: boolean }

export class MtcReader {
  private nib = new Array<number>(8).fill(0);
  private lastPiece = -1;
  private inRow = 0;              // quarter frames in a row, forwards
  private base = NaN;             // the time of the frame this round of eight started on (seconds)
  private rate: TcRate = 25;
  private heard = -Infinity;      // the last quarter frame or full frame (ms)
  /** a quarter frame's data byte at `at` ms: the place once eight came in a row, then with each one */
  quarter(data: number, at: number): TcPlace | undefined {
    const piece = (data >> 4) & 7, val = data & 0x0f;
    this.heard = at;
    // (one missed or backwards, the rig playing in reverse or a lost byte: start again, nothing said
    // until eight came in a row; the song freewheels meanwhile)
    if (this.lastPiece >= 0 && piece !== (this.lastPiece + 1) % 8) { this.inRow = 0; this.base = NaN; }
    this.lastPiece = piece;
    this.inRow++;
    this.nib[piece] = val;
    if (piece === 0 && Number.isFinite(this.base)) this.base += 2 * frameS(this.rate);   // (the next round: two frames on)
    if (piece === 7 && this.inRow >= 8) {
      const n = this.nib, r = TC_RATES[(n[7] >> 1) & 3];
      this.rate = r;
      this.base = tcSeconds(n[6] | ((n[7] & 1) << 4), n[4] | ((n[5] & 3) << 4), n[2] | ((n[3] & 3) << 4), n[0] | ((n[1] & 1) << 4), r);
    }
    if (!Number.isFinite(this.base) || this.inRow < 8) return undefined;
    return { sec: this.base + piece * frameS(this.rate) / 4, rate: this.rate, at, run: true };
  }
  /** a SysEx message: the place if it's a full frame (F0 7F <any> 01 01 hh mm ss ff F7) */
  full(d: ArrayLike<number>, at: number): TcPlace | undefined {
    if (d.length < 10 || d[0] !== 0xf0 || d[1] !== 0x7f || d[3] !== 0x01 || d[4] !== 0x01) return undefined;
    const hr = d[5], r = TC_RATES[(hr >> 5) & 3];
    this.rate = r; this.heard = at;
    // (a locate: the quarter frames start a new round of eight from here)
    this.inRow = 0; this.lastPiece = -1; this.base = NaN;
    return { sec: tcSeconds(hr & 0x1f, d[6] & 0x3f, d[7] & 0x3f, d[8] & 0x1f, r), rate: r, at, run: false };
  }
  /** ms since the last timecode (Infinity: none yet) */
  silentFor(t: number) { return t - this.heard; }
  get lastRate() { return this.rate; }
}
