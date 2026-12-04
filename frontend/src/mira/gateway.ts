import type { MissionSnapshot } from "./snapshot";

/** What the gateway answered: a short answer, an order MIRA proposes, or a fallback to her scripted replies. */
export type GatewayReply =
  | { readonly kind: "answer"; readonly text: string }
  | { readonly kind: "tool"; readonly tool: string; readonly args: Readonly<Record<string, unknown>> }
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

/** A question to MIRA and what she answered, kept so that the next question can follow on from it. */
export interface Exchange {
  readonly question: string;
  readonly answer: string;
}

/** What the game sends with a question: the mission, the last exchanges, and a projection to conclude on. */
export interface Asking {
  readonly question: string;
  readonly snapshot: MissionSnapshot;
  readonly history?: readonly Exchange[];
  /** Lines of a projection the game computed for the model, which then concludes on them without a tool. */
  readonly projection?: string;
}

export interface Gateway {
  /** Asks MIRA through the backend. Never rejects: any trouble, the timeout included, gives a fallback. */
  ask(asking: Asking): Promise<GatewayReply>;
}

/** Longest question the gateway takes, longest answer it gives, and most exchanges it keeps before a question. */
export const QUESTION_CHARS = 120;
export const ANSWER_CHARS = 280;
export const HISTORY_EXCHANGES = 3;
/** Longest projection the gateway takes. */
export const PROJECTION_CHARS = 600;
/** Milliseconds the game waits for an answer, the session included, before MIRA answers by herself. */
export const GATEWAY_TIMEOUT = 8000;

const FALLBACK: GatewayReply = { kind: "fallback" };
const UNAUTHORIZED = 401;

/** A text trimmed and cut to a length, as the backend takes it. */
function cut(text: string, length: number): string {
  return text.trim().slice(0, length).trim();
}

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
    ask({ question, snapshot, history = [], projection }) {
      const body = JSON.stringify({
        question: cut(question, QUESTION_CHARS),
        snapshot,
        history: history.slice(-HISTORY_EXCHANGES).map((exchange) => ({
          question: cut(exchange.question, QUESTION_CHARS),
          answer: cut(exchange.answer, ANSWER_CHARS),
        })),
        ...(projection === undefined ? {} : { projection: cut(projection, PROJECTION_CHARS) }),
      });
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
