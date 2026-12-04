import { describe, expect, it } from "vitest";
import { normalizeCode, pairingCode } from "./pairing.js";

describe("pairingCode", () => {
  it("draws six readable symbols from the random bytes", () => {
    expect(pairingCode((size) => Uint8Array.from({ length: size }, (_, i) => i * 31))).toBe("A98765");
  });
});

describe("normalizeCode", () => {
  it("ignores case and spaces", () => {
    expect(normalizeCode("  a9z8y7 ")).toBe("A9Z8Y7");
  });
});
