// @vitest-environment happy-dom
// R52-5: the parts not fetched yet are warmed only when the page is really idle (an idle moment with
// time in it, the load chip not busy), never forced by a timeout; after the first minutes they come
// anyway. (A never-idle demo at 6x ran one part's code every 5 s through the first minutes.)
import { afterEach, describe, expect, it, vi } from 'vitest';

type Ric = (cb: (d: { timeRemaining(): number; didTimeout: boolean }) => void, o?: { timeout?: number }) => number;
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
async function setUp(idleMs: number) {
  vi.resetModules();
  vi.useFakeTimers();
  // (an idle callback: at once with idleMs of time, or after its timeout with none, as a busy page gives it)
  const ric: Ric = (cb, o) => (idleMs > 0 ? setTimeout(() => cb({ timeRemaining: () => idleMs, didTimeout: false }), 50) as unknown as number
    : (o?.timeout ? setTimeout(() => cb({ timeRemaining: () => 0, didTimeout: true }), o.timeout) as unknown as number : 0));
  vi.stubGlobal('requestIdleCallback', ric);
  (window as unknown as { requestIdleCallback: Ric }).requestIdleCallback = ric;
  const m = await import('./lazy.svelte');
  const { load } = await import('../perf/load.svelte');
  let fetched = 0;
  const parts = [1, 2, 3].map(() => m.lazy(async () => { fetched++; return { default: (() => {}) as never }; }));
  return { m, load, parts, fetched: () => fetched };
}

describe('warming the lazy parts (R52-5)', () => {
  it('a quiet page: one after another in its idle moments', async () => {
    const { m, fetched } = await setUp(30);
    m.warmParts(100, 180_000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetched()).toBe(3);
  });
  it('a page that is never idle: nothing in the first minutes, then they come', async () => {
    const { m, fetched } = await setUp(0);
    m.warmParts(100, 180_000);
    await vi.advanceTimersByTimeAsync(170_000);
    expect(fetched()).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetched()).toBe(3);
  });
  it('idle moments, but the load chip says busy: it waits too', async () => {
    const { m, load, fetched } = await setUp(30);
    load.cpu = 85;
    m.warmParts(100, 180_000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetched()).toBe(0);
    load.cpu = 10;
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetched()).toBe(3);
  });
});
