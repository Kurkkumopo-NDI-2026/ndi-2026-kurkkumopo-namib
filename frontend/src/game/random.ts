/** One random number and the seed to draw the next one with. */
export interface Draw {
  /** From 0 included to 1 excluded. */
  readonly value: number;
  readonly seed: number;
}

/**
 * Draws a random number from a seed (mulberry32). The same seed always gives the same draws,
 * so a mission replays the same way for the demo and for the tests.
 */
export function draw(seed: number): Draw {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let mixed = Math.imul(next ^ (next >>> 15), next | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return { value: ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32, seed: next };
}
