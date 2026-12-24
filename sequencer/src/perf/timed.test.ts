// The speed tests' timer (timed.ts): a busy moment on the machine is tried again, a real slowdown fails.
import { afterEach, expect, it, vi } from 'vitest';
import { bestUnder } from './timed';

afterEach(() => vi.restoreAllMocks());

it('slow for two runs (the machine busy), then quick: the quick cost, and it stops there', () => {
  let t = 0, calls = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => t);
  const ms = bestUnder(() => { t += calls++ < 40 ? 5 : 0.5; }, 2, { runs: 20 });
  expect(ms).toBeCloseTo(0.5, 6);
  expect(calls).toBe(60);
});
it('slow every time: the cost over the budget after all its tries', () => {
  let t = 0, calls = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => t);
  expect(bestUnder(() => { t += 5; calls++; }, 2, { runs: 10, tries: 7 })).toBe(5);
  expect(calls).toBe(70);
});
