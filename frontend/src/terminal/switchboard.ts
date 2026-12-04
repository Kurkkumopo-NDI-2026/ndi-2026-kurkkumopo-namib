import type { MissionState } from "../game/state";
import { bindControl, CONTROLS, type Lamp } from "../scene/controlLayout";
import type { Canvas } from "./canvas";
import { controlId } from "./game";
import { type Box, fit, foreground } from "./monitor";

const LAMPS: Readonly<Record<Lamp, number>> = { green: 84, amber: 215, red: 203, off: 240 };
const NAME_INK = 117;
const ACTION_INK = 245;
const ID_WIDTH = 10;

export function drawSwitchboard(canvas: Canvas, box: Box, mission: MissionState): void {
  const half = Math.floor(box.width / 2);
  for (const [column, side] of [[0, -1], [half, 1]] as const) {
    CONTROLS.filter((control) => control.side === side).forEach((control, row) => {
      const binding = bindControl(control.target, mission);
      const x = box.x + column;
      const y = box.y + row;
      canvas.write(x, y, "●", `1;${foreground(LAMPS[binding.lamp])}`);
      canvas.write(x + 2, y, controlId(control.plate), `1;${foreground(NAME_INK)}`);
      canvas.write(x + 2 + ID_WIDTH, y, fit(`${binding.name} · ${binding.action}`, half - ID_WIDTH - 3), foreground(ACTION_INK));
    });
  }
}
