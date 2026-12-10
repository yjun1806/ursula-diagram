// Time limits in the speed tests are set on a developer machine. Shared CI runners are slower and noisier, so
// there the limits are three times as wide: the tests still catch a change that makes the engine much slower.
export const slack = process.env.CI ? 3 : 1;
export const within = (ms: number): number => ms * slack;

/**
 * The quickest of `runs` timings of `work`, in ms. A single timing measures whatever else the machine is doing at
 * that moment; the quickest of several is close to what the work itself costs, so a limit holds on a busy machine
 * and still fails when the work has become slower.
 */
export function quickest(work: () => void, runs = 5): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const began = performance.now();
    work();
    best = Math.min(best, performance.now() - began);
  }
  return best;
}
