import type { Inference } from "./inference.js";
import { MIRA_TOOLS, miraMessages, miraReply, miraRequest, type MiraReply } from "./mira.js";
import type { Clock } from "./ports.js";
import type { Quota } from "./quota.js";
import type { Sessions } from "./sessions.js";
import { functionTools } from "./tools.js";

export interface GatewayDeps {
  readonly sessions: Sessions;
  /** Sessions a single address may open. */
  readonly openings: Quota;
  /** Questions per session token. */
  readonly perSession: Quota;
  /** Questions per address, whatever the session. */
  readonly perAddress: Quota;
  /** The model, or null when none is configured: MIRA then stays scripted. */
  readonly inference: Inference | null;
  readonly clock: Clock;
  /** Told why a call to the model failed, for the operator. Never given the question. */
  readonly onFailure: (detail: string) => void;
}

const TOOLS = functionTools(MIRA_TOOLS);

/** The AI gateway of MIRA: sessions, quotas, and the relay to the model. */
export class MiraGateway {
  constructor(private readonly deps: GatewayDeps) {}

  /** A new session token, or null when the address opened too many. */
  openSession(address: string): string | null {
    return this.deps.openings.take(address, this.deps.clock()) ? this.deps.sessions.create() : null;
  }

  /** Asks MIRA. Every way it can go wrong ends in a fallback, so that the game goes back to its script. */
  async ask(token: string, address: string, body: unknown): Promise<MiraReply> {
    const { sessions, perSession, perAddress, inference, clock } = this.deps;
    if (inference === null) {
      return { kind: "fallback", reason: "disabled" };
    }
    if (!sessions.isValid(token)) {
      return { kind: "fallback", reason: "session" };
    }
    const request = miraRequest.safeParse(body);
    if (!request.success) {
      return { kind: "fallback", reason: "invalid_request" };
    }
    const now = clock();
    if (!perSession.take(token, now) || !perAddress.take(address, now)) {
      return { kind: "fallback", reason: "quota" };
    }
    // Concluding on a projection is a last word: no tool is offered, so that it ends there.
    const tools = request.data.projection === undefined ? TOOLS : [];
    const result = await inference({ messages: miraMessages(request.data), tools });
    if (!result.ok) {
      this.deps.onFailure(`${result.failure}: ${result.detail}`);
      return { kind: "fallback", reason: "upstream" };
    }
    return miraReply(result.completion);
  }
}
