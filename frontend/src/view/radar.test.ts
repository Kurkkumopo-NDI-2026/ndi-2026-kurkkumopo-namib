import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { CANYON_VIEWS, MAPPING_CEILING } from "../game/survey";
import { ZONES } from "../game/zones";
import type { Pose } from "../scene/routes";
import type { Shape } from "./mapShapes";
import { RADAR, type RadarCentre, radarShapes } from "./radar";

const mission = startMission(1);
const centre: RadarCentre = { machine: "drone1", x: 0, y: 12, z: 0, heading: Math.PI, altitude: 12 };
const far: Pose = { x: 500, y: 0, z: -500, heading: 0 };
const near: Pose = { x: 10, y: 0, z: 20, heading: 0 };
const poseOf = (id: string): Pose => (id === "mule" ? far : near);
/** Every view of the canyon photographed: no mark of a view left on the radar. */
const photographed = { ...mission, survey: { ...mission.survey, shots: CANYON_VIEWS.map((_, index) => index) } };
const middle = [RADAR.left + RADAR.size / 2, RADAR.top + RADAR.size / 2];

const texts = (shapes: Shape[]) => shapes.flatMap((shape) => (shape.kind === "text" ? [shape.text] : []));
const circles = (shapes: Shape[]) => shapes.flatMap((shape) => (shape.kind === "circle" ? [shape] : []));

describe("radarShapes", () => {
  it("draws the drone at the centre, heading north, with north up and the range", () => {
    const shapes = radarShapes(mission, centre, poseOf);
    const tick = shapes.find((shape) => shape.kind === "line");
    expect(tick).toMatchObject({ points: [middle, [middle[0], middle[1] - 12]] });
    expect(texts(shapes)).toEqual(expect.arrayContaining(["N", "50 M"]));
    expect(shapes[0]).toMatchObject({ kind: "rect", tone: "back", fill: true });
  });

  it("draws the zones where they lie, north up and east right", () => {
    const shapes = radarShapes(mission, centre, poseOf);
    const camp = circles(shapes).find((shape) => shape.dashed && shape.x === middle[0] && shape.y === middle[1]);
    expect(camp?.r).toBeCloseTo(ZONES.camp.radius * 1.5);
    const dune = circles(shapes).find((shape) => shape.dashed && shape.r === ZONES.dune7.radius * 1.5);
    expect(dune?.x).toBeGreaterThan(middle[0]);
    expect(dune?.y).toBeLessThan(middle[1]);
  });

  it("crosses the views of the canyon photographed, and marks the others bright, pinned to the edge when far", () => {
    const [belvedere, seep] = CANYON_VIEWS;
    const nearby: RadarCentre = { ...centre, x: seep.x - 10, z: seep.z + 20 };
    const shot = { ...mission, survey: { ...mission.survey, shots: [0] } };
    const shapes = radarShapes(shot, nearby, poseOf);
    const cross = shapes.find((shape) => shape.kind === "text" && shape.text === "X");
    expect(cross).toMatchObject({
      x: middle[0] + (belvedere.x - nearby.x) * 1.5,
      y: middle[1] + (belvedere.z - nearby.z) * 1.5,
      tone: "dim",
    });
    expect(texts(shapes)).not.toContain("BELVEDERE");
    const mark = circles(shapes).find((shape) => shape.r === 5 && shape.tone === "ink");
    expect(mark).toMatchObject({ x: middle[0] + 15, y: middle[1] - 30, fill: false });
    expect(shapes).toContainEqual(expect.objectContaining({ kind: "text", text: "SOURCE", x: middle[0] + 15, y: middle[1] - 41 }));
    const pinned = circles(radarShapes(mission, centre, poseOf)).find((shape) => shape.r === 5);
    expect(pinned).toMatchObject({ x: RADAR.left, y: middle[1] + belvedere.z * 1.5 });
  });

  it("names the other machines, pinned to the edge when far", () => {
    const shapes = radarShapes(mission, centre, poseOf);
    expect(texts(shapes)).toEqual(expect.arrayContaining(["MULE", "CH2019", "D2"]));
    expect(texts(shapes)).not.toContain("D1");
    const mule = circles(shapes).find((shape) => shape.tone === "warning" && shape.x === RADAR.left + RADAR.size);
    expect(mule?.y).toBe(RADAR.top);
    const scout = circles(shapes).find((shape) => shape.tone === "warning" && shape.x === middle[0] + 15);
    expect(scout?.y).toBe(middle[1] + 30);
  });

  it("rings the ground a photo shows at its height, and none above the ceiling or for a drone that takes no photo", () => {
    const ring = (altitude: number | null) =>
      circles(radarShapes(photographed, { ...centre, altitude }, poseOf)).filter(
        (shape) => shape.tone === "ink" && !shape.fill && !shape.dashed,
      );
    expect(ring(12)[0].r).toBeCloseTo(15 * 1.5);
    expect(ring(MAPPING_CEILING + 1)).toEqual([]);
    expect(ring(null)).toEqual([]);
  });
});
