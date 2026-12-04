import { describe, expect, it, vi } from "vitest";
import {
  type ErrorEventLike,
  errorReport,
  installErrorReporting,
  type RejectionEventLike,
  rejectionReport,
  REPEAT_MILLISECONDS,
  REPORTS_PER_SESSION,
} from "./errors";

function fakeWindow() {
  const listeners: Record<string, (event: never) => void> = {};
  const target = {
    addEventListener: (type: string, listener: (event: never) => void) => {
      listeners[type] = listener;
    },
  };
  return {
    target,
    error: (event: ErrorEventLike) => listeners.error(event as never),
    rejection: (event: RejectionEventLike) => listeners.unhandledrejection(event as never),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("errorReport", () => {
  it("keeps the message, the place and the stack of the error", () => {
    const error = new TypeError("mission.objectives is undefined");

    expect(errorReport({ message: "Uncaught TypeError", filename: "/assets/index.js", lineno: 12, colno: 34, error }, "/")).toEqual({
      kind: "error",
      message: "Uncaught TypeError",
      page: "/",
      source: "/assets/index.js",
      line: 12,
      column: 34,
      stack: error.stack,
    });
  });

  it("falls back on the error itself, then on a generic message", () => {
    expect(errorReport({ error: new RangeError("too far") }, "/").message).toBe("RangeError: too far");
    expect(errorReport({ error: "plain text" }, "/").message).toBe("plain text");
    expect(errorReport({ error: "" }, "/")).toEqual({
      kind: "error",
      message: "Unknown error",
      page: "/",
      source: undefined,
      line: undefined,
      column: undefined,
      stack: undefined,
    });
  });

  it("cuts what the backend would refuse", () => {
    const error = new Error("x");
    error.stack = "s".repeat(5000);
    const report = errorReport({ message: "m".repeat(900), filename: "f".repeat(900), error }, "p".repeat(900));

    expect(report.message).toHaveLength(500);
    expect(report.source).toHaveLength(300);
    expect(report.page).toHaveLength(200);
    expect(report.stack).toHaveLength(2000);
  });
});

describe("rejectionReport", () => {
  it("describes the reason of the rejection", () => {
    const reason = new Error("socket closed");

    expect(rejectionReport({ reason }, "/")).toEqual({
      kind: "unhandledrejection",
      message: "Error: socket closed",
      page: "/",
      stack: reason.stack,
    });
    expect(rejectionReport({ reason: 42 }, "/").message).toBe("Unhandled rejection");
    expect(rejectionReport({ reason: "" }, "/").message).toBe("Unhandled rejection");
  });
});

describe("installErrorReporting", () => {
  function install() {
    const page = fakeWindow();
    const post = vi.fn(async () => ({ status: 204 }));
    let now = 0;
    installErrorReporting(page.target, post, "/api/client-errors", () => now, () => "/");
    const sent = () => post.mock.calls.map((call) => JSON.parse((call as unknown as [string, string])[1]));
    return { ...page, post, sent, later: (ms: number) => (now += ms) };
  }

  it("posts errors and rejected promises to the backend", async () => {
    const { error, rejection, post, sent } = install();

    error({ message: "boom" });
    rejection({ reason: new Error("lost") });
    await flush();

    expect(post).toHaveBeenCalledWith("/api/client-errors", expect.any(String));
    expect(sent()).toEqual([
      expect.objectContaining({ kind: "error", message: "boom", page: "/" }),
      expect.objectContaining({ kind: "unhandledrejection", message: "Error: lost" }),
    ]);
  });

  it("sends the same error once per period, not on every frame", async () => {
    const { error, sent, later } = install();

    error({ message: "boom" });
    error({ message: "boom" });
    later(REPEAT_MILLISECONDS);
    error({ message: "boom" });
    await flush();

    expect(sent()).toHaveLength(2);
  });

  it("stops after the reports of a session", async () => {
    const { error, sent } = install();

    for (let index = 0; index < REPORTS_PER_SESSION + 5; index += 1) error({ message: `boom ${index}` });
    await flush();

    expect(sent()).toHaveLength(REPORTS_PER_SESSION);
  });

  it("never throws when the report cannot leave", async () => {
    const page = fakeWindow();
    installErrorReporting(page.target, () => Promise.reject(new Error("offline")), "/x", () => 0, () => "/");

    expect(() => page.error({ message: "boom" })).not.toThrow();
    await flush();
  });
});
