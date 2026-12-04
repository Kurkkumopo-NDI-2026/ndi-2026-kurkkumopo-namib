import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { clientAddress } from "./address.js";

async function addressOf(trustProxy: boolean, headers: Record<string, string>, remoteAddress?: string) {
  const app = new Hono();
  app.get("/", (c) => c.text(clientAddress(trustProxy)(c)));
  const res = await app.request("/", { headers }, { incoming: { socket: { remoteAddress } } });
  return res.text();
}

describe("clientAddress", () => {
  it("reads the socket", async () => {
    await expect(addressOf(false, { "x-forwarded-for": "6.6.6.6" }, "10.0.0.1")).resolves.toBe("10.0.0.1");
  });

  it("reads the first forwarded address behind a trusted proxy", async () => {
    await expect(addressOf(true, { "x-forwarded-for": " 1.2.3.4 , 10.0.0.9" }, "10.0.0.1")).resolves.toBe("1.2.3.4");
  });

  it("falls back on the socket without the header", async () => {
    await expect(addressOf(true, {}, "10.0.0.1")).resolves.toBe("10.0.0.1");
  });

  it("names a socket without an address", async () => {
    await expect(addressOf(false, {})).resolves.toBe("unknown");
  });
});
