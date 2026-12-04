import { getConnInfo } from "@hono/node-server/conninfo";
import type { ClientAddress } from "./http.js";

/**
 * The address of the caller: the socket's, or behind a trusted reverse proxy the first
 * of `X-Forwarded-For`. Never trust that header without a proxy that sets it.
 */
export function clientAddress(trustProxy: boolean): ClientAddress {
  return (c) => {
    const forwarded = trustProxy ? (c.req.header("x-forwarded-for")?.split(",")[0].trim() ?? "") : "";
    if (forwarded !== "") {
      return forwarded;
    }
    return getConnInfo(c).remote.address ?? "unknown";
  };
}
