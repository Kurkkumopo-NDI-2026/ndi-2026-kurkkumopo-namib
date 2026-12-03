import { describe, expect, it } from "vitest";
import { heightAt } from "./terrain";

describe("heightAt", () => {
  it("keeps the camp area flat", () => {
    expect(heightAt(0, 0)).toBe(0);
    expect(heightAt(6.5, 2.5)).toBe(0);
    expect(heightAt(-9, 9)).toBe(0);
    expect(heightAt(19, 5)).toBe(0);
  });

  it("raises dunes away from the camp", () => {
    expect(heightAt(60, 60)).toBeGreaterThan(2);
  });

  it("is deterministic", () => {
    expect(heightAt(-27, 30)).toBe(heightAt(-27, 30));
  });

  it("stays within a plausible dune height", () => {
    for (let x = -150; x <= 150; x += 15) {
      for (let z = -150; z <= 150; z += 15) {
        const h = heightAt(x, z);
        expect(h).toBeGreaterThan(-4);
        expect(h).toBeLessThan(17);
      }
    }
  });
});
