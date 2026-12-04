import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUrl, browserPost, quietly } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiUrl", () => {
  it("stays on the page's origin without a backend", () => {
    expect(apiUrl(undefined, "/api/runs")).toBe("/api/runs");
    expect(apiUrl("", "/api/runs")).toBe("/api/runs");
  });

  it("joins the backend and the path, with or without a final slash", () => {
    expect(apiUrl("http://backend:8080", "/api/runs")).toBe("http://backend:8080/api/runs");
    expect(apiUrl("http://backend:8080/", "/api/runs")).toBe("http://backend:8080/api/runs");
  });
});

describe("browserPost", () => {
  it("sends JSON and survives the page closing", async () => {
    const fetch = vi.fn(async () => ({ status: 204 }));
    vi.stubGlobal("fetch", fetch);

    await browserPost("/api/runs", "{}");

    expect(fetch).toHaveBeenCalledWith("/api/runs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      keepalive: true,
    });
  });
});

describe("quietly", () => {
  it("passes the answer on", async () => {
    await expect(quietly(async () => "sent", "/x", "{}")).resolves.toBe("sent");
  });

  it("swallows a rejection and a throw", async () => {
    await expect(quietly(() => Promise.reject(new Error("offline")), "/x", "{}")).resolves.toBeNull();
    await expect(
      quietly(
        () => {
          throw new TypeError("fetch is not defined");
        },
        "/x",
        "{}",
      ),
    ).resolves.toBeNull();
  });
});
