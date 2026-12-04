import type { Hono } from "hono";
import type { UpgradeWebSocket } from "hono/ws";
import type { GameLink, LinkRegistry } from "../domain/link.js";

/**
 * `GET /api/link`: the WebSocket of the game tab. A browser from another origin than the
 * game's is refused, so that no other page can pair; a client without an origin, such as
 * the fake game tab, is let through.
 */
export function mountLink(
  app: Hono,
  upgradeWebSocket: UpgradeWebSocket,
  links: LinkRegistry,
  allowedOrigins: readonly string[],
) {
  app.get(
    "/api/link",
    async (c, next) => {
      const origin = c.req.header("origin");
      if (origin !== undefined && !allowedOrigins.includes(origin)) {
        return c.text("Origine refusée", 403);
      }
      await next();
    },
    upgradeWebSocket(() => {
      let link: GameLink | undefined;
      return {
        onOpen: (_event, ws) => {
          link = links.open((message) => ws.send(JSON.stringify(message)));
        },
        onMessage: (event) => {
          if (link && typeof event.data === "string") {
            link.receive(event.data);
          }
        },
        onClose: () => links.close(link),
      };
    }),
  );
}
