import type { MissionSnapshot } from "./snapshot";

/** What the gateway answered: a short answer, an order MIRA proposes, or a fallback to her scripted replies. */
export type GatewayReply =
  | { readonly kind: "answer"; readonly text: string }
  | { readonly kind: "tool"; readonly tool: string; readonly args: unknown }
  | { readonly kind: "fallback" };

/** The part of `fetch` the gateway uses. */
export type Fetcher = (
  url: string,
  init: {
    readonly method: "POST";
    readonly headers?: Readonly<Record<string, string>>;
    readonly body?: string;
    readonly signal: AbortSignal;
  },
) => Promise<{ readonly status: number; json(): Promise<unknown> }>;

/** Runs `run` once `milliseconds` have passed. */
export type Delay = (milliseconds: number, run: () => void) => void;

export interface Gateway {
  /** Asks MIRA through the backend. Never rejects: any trouble, the timeout included, gives a fallback. */
  ask(question: string, snapshot: MissionSnapshot): Promise<GatewayReply>;
}

/** Longest question the gateway takes. */
export const QUESTION_CHARS = 120;
/** Milliseconds the game waits for an answer, the session included, before MIRA answers by herself. */
export const GATEWAY_TIMEOUT = 8000;

const FALLBACK: GatewayReply = { kind: "fallback" };
const UNAUTHORIZED = 401;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

/** The reply of `POST /api/mira`, checked: anything unexpected is a fallback. */
export function readReply(body: unknown): GatewayReply {
  if (!isRecord(body)) {
    return FALLBACK;
  }
  if (body.kind === "answer" && typeof body.text === "string" && body.text.trim() !== "") {
    return { kind: "answer", text: body.text };
  }
  if (body.kind === "tool" && typeof body.tool === "string" && isRecord(body.args)) {
    return { kind: "tool", tool: body.tool, args: body.args };
  }
  return FALLBACK;
}

/**
 * The MIRA gateway of the backend at `base`, for example `http://localhost:8080`. A session is opened on the first
 * question, and again when the backend forgot it.
 */
export function createGateway(base: string, fetcher: Fetcher, delay: Delay): Gateway {
  const root = base.endsWith("/") ? base.slice(0, -1) : base;
  let token: string | null = null;

  const openSession = async (signal: AbortSignal): Promise<string | null> => {
    const response = await fetcher(`${root}/api/session`, { method: "POST", signal });
    const body = response.status === 200 ? await response.json() : null;
    return isRecord(body) && typeof body.token === "string" ? body.token : null;
  };

  const post = (session: string, body: string, signal: AbortSignal) =>
    fetcher(`${root}/api/mira`, {
      method: "POST",
      headers: { authorization: `Bearer ${session}`, "content-type": "application/json" },
      body,
      signal,
    });

  /** One exchange, a new session tried once when the backend does not know the one kept. */
  const exchange = async (body: string, signal: AbortSignal): Promise<GatewayReply> => {
    for (const fresh of [false, true]) {
      token = fresh || token === null ? await openSession(signal) : token;
      if (token === null) {
        return FALLBACK;
      }
      const response = await post(token, body, signal);
      if (response.status !== UNAUTHORIZED) {
        return response.status === 200 ? readReply(await response.json()) : FALLBACK;
      }
    }
    return FALLBACK;
  };

  return {
    ask(question, snapshot) {
      const body = JSON.stringify({ question: question.trim().slice(0, QUESTION_CHARS), snapshot });
      const controller = new AbortController();
      const timeout = new Promise<GatewayReply>((resolve) => {
        delay(GATEWAY_TIMEOUT, () => {
          controller.abort();
          resolve(FALLBACK);
        });
      });
      const answer = exchange(body, controller.signal).catch(() => FALLBACK);
      return Promise.race([answer, timeout]);
    },
  };
}
