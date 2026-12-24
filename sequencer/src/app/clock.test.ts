// The page's frame clock (review 28): a slow page gets its ticks one at a time with a rest between,
// never a backlog run back to back.
import { expect, it, vi } from 'vitest';
import { clockSource, restAfter } from './clock';

function worker() {
  const ticks: number[] = [];
  const w: { onmessage?: (e: { data: unknown }) => void } = {};
  new Function('postMessage', 'self', `with (self) { ${clockSource(25)} }`)(() => ticks.push(performance.now()), new Proxy(w, {
    has: (_, k) => k === 'onmessage',
    get: (o, k) => (k === 'onmessage' ? o.onmessage : undefined),
    set: (o, k, v) => { if (k === 'onmessage') o.onmessage = v; return true; },
  }));
  return { ticks, answer: (rest: number) => w.onmessage!({ data: rest }) };
}

it('a quick page gets 40 ticks a second; a slow one a tick after each frame and its rest', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const c = worker();
  // quick frames (5 ms): on the 25 ms beat
  for (let i = 0; i < 40; i++) { const n = c.ticks.length; vi.advanceTimersByTime(5); c.answer(restAfter(5)); while (c.ticks.length === n) vi.advanceTimersByTime(1); }
  const quick = c.ticks.slice(-40);
  expect((quick.at(-1)! - quick[0]) / 39).toBeCloseTo(25, 0);
  // slow frames (80 ms, the page busy): every 80 + 40 ms, nothing queued up behind them
  const from = c.ticks.length;
  for (let i = 0; i < 10; i++) { const n = c.ticks.length; vi.advanceTimersByTime(80); c.answer(restAfter(80)); while (c.ticks.length === n) vi.advanceTimersByTime(1); }
  const slow = c.ticks.slice(from);
  for (let i = 1; i < slow.length; i++) expect(slow[i] - slow[i - 1]).toBe(120);
  vi.useRealTimers();
});

it('a frame that never answers: the next tick 2 s later all the same', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const c = worker();
  expect(c.ticks.length).toBe(1);
  vi.advanceTimersByTime(1999);
  expect(c.ticks.length).toBe(1);
  vi.advanceTimersByTime(1);
  expect(c.ticks.length).toBe(2);
  vi.useRealTimers();
});

it('the rest: none after a quick frame, half a slow one, at most 100 ms', () => {
  expect([restAfter(10), restAfter(40), restAfter(1000)]).toEqual([0, 20, 100]);
});

it('the engine clock: the page\'s own until an e2e moves it on, and only forward', async () => {
  const { engineNow, engineShift, moveEngineClock } = await import('./clock');
  expect(engineShift()).toBe(0);
  expect(Math.abs(engineNow() - performance.now() / 1000)).toBeLessThan(0.05);
  moveEngineClock(10); moveEngineClock(-5); moveEngineClock(NaN);
  expect(engineShift()).toBe(10);
  expect(engineNow() - performance.now() / 1000).toBeCloseTo(10, 1);
});
