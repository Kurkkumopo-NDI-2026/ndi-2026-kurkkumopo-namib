import { describe, expect, it } from "vitest";
import { greet } from "./greet";

describe("greet", () => {
  it("greets by name", () => {
    expect(greet("  Namib ")).toBe("Bonjour Namib !");
  });

  it("falls back when name is blank", () => {
    expect(greet("   ")).toBe("Bonjour !");
  });
});
