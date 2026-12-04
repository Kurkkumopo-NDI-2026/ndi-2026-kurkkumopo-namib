import { describe, expect, it } from "vitest";
import { SITE_IDS } from "../game/sites";
import { type MissionState, startMission } from "../game/state";
import { mapAction } from "./mapKeys";
import { MAP_START } from "./mapShapes";

const start = startMission(2);
const explored: MissionState = {
  ...start,
  exploration: { ...start.exploration, found: SITE_IDS.slice(0, 3).map((site) => ({ site, day: 1, minute: 300 })) },
};

describe("mapAction", () => {
  it("switches between the territory and the camp on T", () => {
    const camp = mapAction(MAP_START, "KeyT", start);
    expect(camp).toEqual({ view: { scale: "camp", selected: 0 }, command: null });
    expect(mapAction(camp!.view, "KeyT", start)?.view.scale).toBe("territory");
  });

  it("picks a site by its digit, on the top row or the keypad, and takes a digit past the list", () => {
    expect(mapAction(MAP_START, "Digit3", explored)?.view.selected).toBe(2);
    expect(mapAction(MAP_START, "Numpad2", explored)?.view.selected).toBe(1);
    expect(mapAction(MAP_START, "Digit9", explored)).toEqual({ view: MAP_START, command: null });
  });

  it("moves the pick up and down the list with the arrows, round its ends", () => {
    expect(mapAction(MAP_START, "ArrowDown", explored)?.view.selected).toBe(1);
    expect(mapAction(MAP_START, "ArrowUp", explored)?.view.selected).toBe(2);
    expect(mapAction(MAP_START, "ArrowDown", start)?.view).toBe(MAP_START);
  });

  it("sends the mule to the site picked on Enter, and nowhere while none is known", () => {
    const picked = { ...MAP_START, selected: 1 };
    expect(mapAction(picked, "Enter", explored)?.command).toEqual({ type: "expedition", site: SITE_IDS[1] });
    expect(mapAction(picked, "NumpadEnter", explored)?.command).toEqual({ type: "expedition", site: SITE_IDS[1] });
    expect(mapAction(picked, "Enter", start)).toBeNull();
  });

  it("leaves the other keys alone", () => {
    expect(mapAction(MAP_START, "KeyW", explored)).toBeNull();
    expect(mapAction(MAP_START, "NumpadEnterX", explored)).toBeNull();
  });
});
