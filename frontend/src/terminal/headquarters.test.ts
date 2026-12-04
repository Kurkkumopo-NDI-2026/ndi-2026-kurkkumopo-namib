import { describe, expect, it } from "vitest";
import { mcpCaller, NO_QG, noHeadquarters, SILENT_QG } from "./headquarters";

function replying(body: unknown): { fetcher: typeof fetch; calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body));
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("mcpCaller", () => {
  it("calls a tool of the QG with the pairing code and reads its JSON", async () => {
    const { fetcher, calls } = replying({ result: { content: [{ type: "text", text: '{"day":2}' }] } });
    const outcome = await mcpCaller("https://qg.test", fetcher)("AB12CD", "lire_etat_mission", {});
    expect(outcome).toEqual({ ok: true, data: { day: 2 } });
    expect(calls[0].url).toBe("https://qg.test/api/mcp");
    expect(calls[0].init.headers).toMatchObject({ "x-pairing-code": "AB12CD" });
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ method: "tools/call", params: { name: "lire_etat_mission", arguments: {} } });
  });

  it("keeps a plain text answer as it is", async () => {
    const { fetcher } = replying({ result: { content: [{ type: "text", text: "pas du JSON" }] } });
    expect(await mcpCaller("https://qg.test", fetcher)("C", "t", {})).toEqual({ ok: true, data: "pas du JSON" });
  });

  it("gives back the refusal of the game", async () => {
    const { fetcher } = replying({ result: { content: [{ type: "text", text: "Liaison satellite coupée" }], isError: true } });
    expect(await mcpCaller("https://qg.test", fetcher)("C", "t", {})).toEqual({ ok: false, error: "Liaison satellite coupée" });
  });

  it("gives back the error of the backend, or says the QG is silent", async () => {
    const unknown = replying({ error: { message: "Aucun jeu MIRAGE n'est appairé à ce code" } });
    expect(await mcpCaller("https://qg.test", unknown.fetcher)("C", "t", {})).toEqual({ ok: false, error: "Aucun jeu MIRAGE n'est appairé à ce code" });
    const bare = replying({ error: {} });
    expect(await mcpCaller("https://qg.test", bare.fetcher)("C", "t", {})).toEqual({ ok: false, error: SILENT_QG });
    const empty = replying({ result: {} });
    expect(await mcpCaller("https://qg.test", empty.fetcher)("C", "t", {})).toEqual({ ok: true, data: "" });
  });

  it("says the QG is silent when the network fails", async () => {
    const failing = (async () => {
      throw new Error("réseau");
    }) as unknown as typeof fetch;
    expect(await mcpCaller("https://qg.test", failing)("C", "t", {})).toEqual({ ok: false, error: SILENT_QG });
  });

  it("uses the real fetch by default", () => {
    expect(mcpCaller("https://qg.test")).toBeTypeOf("function");
  });
});

describe("noHeadquarters", () => {
  it("says no QG is plugged in", async () => {
    expect(await noHeadquarters("C", "t", {})).toEqual({ ok: false, error: NO_QG });
  });
});
