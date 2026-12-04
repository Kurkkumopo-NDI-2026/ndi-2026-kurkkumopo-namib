import type { MissionState } from "../game/state";
import { bindControl, CONTROLS, type Lamp } from "../scene/controlLayout";
import type { Canvas } from "./canvas";
import { controlId } from "./game";
import { type Box, fit, foreground } from "./monitor";

const LAMPS: Readonly<Record<Lamp, number>> = { green: 84, amber: 215, red: 203, off: 240 };
const LEGEND: readonly (readonly [Lamp, string])[] = [
  ["green", "en marche"],
  ["amber", "à surveiller"],
  ["red", "en panne"],
  ["off", "à l'arrêt"],
];
const HEAD_INK = 245;
const NAME_INK = 117;
const ACTION_INK = 252;
const ID_COLUMN = 2;
const NAME_COLUMN = 14;
const ACTION_COLUMN = 34;

export const SWITCHBOARD_ROWS = CONTROLS.length + 3;

function lamp(canvas: Canvas, x: number, y: number, color: Lamp): void {
  canvas.write(x, y, "●", `1;${foreground(LAMPS[color])}`);
}

export function drawSwitchboard(canvas: Canvas, box: Box, mission: MissionState): void {
  const head = foreground(HEAD_INK);
  canvas.write(box.x + ID_COLUMN, box.y, "COMMANDE", head);
  canvas.write(box.x + NAME_COLUMN, box.y, "ÉLÉMENT", head);
  canvas.write(box.x + ACTION_COLUMN, box.y, "SI ON L'ACTIONNE", head);
  CONTROLS.forEach((control, rank) => {
    const binding = bindControl(control.target, mission);
    const y = box.y + 1 + rank;
    lamp(canvas, box.x, y, binding.lamp);
    canvas.write(box.x + ID_COLUMN, y, controlId(control.plate), `1;${foreground(NAME_INK)}`);
    canvas.write(box.x + NAME_COLUMN, y, fit(binding.name, ACTION_COLUMN - NAME_COLUMN - 1));
    canvas.write(box.x + ACTION_COLUMN, y, fit(binding.action, box.width - ACTION_COLUMN), foreground(ACTION_INK));
  });
  const legend = box.y + CONTROLS.length + 2;
  let x = box.x;
  for (const [color, meaning] of LEGEND) {
    lamp(canvas, x, legend, color);
    canvas.write(x + 2, legend, meaning, head);
    x += meaning.length + 5;
  }
}
