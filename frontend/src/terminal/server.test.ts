import { type AddressInfo, connect } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { pause, terminalServer } from "./server";
import { Sessions } from "./sessions";
import { LIVE_FRAMES } from "./live";

const servers: ReturnType<typeof terminalServer>[] = [];

async function start(): Promise<string> {
  const server = terminalServer({ sessions: new Sessions(), now: () => 0, wait: async () => undefined });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close();
  }
});

describe("terminalServer", () => {
  it("answers curl with plain text in UTF-8, the site's address in its commands", async () => {
    const url = await start();
    const response = await fetch(`${url}/?color=0`, { headers: { "x-forwarded-proto": "https" } });
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const body = await response.text();
    expect(body).toContain(`curl ${url.replace("http:", "https:")}/passer`);
    expect(body).not.toContain("\u001b[");
  });

  it("colours by default", async () => {
    const url = await start();
    expect(await (await fetch(url)).text()).toContain("\u001b[");
  });

  it("keeps the game of a client from one command to the next", async () => {
    const url = await start();
    const headers = { "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
    await fetch(`${url}/passer`, { headers });
    const body = await (await fetch(`${url}/pupitre`, { method: "POST", headers, body: "commande=eco" })).text();
    expect(body).toContain("✔ ");
    const other = await (await fetch(`${url}/pupitre`, { method: "POST", body: "commande=groupe" })).text();
    expect(other).toContain("Pas maintenant");
  });

  it("asks the QG of the server for the game of the site", async () => {
    const server = terminalServer({ now: () => 0, headquarters: async () => ({ ok: false, error: "QG de test" }) });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    expect(await (await fetch(`${url}/qg?color=0`, { method: "POST", body: "code=AB12CD" })).text()).toContain("QG de test");
  });

  it("answers an unknown path with a 404", async () => {
    const url = await start();
    expect((await fetch(`${url}/quiz`)).status).toBe(404);
  });

  it("streams the live drone feed", async () => {
    const url = await start();
    const body = await (await fetch(`${url}/drone/live?color=0`)).text();
    expect(body).toContain(`image ${LIVE_FRAMES}/${LIVE_FRAMES}`);
  });

  it("names the site localhost for a client that gives no host", async () => {
    const url = new URL(await start());
    const socket = connect(Number(url.port), url.hostname);
    socket.end("GET /?color=0 HTTP/1.0\r\n\r\n");
    let reply = "";
    for await (const chunk of socket) {
      reply += String(chunk);
    }
    expect(reply).toContain("curl http://localhost/passer");
  });

  it("waits for real between frames by default", async () => {
    expect(terminalServer()).toBeDefined();
    await expect(pause(1)).resolves.toBeUndefined();
  });
});
