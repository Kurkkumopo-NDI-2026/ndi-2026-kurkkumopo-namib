export type Outcome = { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string };

export type Args = Readonly<Record<string, string | number>>;

export type CallTool = (code: string, tool: string, args: Args) => Promise<Outcome>;

export const SILENT_QG = "Le QG ne répond pas : réessayez dans un instant";
export const NO_QG = "Pas de QG branché sur ce serveur";
const TIMEOUT_MS = 6000;

interface Reply {
  readonly result?: { readonly content?: readonly { readonly text?: string }[]; readonly isError?: boolean };
  readonly error?: { readonly message?: string };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function outcomeOf(reply: Reply): Outcome {
  if (reply.error) {
    return { ok: false, error: reply.error.message ?? SILENT_QG };
  }
  const text = reply.result?.content?.[0]?.text ?? "";
  return reply.result?.isError ? { ok: false, error: text } : { ok: true, data: parsed(text) };
}

export function mcpCaller(backend: string, fetcher: typeof fetch = fetch): CallTool {
  return async (code, tool, args) => {
    try {
      const response = await fetcher(`${backend}/api/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-pairing-code": code },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return outcomeOf((await response.json()) as Reply);
    } catch {
      return { ok: false, error: SILENT_QG };
    }
  };
}

export const noHeadquarters: CallTool = async () => ({ ok: false, error: NO_QG });
