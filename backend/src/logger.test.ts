import { afterEach, describe, expect, it, vi } from "vitest";
import { levelForStatus, log } from "./logger.js";

function captured(spy: { mock: { calls: unknown[][] } }) {
  return JSON.parse(String(spy.mock.calls[0][0]));
}

describe("log", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("writes one JSON line to stdout", () => {
    vi.useFakeTimers({ now: new Date("2026-12-04T02:00:00Z") });
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    log("info", "api", "hello", { path: "/x" });

    expect(String(out.mock.calls[0][0]).endsWith("\n")).toBe(true);
    expect(captured(out)).toEqual({
      time: "2026-12-04T02:00:00.000Z",
      level: "info",
      component: "api",
      msg: "hello",
      path: "/x",
    });
  });

  it("writes warnings to stdout", () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    log("warn", "api", "careful");

    expect(captured(out)).toMatchObject({ level: "warn", msg: "careful" });
  });

  it("writes errors to stderr", () => {
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    log("error", "db", "boom");

    expect(captured(err)).toMatchObject({ level: "error", component: "db", msg: "boom" });
  });
});

describe("levelForStatus", () => {
  it.each([
    [200, "info"],
    [304, "info"],
    [404, "warn"],
    [499, "warn"],
    [500, "error"],
    [503, "error"],
  ])("maps %i to %s", (status, level) => {
    expect(levelForStatus(status)).toBe(level);
  });
});
