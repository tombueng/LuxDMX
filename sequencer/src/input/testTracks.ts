// Test tracks for the beat follower: kicks, an off-beat bass, silence, made from numbers so the
// tests (vitest and Chromium's fake microphone in e2e/round26.spec.ts) know exactly where every
// beat is. Not part of the app.

export interface Part {
  from: number; to: number;    // seconds
  bpm: number;
  kick?: boolean;              // a kick on every beat
  offBass?: number;            // a bass note on every off-beat, this loud (0..1)
  first?: number;              // the first beat's time (default: from)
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
  for (const p of parts) {
    const beat = 60 / p.bpm;
    for (let t = p.first ?? p.from; t < p.to - 1e-9; t += beat) {
      if (p.kick) { kicks.push(t); note(t, 60, KICK_AMP, 0.25); }
      if (p.offBass) note(t + beat / 2, 55, p.offBass, 0.18);
    }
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
} as const;
export type TrackName = keyof typeof TRACKS;
