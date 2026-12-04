import { z } from "zod";
import { normalizeCode, pairingCode } from "./pairing.js";
import type { RandomBytes, Schedule } from "./ports.js";

/** How long the game tab has to answer a request. */
export const REPLY_TIMEOUT_MS = 5000;
export const NO_REPLY = "MIRAGE ne répond pas";
export const LINK_CLOSED = "La liaison avec MIRAGE est coupée";

/** What the game tab answered to a request, or why it did not. */
export type ToolOutcome = { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string };

/** Messages from the backend to the game tab. */
export type ToGame =
  | { readonly type: "paired"; readonly code: string }
  | { readonly type: "request"; readonly id: string; readonly tool: string; readonly args: unknown };

const response = { type: z.literal("response"), id: z.string().max(32) };
const fromGame = z.discriminatedUnion("ok", [
  z.object({ ...response, ok: z.literal(true), data: z.json() }),
  z.object({ ...response, ok: z.literal(false), error: z.string().min(1).max(300) }),
]);

interface Pending {
  readonly resolve: (outcome: ToolOutcome) => void;
  readonly cancel: () => void;
}

/** One game tab, paired under its code, with the requests it has yet to answer. */
export class GameLink {
  private nextId = 1;
  private closed = false;
  private readonly pending = new Map<string, Pending>();

  constructor(
    readonly code: string,
    private readonly send: (message: ToGame) => void,
    private readonly schedule: Schedule,
  ) {}

  /** Asks the game tab to run a tool. Never rejects: a missing answer is an outcome too. */
  request(tool: string, args: unknown): Promise<ToolOutcome> {
    if (this.closed) {
      return Promise.resolve({ ok: false, error: LINK_CLOSED });
    }
    const id = String(this.nextId++);
    return new Promise((resolve) => {
      const cancel = this.schedule(REPLY_TIMEOUT_MS, () => this.settle(id, { ok: false, error: NO_REPLY }));
      this.pending.set(id, { resolve, cancel });
      this.send({ type: "request", id, tool, args });
    });
  }

  /**
   * Takes a message of the game tab. Returns false when it is not a valid response;
   * a valid one to a request already settled, by the timeout say, is dropped.
   */
  receive(raw: string): boolean {
    const message = fromGame.safeParse(parseJson(raw));
    if (!message.success) {
      return false;
    }
    const { id, ...outcome } = message.data;
    this.settle(id, outcome.ok ? { ok: true, data: outcome.data } : { ok: false, error: outcome.error });
    return true;
  }

  /** The tab went away: every request still waiting gets its answer now. */
  close(): void {
    this.closed = true;
    for (const id of [...this.pending.keys()]) {
      this.settle(id, { ok: false, error: LINK_CLOSED });
    }
  }

  private settle(id: string, outcome: ToolOutcome): void {
    const waiting = this.pending.get(id);
    if (waiting) {
      this.pending.delete(id);
      waiting.cancel();
      waiting.resolve(outcome);
    }
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The game tabs connected now, by pairing code. */
export class LinkRegistry {
  private readonly links = new Map<string, GameLink>();

  constructor(
    private readonly random: RandomBytes,
    private readonly schedule: Schedule,
  ) {}

  /** Pairs a new game tab under a code no other tab has, and tells it the code. */
  open(send: (message: ToGame) => void): GameLink {
    let code = pairingCode(this.random);
    while (this.links.has(code)) {
      code = pairingCode(this.random);
    }
    const link = new GameLink(code, send, this.schedule);
    this.links.set(code, link);
    send({ type: "paired", code });
    return link;
  }

  /** The tab paired under a code, as typed by someone. */
  find(code: string): GameLink | undefined {
    return this.links.get(normalizeCode(code));
  }

  /** Unpairs a tab. Undefined, for a socket closed before it was paired, does nothing. */
  close(link: GameLink | undefined): void {
    if (link) {
      link.close();
      this.links.delete(link.code);
    }
  }
}
