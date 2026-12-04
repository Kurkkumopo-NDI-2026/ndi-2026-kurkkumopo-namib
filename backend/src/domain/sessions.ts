import type { Clock, RandomBytes } from "./ports.js";

/** A session of MIRA lasts longer than a whole game. */
export const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const TOKEN_BYTES = 24;

/** Session tokens given to the game tabs, kept in memory until they expire. */
export class Sessions {
  private readonly expiries = new Map<string, number>();

  constructor(
    private readonly random: RandomBytes,
    private readonly clock: Clock,
  ) {}

  /** A new random token, valid for SESSION_TTL_MS. The expired ones are forgotten on the way. */
  create(): string {
    const now = this.clock();
    for (const [token, expiry] of this.expiries) {
      if (expiry <= now) {
        this.expiries.delete(token);
      }
    }
    const token = Buffer.from(this.random(TOKEN_BYTES)).toString("base64url");
    this.expiries.set(token, now + SESSION_TTL_MS);
    return token;
  }

  isValid(token: string): boolean {
    const expiry = this.expiries.get(token);
    return expiry !== undefined && expiry > this.clock();
  }

  /** Tokens kept now, for the tests of the cleanup. */
  get size(): number {
    return this.expiries.size;
  }
}
