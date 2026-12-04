import { z } from "zod";
import type { Completion, Inference, InferenceResult } from "../domain/inference.js";
import type { Schedule } from "../domain/ports.js";

export interface UpstreamConfig {
  /** Base of an OpenAI-compatible endpoint, `/v1` included. */
  readonly url: string;
  readonly model: string;
  /** Sent as a bearer token when not empty. It never leaves the backend. */
  readonly apiKey: string;
  readonly maxTokens: number;
  readonly timeoutMs: number;
}

/** Low, so that MIRA sticks to the state she is given. */
const TEMPERATURE = 0.2;
/** Enough of an error body to tell what went wrong, not enough to flood the logs. */
const DETAIL_CHARS = 300;

const reply = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(z.object({ function: z.object({ name: z.string(), arguments: z.string() }) }))
            .nullish(),
        }),
      }),
    )
    .min(1),
});

function completionOf(body: unknown): Completion | null {
  const parsed = reply.safeParse(body);
  if (!parsed.success) {
    return null;
  }
  const { content, tool_calls: calls } = parsed.data.choices[0].message;
  const call = calls?.[0]?.function;
  return { text: content ?? null, toolCall: call ? { name: call.name, arguments: call.arguments } : null };
}

function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === "/") {
    end -= 1;
  }
  return url.slice(0, end);
}

/** A client of `POST {url}/chat/completions`, with plain `fetch` and a deadline for the whole call. */
export function upstreamInference(config: UpstreamConfig, fetchFn: typeof fetch, schedule: Schedule): Inference {
  const endpoint = `${withoutTrailingSlashes(config.url)}/chat/completions`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  // Left out when unset: a local server authenticates nothing, and some refuse an empty bearer.
  if (config.apiKey !== "") {
    headers.authorization = `Bearer ${config.apiKey}`;
  }

  return async ({ messages, tools }): Promise<InferenceResult> => {
    const controller = new AbortController();
    const cancel = schedule(config.timeoutMs, () => controller.abort());
    const body = {
      model: config.model,
      messages,
      max_tokens: config.maxTokens,
      temperature: TEMPERATURE,
      ...(tools.length > 0 ? { tools, tool_choice: "auto" } : {}),
    };
    try {
      const response = await fetchFn(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const text = await response.text();
        return { ok: false, failure: "rejected", detail: `${response.status} ${text.slice(0, DETAIL_CHARS)}` };
      }
      const completion = completionOf(await response.json().catch(() => null));
      return completion
        ? { ok: true, completion }
        : { ok: false, failure: "malformed", detail: "no choice of a known shape" };
    } catch (error) {
      const failure = controller.signal.aborted ? "timeout" : "unavailable";
      return { ok: false, failure, detail: String(error) };
    } finally {
      cancel();
    }
  };
}
