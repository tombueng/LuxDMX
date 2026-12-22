// Test tracks for the beat follower: kicks, an off-beat bass, silence, made from numbers so the
// tests (vitest and Chromium's fake microphone in e2e/round26.spec.ts) know exactly where every
// beat is. Not part of the app.

export interface Part {
  from: number; to: number;    // seconds
  bpm: number;
  kick?: boolean;              // a kick on every beat
  offBass?: number;            // a bass note on every off-beat, this loud (0..1)
  first?: number;              // the first beat's time (default: from)
  hats?: number;               // a hi-hat (a burst of noise) on every eighth, this loud
  riser?: [number, number];    // noise getting louder over the part (a build), from .. to
  pad?: number;                // a held chord (mid, no bass), this loud
  accent?: { amp: number; bar: number };   // a low bass note on the 1 of each bar (bar: a 1's time)
}
export const KICK_AMP = 0.85;

/** mono samples at `rate`, and the times of the kicks in it */
export function synthTrack(parts: Part[], seconds: number, rate = 16000, noise = 0.01): { x: Float32Array; kicks: number[] } {
  const n = Math.round(seconds * rate), x = new Float32Array(n), kicks: number[] = [];
  const note = (start: number, f0: number, amp: number, len: number) => {
    for (let i = Math.max(0, Math.round(start * rate)); i < Math.min(n, Math.round((start + len) * rate)); i++) {
      const s = i / rate - start;
      x[i] += amp * Math.sin(2 * Math.PI * (f0 - 40 * s) * s) * Math.exp(-s / 0.07);
    }
  };
  let ns = 11;
  const rnd = () => { ns = (ns * 16807) % 2147483647; return ns / 2147483647 * 2 - 1; };
  for (const p of parts) {
    const beat = 60 / p.bpm;
    for (let t = p.first ?? p.from; t < p.to - 1e-9; t += beat) {
      if (p.kick) { kicks.push(t); note(t, 60, KICK_AMP, 0.25); }
      if (p.offBass) note(t + beat / 2, 55, p.offBass, 0.18);
      if (p.accent && Math.abs(((t - p.accent.bar) / beat) % 4) < 0.01) note(t, 45, p.accent.amp, 0.3);
      if (p.hats) for (const h of [t, t + beat / 2]) for (let i = Math.round(h * rate); i < Math.min(n, Math.round((h + 0.03) * rate)); i++) x[i] += p.hats * rnd() * Math.exp(-(i / rate - h) / 0.01);
    }
    const a = Math.round(p.from * rate), b = Math.min(n, Math.round(p.to * rate));
    // (a riser is a hiss: high-passed noise, next to no bass in it)
    if (p.riser) { let w1 = 0, w2 = 0; for (let i = a; i < b; i++) { const w = rnd(); x[i] += (p.riser[0] + (p.riser[1] - p.riser[0]) * (i - a) / (b - a)) * (w - 2 * w1 + w2) / 4; w2 = w1; w1 = w; } }
    if (p.pad) for (let i = a; i < b; i++) { const s = i / rate; x[i] += p.pad * (Math.sin(2 * Math.PI * 330 * s) + Math.sin(2 * Math.PI * 415 * s) + Math.sin(2 * Math.PI * 494 * s)) / 3; }
  }
  let seed = 3;
  for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; x[i] += (seed / 2147483647 * 2 - 1) * noise; }
  return { x, kicks };
}

/** 16 bit mono WAV bytes */
export function wavBytes(x: Float32Array, rate = 16000): Uint8Array {
  const n = x.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), true);
  return new Uint8Array(buf);
}

// steady kicks, `beats` long (a whole number of beats: Chromium's fake microphone loops the file,
// and a loop that ends mid-beat is a track cut in at another phase)
const steady = (bpm: number, beats = 48) => () => synthTrack([{ from: 0, to: beats * 60 / bpm, bpm, kick: true }], beats * 60 / bpm);
// The tracks the tests use (each loops in Chromium's fake microphone)
export const TRACKS = {
  'kick-98': steady(98, 40),
  'kick-124': steady(124),
  'kick-128': steady(128),
  'kick-174': steady(174, 64),
  // 124 with a 16-beat breakdown (only an off-beat bass) after 32 beats, then the kick again: 64 beats
  'breakdown-124': () => { const b = 60 / 124; return synthTrack([
    { from: 0, to: 32 * b, bpm: 124, kick: true },
    { from: 32 * b, to: 48 * b, bpm: 124, offBass: 0.7 },
    { from: 48 * b, to: 64 * b, bpm: 124, kick: true }], 64 * b); },
  // the DJ mixes from 124 into 128: 40 beats at 124, the next ones at 128 from where the beat was
  'mix-124-128': () => { const a = 40 * 60 / 124, b = a + 48 * 60 / 128; return synthTrack([{ from: 0, to: a, bpm: 124, kick: true }, { from: a, to: b, bpm: 128, kick: true }], b); },
  // 24 beats of kicks at 128, then 8 s of next to nothing (the booth out turned down)
  'kick-then-silence': () => { const a = 24 * 60 / 128, k = synthTrack([{ from: 0, to: a, bpm: 128, kick: true }], a + 8, 16000, 0); for (let i = 0; i < k.x.length; i++) k.x[i] += ((i * 7919) % 101 - 50) / 50 * 0.0002; return k; },
  // A DJ track at 128 the way they're built, a bar's 1 two beats into the file (the follower starts
  // listening anywhere): 2 beats of pickup, intro 16 beats of kick, groove 32 (kick and hats),
  // breakdown 16 (a pad and an off-beat bass, no kick), build 16 (a noise riser getting louder over
  // the pad), the drop 32 (kick, hats, bass): 114 beats. SET_128 says where each part starts.
  'set-128': () => { const b = 60 / 128, at = (k: number) => (2 + k) * b, end = at(112);
    return synthTrack([
      { from: 0, to: at(16), bpm: 128, kick: true },
      { from: at(16), to: at(48), bpm: 128, kick: true, hats: 0.08 },
      { from: at(48), to: at(64), bpm: 128, offBass: 0.4, pad: 0.06 },
      { from: at(64), to: at(80), bpm: 128, pad: 0.06, riser: [0.01, 0.25] },
      { from: at(80), to: end, bpm: 128, kick: true, hats: 0.1, offBass: 0.3 }], end); },
  // 124 with a low bass note on every bar's 1 (the kick the same on all four), the 1 on the file's
  // third beat
  'accent-124': () => { const b = 60 / 124; return synthTrack([{ from: 0, to: 64 * b, bpm: 124, kick: true, accent: { amp: 0.5, bar: 2 * b } }], 64 * b); },
} as const;
export type TrackName = keyof typeof TRACKS;
/** where the parts of 'set-128' start (seconds), and where its bars' 1s are */
export const SET_128 = (() => { const b = 60 / 128, at = (k: number) => (2 + k) * b; return { beat: b, one: at(0), intro: at(0), groove: at(16), breakdown: at(48), build: at(64), drop: at(80), end: at(112) }; })();
