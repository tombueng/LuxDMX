// @vitest-environment happy-dom
// Review 16: the USB audio interface is pulled while a song plays. The timeline's clock is the
// AudioContext's (timeline/player.svelte.ts now()); when the context stops (suspended / interrupted
// / its clock frozen while the system moves the output), what happens to the show?
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow, settle } from './app.harness';

class FakeCtx {
  static last: FakeCtx;
  state: AudioContextState = 'running';
  currentTime = 0;
  onstatechange: ((e: Event) => void) | null = null;
  destination = {};
  listeners: Record<string, ((e: Event) => void)[]> = {};
  constructor() { FakeCtx.last = this; }
  resume() { return Promise.resolve(); }
  addEventListener(n: string, f: (e: Event) => void) { (this.listeners[n] ??= []).push(f); }
  createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
}

describe('audio device pulled mid-song', () => {
  it('a stalled / suspended audio clock is noticed and said (or the show falls back to the page clock)', async () => {
    (globalThis as any).AudioContext = FakeCtx;
    try {
      const { app, tick } = await freshApp();
      smallShow(app);
      const { ui } = await import('./ui/ui.svelte');
      // (sound on it, the crowd's: a timeline with none runs on the app's own clock, R49-1)
      app.show.timeline = { duration: 60, crowd: [{ id: 'k', at: 50, do: { do: 'crowd', mood: 'chatter', level: 0 } }], items: [{ id: 't1', at: 0.5, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } }, { id: 't2', at: 4, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } }] };
      await app.timeline.play();
      await settle(20);
      const ctx = FakeCtx.last;
      expect(app.timeline.playing).toBe(true);
      for (let i = 0; i < 40; i++) { ctx.currentTime += 0.025; tick(); }        // 1 s of song
      expect(app.status.L?.cue).toBe('c1');
      // the interface is pulled: the context is suspended (Safari: 'interrupted'), its clock stops
      ctx.state = 'suspended';
      ctx.onstatechange?.(new Event('statechange'));
      for (const f of ctx.listeners.statechange ?? []) f(new Event('statechange'));
      ui.toastText = '';
      for (let i = 0; i < 400; i++) tick();                                      // 10 s of the gig, clock frozen at 1.0
      const said = ui.said;
      // noticed within about 300 ms, said, and the show goes on on the page's clock: cue 2 comes
      expect(said).toMatch(/sound stopped/i);
      expect(app.timeline.playing).toBe(true);
      expect(app.timeline.soundLost).toBe(true);
      await new Promise((ok) => setTimeout(ok, 3200)); tick(); tick();
      expect(app.status.L?.cue, 'the timeline goes on: cue 2 at 4 s').toBe('c2');
    } finally { delete (globalThis as any).AudioContext; }
  }, 20000);
});
