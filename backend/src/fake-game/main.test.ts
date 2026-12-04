import { afterEach, expect, it, vi } from "vitest";

const socket = new EventTarget();
const connectFakeGame = vi.fn((_url: string, onPaired: (code: string) => void) => {
  onPaired("ABCDEF");
  return socket;
});
vi.mock("./client.js", () => ({ connectFakeGame }));

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  vi.resetModules();
});

it("connects to the given URL, prints the pairing code and fails once the link closes", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(process, "argv", "get").mockReturnValue(["node", "main.js", "ws://backend.test/api/link"]);

  await import("./main.js");

  expect(connectFakeGame).toHaveBeenCalledWith("ws://backend.test/api/link", expect.any(Function));
  expect(log).toHaveBeenCalledWith("Code d'appairage : ABCDEF");
  socket.dispatchEvent(new Event("close"));
  expect(process.exitCode).toBe(1);
});

it("connects to a local backend by default", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(process, "argv", "get").mockReturnValue(["node", "main.js"]);

  await import("./main.js");

  expect(connectFakeGame).toHaveBeenLastCalledWith("ws://localhost:8080/api/link", expect.any(Function));
});
