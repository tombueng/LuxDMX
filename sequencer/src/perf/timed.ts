// For the speed tests: what one call of `work` costs in ms, the best of short runs, run again until
// one is under `budget` (at most `tries` runs). Another busy process on the machine (the e2e, a
// build) makes some runs slow, not all of them; a real slowdown is slow in every run, and fails.
// A quiet machine is done after the first run.
export function bestUnder(work: () => void, budget: number, opt: { runs?: number; tries?: number } = {}): number {
  const runs = opt.runs ?? 20, tries = opt.tries ?? 40;
  let best = Infinity;
  for (let k = 0; k < tries && best >= budget; k++) {
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) work();
    best = Math.min(best, (performance.now() - t0) / runs);
  }
  return best;
}
