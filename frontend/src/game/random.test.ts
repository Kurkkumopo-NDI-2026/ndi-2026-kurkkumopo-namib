import { describe, expect, it } from "vitest";
import { draw } from "./random";

function draws(seed: number, count: number): number[] {
  const values: number[] = [];
  let current = seed;
  for (let index = 0; index < count; index += 1) {
    const next = draw(current);
    values.push(next.value);
    current = next.seed;
  }
  return values;
}

describe("draw", () => {
  it("gives the same numbers for the same seed", () => {
    expect(draws(2019, 5)).toEqual(draws(2019, 5));
  });

  it("gives other numbers for another seed", () => {
    expect(draws(2019, 5)).not.toEqual(draws(2020, 5));
  });

  it("stays from 0 included to 1 excluded", () => {
    for (const value of draws(7, 500)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("spreads its numbers over the whole range", () => {
    const values = draws(42, 2000);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(mean).toBeCloseTo(0.5, 1);
    expect(Math.min(...values)).toBeLessThan(0.01);
    expect(Math.max(...values)).toBeGreaterThan(0.99);
  });

  it("hands over a whole seed for the next draw", () => {
    const { seed } = draw(4294967295);
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
  });
});
