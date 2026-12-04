import { answerTool } from "./mission.js";

interface Request {
  readonly type: "request";
  readonly id: string;
  readonly tool: string;
  readonly args: unknown;
}

type Message = { readonly type: "paired"; readonly code: string } | Request;

/**
 * Opens the link of a fake game tab to `url` (the `/api/link` WebSocket), tells its pairing
 * code to `onPaired`, and answers every request from the fixed mission.
 */
export function connectFakeGame(url: string, onPaired: (code: string) => void): WebSocket {
  const socket = new WebSocket(url);
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as Message;
    if (message.type === "paired") {
      onPaired(message.code);
      return;
    }
    socket.send(JSON.stringify({ type: "response", id: message.id, ...answerTool(message.tool, message.args) }));
  });
  return socket;
}
