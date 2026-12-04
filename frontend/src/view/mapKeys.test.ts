import { describe, expect, it } from "vitest";
import { SITE_IDS } from "../game/sites";
import { type MissionState, startMission } from "../game/state";
import { mapAction, panMap, zoomMap } from "./mapKeys";
import { MAP_START } from "./mapShapes";

const start = startMission(2);
const explored: MissionState = {
  ...start,
  exploration: { ...start.exploration, found: SITE_IDS.slice(0, 3).map((site) => ({ site, day: 1, minute: 300 })) },
};

describe("mapAction", () => {
  it("switches between the territory and the camp on T, back where the scale first shows", () => {
    const camp = mapAction(MAP_START, "KeyT", start);
    expect(camp).toEqual({ view: { scale: "camp", selected: 0, pan: [0, 0] }, command: null });
    const moved = panMap(camp!.view, 40, 0);
    expect(mapAction(moved, "KeyT", start)?.view).toEqual({ scale: "territory", selected: 0, pan: [0, 0] });
  });

  it("picks a site by its digit, on the top row or the keypad, and takes a digit past the list", () => {
    expect(mapAction(MAP_START, "Digit3", explored)?.view.selected).toBe(2);
    expect(mapAction(MAP_START, "Numpad2", explored)?.view.selected).toBe(1);
    expect(mapAction(MAP_START, "Digit9", explored)).toEqual({ view: MAP_START, command: null });
  });

  it("moves the pick up and down the list with the arrows, round its ends", () => {
    expect(mapAction(MAP_START, "ArrowDown", explored)?.view.selected).toBe(1);
    expect(mapAction(MAP_START, "ArrowUp", explored)?.view.selected).toBe(2);
    expect(mapAction(MAP_START, "ArrowLeft", explored)).toBeNull();
  });

  it("leaves the digits and the arrows to others while no site is known", () => {
    expect(mapAction(MAP_START, "ArrowDown", start)).toBeNull();
    expect(mapAction(MAP_START, "Digit1", start)).toBeNull();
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

describe("panMap", () => {
  const camp = { scale: "camp" as const, selected: 2 };

  it("moves the map of the camp by the pixels of the mouse, east and south", () => {
    expect(panMap(camp, 30, -20)).toEqual({ scale: "camp", selected: 2, pan: [30, -20] });
    expect(panMap(panMap(camp, 30, -20), 5.4, 1)).toEqual({ scale: "camp", selected: 2, pan: [35, -19] });
  });

  it("keeps the frame on the territory, and the whole territory still", () => {
    const far = panMap(camp, 100000, -100000);
    expect(panMap(far, 50, -50)).toEqual(far);
    expect(panMap(far, -1, 1).pan).toEqual([far.pan![0] - 1, far.pan![1] + 1]);
    expect(panMap(MAP_START, 80, 80).pan).toEqual([0, 0]);
  });
});

describe("zoomMap", () => {
  it("zooms in on the camp and out on the territory, the site picked kept", () => {
    const picked = { ...MAP_START, selected: 1 };
    const camp = zoomMap(picked, true);
    expect(camp).toEqual({ scale: "camp", selected: 1, pan: [0, 0] });
    const moved = panMap(camp, 10, 10);
    expect(zoomMap(moved, true)).toBe(moved);
    expect(zoomMap(moved, false)).toEqual({ scale: "territory", selected: 1, pan: [0, 0] });
  });
});
