import { expect, it, vi } from "vitest";

const start = vi.fn();
vi.mock("./server.js", () => ({ start }));

it("starts the server", async () => {
  await import("./index.js");
  expect(start).toHaveBeenCalledOnce();
});
