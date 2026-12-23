// @vitest-environment happy-dom
// Review 16: "follow the music" listens to the booth out on a USB interface; the interface is pulled.
import { describe, expect, it } from 'vitest';
import { MusicListener } from './input/audio';

class Track extends EventTarget { kind = 'audio'; readyState: MediaStreamTrackState = 'live'; onended: unknown = null; stop() { this.readyState = 'ended'; } }

describe('the USB input goes away while following the music', () => {
  it('the listener notices the track ended (says so / falls back), instead of listening to silence for good', async () => {
    const track = new Track();
    let loud = true;
    const stream = { getTracks: () => [track], getAudioTracks: () => [track], addEventListener() {}, oninactive: null } as unknown as MediaStream;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream }, configurable: true });
    const node = () => ({ connect(n: unknown) { return n; }, type: '', frequency: { value: 0 }, Q: { value: 0 } });
    // (no AudioWorklet here: the page listens itself, through an analyser; the clock moves on 25 ms a look)
    (globalThis as any).AudioContext = class { sampleRate = 48000; t = 0; get currentTime() { return (this.t += 0.025); } createMediaStreamSource = node; createBiquadFilter = node;
      createAnalyser() { return { fftSize: 2048, connect: (n: unknown) => n, getFloatTimeDomainData(b: Float32Array) { b.fill(loud ? 0.3 : 0); } }; } close() {} };
    try {
      let changed = 0;
      let lost = 0;
      const l = new MusicListener(() => {}, () => { changed++; }, () => { lost++; });
      await l.start();
      for (let i = 0; i < 10; i++) l.poll();
      expect(l.state.level).toBeGreaterThan(0.5);
      // pulled: the browser ends the track, the analyser hears zeros from now on
      loud = false; track.readyState = 'ended'; track.dispatchEvent(new Event('ended'));
      for (let i = 0; i < 40; i++) l.poll();
      expect({ running: l.running, level: l.state.level }).toEqual({ running: false, level: 0 });
    } finally { delete (globalThis as any).AudioContext; }
  });
});
