// @vitest-environment happy-dom
// Round 51 on a theatre night: GO in Blackout ends it with the cue's fade, said (R51-3, it was a snap
// of the whole look); Release on a play says what the next GO plays, and that GO says it too (R51-2:
// the Preset brought the house lights up mid-show); a cue gone to by number or Ctrl+K is a quiet
// jump that says where GO goes next (R51-6).
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
type H = Awaited<ReturnType<typeof freshApp>>;

async function night() {
  const h = await freshApp();
  smallShow(h.app);
  const s = h.app.show;
  s.cueLists.push({ id: 'H', name: 'House lights', end: 'stop', cues: [{ id: 'h1', name: 'Up', values: { p2: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
  const l = s.cueLists[0];
  l.play = true;
  l.cues = [
    { id: 'c0', name: 'Preset', values: { p1: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' }, actions: [{ do: 'start', list: 'H' }] },
    { id: 'c1', name: 'Curtain up', values: { p1: { intensity: 1 } }, fade: 4, advance: { mode: 'manual' } },
    { id: 'c2', name: 'Storm', values: { p1: { intensity: 0.6 } }, fade: 0, advance: { mode: 'manual' } },
  ] as never;
  h.app.checkpoint();
  const { ui } = await import('./ui/ui.svelte');
  return { ...h, ui };
}
const go = (h: H) => { (h.app as any).lastGo = { id: '', at: -1e9 }; h.app.go('L'); };
const micro = () => new Promise((r) => setTimeout(r, 0));

describe('a theatre night, round 51', { timeout: 30000 }, () => {
  it('GO in Blackout: the master comes up from dark over the cue\'s fade, and it says so', async () => {
    const h = await night();
    go(h); h.tick();
    h.app.setBlackout(true);
    go(h);
    expect(h.app.blackout).toBe(false);
    expect(h.app.grandMaster).toBe(0);                   // (dark at the GO's own frame, not a snap of the look)
    expect(h.app.engine.grandMaster).toBe(0);            // (and the output thread's, sent with Blackout off: no frame at full)
    await micro();
    expect(h.app.gmFade).toMatchObject({ from: 0, to: 1, dur: 4000 });
    expect(h.ui.said).toContain('Blackout ended: 2. Curtain up comes up over 4 s');
  });

  it('a cue with no fade of its own comes up over a second', async () => {
    const h = await night();
    go(h); go(h); h.tick();
    h.app.setBlackout(true);
    go(h);
    await micro();
    expect(h.app.gmFade?.dur).toBe(1000);
    expect(h.ui.said).toContain('Blackout ended: 3. Storm comes up over 1 s');
  });

  it('Release on a play says what the next GO plays, and that GO says it again', async () => {
    const h = await night();
    go(h); go(h); h.tick();
    h.app.show.cueLists[0].releaseTime = 0.1;
    h.app.release('L');
    expect(h.ui.said).toContain('Once it\'s out, the next GO plays 1. Preset, from the top: it starts House lights');
    for (let i = 0; i < 100 && h.app.engine.status('L').running; i++) { await new Promise((r) => setTimeout(r, 10)); h.tick(); }
    expect(h.app.engine.status('L').running).toBe(false);
    go(h);
    expect(h.ui.said).toContain('GO after Release: 1. Preset, from the top: it starts House lights');
  });

  it('a cue gone to by number is a jump, said with what GO plays next', async () => {
    const h = await night();
    go(h); h.tick();
    expect(h.app.jumpSaid('L', 1)).toBe('Jumped to 2. Curtain up. GO plays 3. Storm');
    expect(h.app.engine.status('L').index).toBe(1);
    expect(h.app.jumpSaid('L', 2)).toBe('Jumped to 3. Storm. That is the last cue');
    expect(h.app.jumpSaid('L', 9)).toBe('Moods has no such cue');
  });
});
