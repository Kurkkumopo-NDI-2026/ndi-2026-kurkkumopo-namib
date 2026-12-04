import { describe, expect, it, vi } from "vitest";
import type { CompletionRequest } from "../domain/inference.js";
import type { Schedule } from "../domain/ports.js";
import { functionTools, findTool } from "../domain/tools.js";
import { upstreamInference, type UpstreamConfig } from "./inference.js";

const CONFIG: UpstreamConfig = {
  url: "http://inference.test/v1//",
  model: "small-model",
  apiKey: "",
  maxTokens: 120,
  timeoutMs: 8000,
};

const REQUEST: CompletionRequest = {
  messages: [{ role: "user", content: "Combien d'eau ?" }],
  tools: [],
};

/** A schedule that never fires on its own: `fire` runs what was scheduled. */
function heldSchedule() {
  const runs: (() => void)[] = [];
  const cancel = vi.fn();
  const schedule: Schedule = (_ms, run) => {
    runs.push(run);
    return cancel;
  };
  return { schedule, cancel, fire: () => runs.forEach((run) => run()) };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function choice(message: object) {
  return { choices: [{ message }] };
}

describe("upstreamInference", () => {
  it("posts the conversation to chat/completions and reads the text", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json(choice({ content: "12 litres." })));
    const { schedule, cancel } = heldSchedule();

    const result = await upstreamInference(CONFIG, fetchFn, schedule)(REQUEST);

    expect(result).toEqual({ ok: true, completion: { text: "12 litres.", toolCall: null } });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("http://inference.test/v1/chat/completions");
    expect(init?.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "small-model",
      messages: REQUEST.messages,
      max_tokens: 120,
      temperature: 0.2,
    });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("sends the key as a bearer token and the tools when there are some", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      json(
        choice({
          content: null,
          tool_calls: [{ function: { name: "basculer_veille", arguments: '{"appareil":"lab","veille":true}' } }],
        }),
      ),
    );
    const tools = functionTools([findTool("basculer_veille")!]);

    const result = await upstreamInference({ ...CONFIG, apiKey: "test-key" }, fetchFn, heldSchedule().schedule)({
      ...REQUEST,
      tools,
    });

    expect(result).toEqual({
      ok: true,
      completion: { text: null, toolCall: { name: "basculer_veille", arguments: '{"appareil":"lab","veille":true}' } },
    });
    const init = fetchFn.mock.calls[0][1];
    expect(init?.headers).toEqual({ "content-type": "application/json", authorization: "Bearer test-key" });
    expect(JSON.parse(String(init?.body))).toMatchObject({ tools, tool_choice: "auto" });
  });

  it("reports a refusal with its status and the start of its body", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response("x".repeat(400), { status: 429 }));

    const result = await upstreamInference(CONFIG, fetchFn, heldSchedule().schedule)(REQUEST);

    expect(result).toEqual({ ok: false, failure: "rejected", detail: `429 ${"x".repeat(300)}` });
  });

  it.each([
    ["no choice", json({ choices: [] })],
    ["not JSON", new Response("<html>", { status: 200 })],
  ])("reports a reply with %s as malformed", async (_, response) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response);

    const result = await upstreamInference(CONFIG, fetchFn, heldSchedule().schedule)(REQUEST);

    expect(result).toMatchObject({ ok: false, failure: "malformed" });
  });

  it("reports an unreachable endpoint", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));

    const result = await upstreamInference(CONFIG, fetchFn, heldSchedule().schedule)(REQUEST);

    expect(result).toEqual({ ok: false, failure: "unavailable", detail: "TypeError: fetch failed" });
  });

  it("aborts the call at the deadline", async () => {
    const { schedule, fire } = heldSchedule();
    const fetchFn = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );

    const pending = upstreamInference(CONFIG, fetchFn, schedule)(REQUEST);
    fire();

    await expect(pending).resolves.toMatchObject({ ok: false, failure: "timeout" });
  });
});
