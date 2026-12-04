import { describe, expect, it } from "vitest";
import { Quota } from "./quota.js";

describe("Quota", () => {
  it("allows the limit in a window, then refuses until it is over", () => {
    const quota = new Quota(2, 1000);

    expect([quota.take("a", 0), quota.take("a", 10), quota.take("a", 999)]).toEqual([true, true, false]);
    expect(quota.take("a", 1000)).toBe(true);
  });

  it("counts each key on its own", () => {
    const quota = new Quota(1, 1000);

    expect(quota.take("a", 0)).toBe(true);
    expect(quota.take("b", 0)).toBe(true);
    expect(quota.take("a", 1)).toBe(false);
  });

  it("refuses everything with a limit of zero", () => {
    expect(new Quota(0, 1000).take("a", 0)).toBe(false);
  });

  it("sweeps the expired windows once many keys are counted", () => {
    const quota = new Quota(1, 1000);
    for (let key = 0; key < 1000; key += 1) {
      quota.take(String(key), key < 999 ? 0 : 500);
    }

    quota.take("late", 1200);

    expect(quota.size).toBe(2);
  });
});
