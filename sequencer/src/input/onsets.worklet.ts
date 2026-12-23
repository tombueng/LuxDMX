// The kick finder on the audio thread (an AudioWorklet): every sample of the input goes through
// OnsetDetector here, whatever the page is doing, and each onset goes to the page with its audio
// time. The page's poll used to look at the last 20 ms every 25 ms: a busy page looked late or not
// at all, and the follower wandered from 115 to 127 on a steady 128 (review 26).

import { OnsetDetector, type Sensitivity } from './onsets';

declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(); }
declare function registerProcessor(name: string, ctor: unknown): void;

const REPORT = 0.025;          // the loudness to the page this often (seconds)

class Onsets extends AudioWorkletProcessor {
  private d = new OnsetDetector(sampleRate);
  private mono = new Float32Array(128);
  private next = 0;
  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ sens?: Sensitivity }>) => { if (e.data.sens) this.d.sensitivity = e.data.sens; };
  }
  process(inputs: Float32Array[][]) {
    const chans = inputs[0];
    if (chans?.length) {
      const n = chans[0].length;
      if (this.mono.length !== n) this.mono = new Float32Array(n);
      const m = this.mono;
      if (chans.length === 1) m.set(chans[0]);
      else { m.fill(0); for (const c of chans) for (let i = 0; i < n; i++) m[i] += c[i] / chans.length; }
      const t0 = currentFrame / sampleRate;
      this.d.process(m, t0);
      for (const o of this.d.take()) this.port.postMessage({ k: 'on', t: o.t, s: o.strength });
      if (t0 >= this.next) { this.next = t0 + REPORT; this.port.postMessage({ k: 'lv', t: t0, level: this.d.level, loud: this.d.loud }); }
    }
    return true;
  }
}
registerProcessor('luxdmx-onsets', Onsets);
