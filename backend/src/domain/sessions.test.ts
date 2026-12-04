import { describe, expect, it } from "vitest";
import { SESSION_TTL_MS, Sessions } from "./sessions.js";

function sessions() {
  let now = 0;
  let fill = 0;
  const store = new Sessions(
    (size) => new Uint8Array(size).fill(fill++),
    () => now,
  );
  return { store, wait: (ms: number) => (now += ms) };
}

describe("Sessions", () => {
  it("gives a random url-safe token, valid until it expires", () => {
    const { store, wait } = sessions();

    const token = store.create();

    expect(token).toBe("A".repeat(32));
    expect(store.isValid(token)).toBe(true);
    wait(SESSION_TTL_MS);
    expect(store.isValid(token)).toBe(false);
  });

  it("knows no other token", () => {
    expect(sessions().store.isValid("forged")).toBe(false);
  });

  it("forgets the expired tokens when it gives a new one", () => {
    const { store, wait } = sessions();
    store.create();
    wait(SESSION_TTL_MS / 2);
    const kept = store.create();
    wait(SESSION_TTL_MS / 2);

    store.create();

    expect(store.size).toBe(2);
    expect(store.isValid(kept)).toBe(true);
  });
});
