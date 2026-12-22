// Follow the music: listen to the microphone, find the kick drum (onsets.ts, on the audio thread in
// an AudioWorklet) and follow its beat (beatTracker.ts: the tempo and where the beats fall, held
// through a breakdown and a silence). Works for dance music and most bands.
// Nothing leaves the computer; the audio isn't recorded.

import { MIC_INPUT, MIC_SENS } from '../store/kept';
import { OnsetDetector, SILENT_RMS, type Onset, type Sensitivity } from './onsets';
import { BeatTracker } from './beatTracker';
// The browser's words ("NotAllowedError: Permission denied", "Not supported") said plainly, with what to do
export function micError(e: unknown): Error {
  const n = (e as DOMException)?.name;
  return new Error(n === 'NotAllowedError' || n === 'SecurityError' ? 'the browser said no to the microphone: click the icon left of the address, allow it, then tap ♪ again'
    : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'none is plugged in (or it is switched off in the computer\'s sound settings)'
    : n === 'NotReadableError' ? 'another program is using it (a call, the DAW): close that or pick another input'
    : n === 'NotSupportedError' ? 'this browser can\'t use one here (Chrome and Edge can, on https or this computer)'
    : (e as Error)?.message || 'it couldn\'t start');
}
// The sound inputs there are (names show once the microphone was allowed)
export async function micInputs(): Promise<{ id: string; label: string }[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` }));
}

export interface MusicState {
  bpm: number;           // the music's tempo (0: none found yet; held once found, through breakdowns and silence)
  confidence: number;    // how sure right now (0..1): low in a breakdown, the tempo and the beat held
  level: number;         // the bass's loudness 0..1 (the sound effects')
  beat: number;          // performance.now() of the last beat heard
  silent: boolean;       // the input has been silent for a while (SILENCE)
  holding: boolean;      // no beat heard lately (a breakdown): the beat runs on by itself
  tapped: number;        // performance.now() of the last tap that corrected it (0: none)
}
// a beat fell `ago` seconds before now (on the grid, after the fit: not the raw kick)
type BeatFn = (ago: number) => void;
export const SILENCE = 2.5;     // seconds under the floor before the input counts as silent
const HOLDING = 4;              // beats without one heard: holding

const IDLE: MusicState = { bpm: 0, confidence: 0, level: 0, beat: 0, silent: false, holding: false, tapped: 0 };

// The microphone side.
export class MusicListener {
  state: MusicState = { ...IDLE };
  onLost: () => void = () => {};
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private tracker = new BeatTracker();
  private sens: Sensitivity = 'normal';
  private starting: Promise<void> | null = null;
  private node: AudioWorkletNode | null = null;
  // where there's no AudioWorklet: an analyser with a long buffer, every new sample through the same detector
  private an: AnalyserNode | null = null;
  private det: OnsetDetector | null = null;
  private buf = new Float32Array(0);
  private seenTo = -1;
  private quietSince: number | null = null;
  private heardAt = -1;          // audio time of the newest message

  constructor(private onBeat: BeatFn, private onChange: (s: MusicState) => void, lost?: () => void) { if (lost) this.onLost = lost; }

  get running() { return !!this.ctx; }
  /** which way it hears (for the tests and the page's status): 'worklet' (the audio thread) or 'page' */
  get where(): 'worklet' | 'page' | '' { return this.node ? 'worklet' : this.an ? 'page' : ''; }

  // Twice in a row (a double click) is one listener.
  start(): Promise<void> {
    if (this.ctx) return Promise.resolve();
    this.starting ??= this.open().finally(() => { this.starting = null; });
    return this.starting;
  }
  private async open() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can\'t use a microphone here');
    // (the mixer's booth out on a USB interface rather than the laptop's mic: the input picked, if
    // it's still there; else the browser's own)
    const want = MIC_INPUT.get(), plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: want ? { ...plain, deviceId: { exact: want } } : plain }); }
    catch (e) { if (!want || (e as DOMException)?.name !== 'OverconstrainedError' && (e as DOMException)?.name !== 'NotFoundError') throw micError(e); try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: plain }); } catch (e2) { throw micError(e2); } }
    // (the input gone, a USB interface pulled: it stops and says so; it went on hearing silence, the
    // sound effects dark and the ♪ still lit, review 16)
    for (const tr of this.stream.getAudioTracks?.() ?? []) tr.addEventListener?.('ended', () => { if (this.stream?.getAudioTracks().includes(tr)) { this.stop(); this.onLost(); } });
    const ctx = new AudioContext();
    this.ctx = ctx;
    const src = ctx.createMediaStreamSource(this.stream);
    this.sens = MIC_SENS.get() as Sensitivity;
    this.tracker = new BeatTracker();
    this.quietSince = null; this.heardAt = -1; this.seenTo = -1;
    // the audio thread, where there is one; else the page looks at every new sample each frame
    if (ctx.audioWorklet) {
      try {
        const { default: url } = await import('./onsets.worklet.ts?worker&url');
        await ctx.audioWorklet.addModule(url);
        if (this.ctx !== ctx) return;          // (stopped meanwhile)
        const node = new AudioWorkletNode(ctx, 'luxdmx-onsets', { numberOfInputs: 1, numberOfOutputs: 0 });
        node.port.onmessage = (e) => this.heard(e.data);
        node.port.postMessage({ sens: this.sens });
        src.connect(node);
        this.node = node;
        return;
      } catch (e) { console.warn('follow the music: no audio thread, listening on the page', e); }
    }
    const an = ctx.createAnalyser();
    try { an.fftSize = 32768; } catch { an.fftSize = 2048; }    // (up to 0.7 s of samples: a late frame misses none)
    src.connect(an);
    this.buf = new Float32Array(an.fftSize);
    this.an = an;
    this.det = new OnsetDetector(ctx.sampleRate);
    this.det.sensitivity = this.sens;
  }
  setSensitivity(s: Sensitivity) {
    MIC_SENS.set(s); this.sens = s;
    this.node?.port.postMessage({ sens: s });
    if (this.det) this.det.sensitivity = s;
  }

  /** what the detector says (the worklet's messages; the tests say them too) */
  heard(m: { k: 'on'; t: number; s: number } | { k: 'lv'; t: number; level: number; loud: number }) {
    this.heardAt = Math.max(this.heardAt, m.t);
    if (m.k === 'on') this.onset({ t: m.t, strength: m.s });
    else this.loudness(m.t, m.level, m.loud);
  }
  private onset(o: Onset) {
    if (this.state.silent) return;
    const at = this.tracker.onset(o);
    if (at === null) return;
    this.state = { ...this.state, beat: performance.now() };
    this.onBeat(Math.max(0, this.audioNow() - at));
  }
  private loudness(t: number, level: number, loud: number) {
    const quiet = loud < SILENT_RMS[this.sens];
    if (!quiet) this.quietSince = null;
    else this.quietSince ??= t;
    const silent = this.quietSince !== null && t - this.quietSince >= SILENCE;
    if (silent && !this.state.silent) this.tracker.silence();
    this.state = { ...this.state, level, silent };
  }
  private audioNow() { return Math.max(this.ctx?.currentTime ?? 0, this.heardAt); }

  // Each frame (40 times a second, also in a background tab): the page's own listening where there's
  // no worklet, and the state for the screen.
  poll() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.an && this.det) {
      this.an.getFloatTimeDomainData(this.buf);
      const now = ctx.currentTime, sr = ctx.sampleRate;
      const n = Math.min(this.buf.length, this.seenTo < 0 ? Math.round(sr * 0.05) : Math.round((now - this.seenTo) * sr));
      if (n > 0) {
        this.det.process(this.buf.subarray(this.buf.length - n), now - n / sr);
        this.seenTo = now;
        for (const o of this.det.take()) this.heard({ k: 'on', t: o.t, s: o.strength });
        this.heard({ k: 'lv', t: now, level: this.det.level, loud: this.det.loud });
      } else if (this.seenTo < 0) this.seenTo = now;
    }
    const now = this.audioNow(), tr = this.tracker;
    tr.tick(now);
    const holding = tr.locked && !this.state.silent && tr.sinceHeard(now) > HOLDING * tr.period;
    this.state = { ...this.state, bpm: tr.bpm, confidence: tr.confidence, holding };
    this.onChange(this.state);
  }

  /**
   * The DJ taps while it listens: `beat` (performance seconds) is a beat, `period` the tapped tempo
   * (none: only where the beat is). Taken at once, the kicks near it fine-tune it from there.
   */
  tap(beat: number, period?: number) {
    if (!this.ctx) return;
    const ago = performance.now() / 1000 - beat;
    this.tracker.tapped(this.audioNow() - ago, period);
    if (!this.tracker.locked) return;
    this.state = { ...this.state, bpm: this.tracker.bpm, tapped: performance.now() };
    this.onBeat(ago);
    this.onChange(this.state);
  }
  /** half or twice the tempo (it read the wrong octave) */
  times(f: number) {
    this.tracker.times(f);
    this.state = { ...this.state, bpm: this.tracker.bpm, tapped: performance.now() };
    this.onChange(this.state);
  }

  stop() {
    this.an = null; this.det = null;
    if (this.node) { this.node.port.onmessage = null; try { this.node.disconnect(); } catch { /* gone */ } this.node = null; }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
    this.ctx = null; this.stream = null;
    this.tracker.reset();
    this.state = { ...IDLE };
    this.onChange(this.state);
  }
}
