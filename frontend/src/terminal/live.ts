import { SCREEN_LABELS } from "../scene/screens";
import { Canvas } from "./canvas";
import { drawDrone } from "./drone";
import type { Game } from "./game";
import type { PageContext } from "./pages";

export const LIVE_FRAMES = 12;
export const FRAME_MS = 500;
const WIDTH = 80;
const ROWS = 18;
const HOME = "\u001b[H\u001b[2J";

export function liveFrame(game: Game, context: PageContext, rank: number): string {
  const canvas = new Canvas(WIDTH, ROWS);
  drawDrone(canvas, { x: 0, y: 0, width: WIDTH, height: ROWS }, game, true);
  const lines = context.color ? canvas.colored() : canvas.plain();
  const caption = ` ${SCREEN_LABELS.Screen_Drone} en direct · image ${rank + 1}/${LIVE_FRAMES} · Poste : curl ${context.url}`;
  return `${context.color ? HOME : "\n"}${[...lines, caption].join("\n")}\n`;
}

export async function playLive(
  game: Game,
  context: PageContext,
  write: (chunk: string) => void,
  wait: (ms: number) => Promise<void>,
): Promise<void> {
  for (let rank = 0; rank < LIVE_FRAMES; rank += 1) {
    write(liveFrame(game, context, rank));
    await wait(FRAME_MS);
    game.run(game.seconds + FRAME_MS / 1000);
  }
}
