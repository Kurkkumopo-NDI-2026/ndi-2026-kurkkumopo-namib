import { Game } from "./game";

interface Session {
  readonly game: Game;
  seen: number;
}

export const IDLE_MS = 30 * 60 * 1000;

export class Sessions {
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly create: () => Game = () => new Game()) {}

  gameOf(client: string, now: number): Game {
    this.forget(now);
    const session = this.sessions.get(client) ?? { game: this.create(), seen: now };
    session.game.run(session.game.seconds + (now - session.seen) / 1000);
    session.seen = now;
    this.sessions.set(client, session);
    return session.game;
  }

  get size(): number {
    return this.sessions.size;
  }

  private forget(now: number): void {
    for (const [client, { seen }] of this.sessions) {
      if (now - seen > IDLE_MS) {
        this.sessions.delete(client);
      }
    }
  }
}
