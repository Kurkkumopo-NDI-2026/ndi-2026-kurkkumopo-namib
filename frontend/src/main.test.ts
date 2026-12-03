import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("renders the greeting into #app", async () => {
  const app = { textContent: "" };
  const querySelector = vi.fn(() => app);
  vi.stubGlobal("document", { querySelector });

  await import("./main");

  expect(querySelector).toHaveBeenCalledWith("#app");
  expect(app.textContent).toBe("Bonjour Namib !");
});
