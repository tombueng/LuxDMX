// How loud a song is over time, at the resolution the Timeline is zoomed to (R33-6): to put a cue
// exactly on a hit, the waveform has to show the hit. A few levels (buckets a second), each the
// loudest sample in its bucket over both channels; the finest one is read from the sound once, the
// coarser ones pooled from it, each made the first time a zoom asks for it and kept with the song.
// All levels are scaled by the song's loudest moment, so zooming never changes how tall a bit is.

export const PEAK_LEVELS = [16, 64, 256, 1024] as const;     // buckets a second
const MAX_BUCKETS = 4_000_000;                               // (an hour-long file: the finest level it can have)

type Sound = Pick<AudioBuffer, 'duration' | 'length' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;

export class SongPeaks {
  private made = new Map<number, Float32Array>();
  private top = 0;                       // the song's loudest sample (all levels are over it)
  constructor(private buf: Sound) {}
  get duration() { return this.buf.duration; }
  // the finest level this song can have (a long file: fewer)
  get finest(): number { return [...PEAK_LEVELS].reverse().find((k) => k * this.buf.duration <= MAX_BUCKETS) ?? PEAK_LEVELS[0]; }
  // the level for `scale` px a second: about a bucket per pixel or finer, at most the finest
  levelFor(scale: number): number { return PEAK_LEVELS.find((k) => k >= scale && k <= this.finest) ?? this.finest; }
  // the peaks of one level (0..1)
  level(perSec: number): Float32Array {
    const had = this.made.get(perSec);
    if (had) return had;
    const fine = this.finest;
    if (perSec > fine) return this.level(fine);
    if (!this.made.has(fine)) this.read(fine);
    if (perSec === fine) return this.made.get(fine)!;
    // (pooled from the finest: k of its buckets into one)
    const src = this.made.get(fine)!, k = fine / perSec, n = Math.ceil(src.length / k), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = i * k, e = Math.min(src.length, j + k); j < e; j++) if (src[j] > m) m = src[j]; out[i] = m; }
    this.made.set(perSec, out);
    return out;
  }
  private read(perSec: number) {
    const b = this.buf, n = Math.max(1, Math.ceil(b.duration * perSec)), out = new Float32Array(n);
    const per = b.sampleRate / perSec, chs = Math.min(2, b.numberOfChannels || 1);
    let top = 0;
    for (let c = 0; c < chs; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) {
        let m = out[i];
        for (let j = Math.floor(i * per), e = Math.min(d.length, Math.floor((i + 1) * per)); j < e; j++) { const v = d[j] < 0 ? -d[j] : d[j]; if (v > m) m = v; }
        out[i] = m; if (m > top) top = m;
      }
    }
    if (top > 0) for (let i = 0; i < n; i++) out[i] /= top;
    this.top = top;
    this.made.set(perSec, out);
  }
  get loudest() { return this.top; }
}

// The waveform from `from` to `to` (seconds of the song) at `scale` px a second, as one closed path
// starting at x 0 (put where `from` is); 22 px is the middle, the loudest 20 px either side
export function wavePathOf(p: SongPeaks, from: number, to: number, scale: number): string {
  const per = p.levelFor(scale), lv = p.level(per);
  const a = Math.max(0, Math.floor(from * per)), b = Math.min(lv.length, Math.ceil(to * per));
  if (b <= a) return '';
  const xs = (i: number) => (((i + 0.5) / per - from) * scale).toFixed(1);
  let s = `M${xs(a)} 22`;
  for (let i = a; i < b; i++) s += `L${xs(i)} ${(22 - lv[i] * 20).toFixed(1)}`;
  for (let i = b - 1; i >= a; i--) s += `L${xs(i)} ${(22 + lv[i] * 20).toFixed(1)}`;
  return s + 'Z';
}
