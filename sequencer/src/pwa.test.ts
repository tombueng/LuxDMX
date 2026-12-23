// @vitest-environment happy-dom
// When an update is put in by itself (src/pwa.ts): only when the app is quiet (nothing playing or
// held, the show saved) and nobody is busy with it (hidden, or no key or click for a while).
import { describe, expect, it } from 'vitest';
import { readyToUpdate } from './pwa';

it('an update goes in only when quiet and nobody is at the keys; never while something plays', () => {
  expect(readyToUpdate(true, false, 120_000)).toBe(true);
  expect(readyToUpdate(true, false, 10_000)).toBe(false);          // (someone's busy with it)
  expect(readyToUpdate(true, true, 0)).toBe(true);                 // (in the background)
  expect(readyToUpdate(false, true, 1e9)).toBe(false);             // (a show playing: never)
  expect(readyToUpdate(false, false, 1e9)).toBe(false);
  expect(readyToUpdate(true, false, 0, 0)).toBe(true);
});

// Review 16: a hidden second tab mustn't put an update in while another tab plays
describe('otherTabPlays', () => {
  it('asks the other tabs; one that plays answers', async () => {
    const { otherTabPlays } = await import('./pwa');
    expect(await otherTabPlays(100)).toBe(false);                // nobody answers
    const other = new BroadcastChannel('luxdmx-sequencer');
    other.onmessage = (e) => { if (e.data?.anyPlaying) other.postMessage({ playsFor: e.data.anyPlaying }); };
    try { expect(await otherTabPlays(300)).toBe(true); } finally { other.close(); }
  });
});

// R27-11: stay on this version (a tour on one tested version)
describe('stay on this version', () => {
  it('kept in the browser, said in words; the build read from a service worker', async () => {
    const { holdUpdates, buildIn, updateNow, BUILD } = await import('./pwa');
    const { HOLD_UPDATES } = await import('./store/kept');
    expect(await holdUpdates(true)).toBe(`Staying on ${BUILD}: no update goes in until you say so (Update now, or switch this off)`);
    expect(HOLD_UPDATES.get()).toBe(true);
    expect(await holdUpdates(false)).toMatch(/come by themselves again/);
    expect(HOLD_UPDATES.get()).toBe(false);
    expect(buildIn("// x\nconst BUILD = '2026-12-23 10:00 abc123';\nconst PRECACHE = [];")).toBe('2026-12-23 10:00 abc123');
    expect(buildIn('const BUILD = "2026-12-23 11:00";')).toBe('2026-12-23 11:00');
    expect(buildIn('nothing')).toBeUndefined();
    expect(await updateNow()).toMatch(/not in development/);
  });
});
