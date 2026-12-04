import { describe, expect, it } from "vitest";
import { heightAt as relief } from "../game/relief";
import { heightAt } from "./terrain";

describe("heightAt", () => {
  it("is the relief of the territory, flat at the camp", () => {
    expect(heightAt).toBe(relief);
    expect(heightAt(0, 0)).toBe(0);
  });
});
