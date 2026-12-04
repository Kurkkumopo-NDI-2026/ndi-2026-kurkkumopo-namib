import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { DUNE_CELLS, MAPPING_CEILING } from "../game/survey";
import { ZONES } from "../game/zones";
import type { Pose } from "../scene/routes";
import type { Shape } from "./mapShapes";
import { RADAR, type RadarCentre, radarShapes } from "./radar";

const mission = startMission(1);
const centre: RadarCentre = { machine: "drone1", x: 0, y: 12, z: 0, heading: Math.PI, altitude: 12 };
const far: Pose = { x: 500, y: 0, z: -500, heading: 0 };
const near: Pose = { x: 10, y: 0, z: 20, heading: 0 };
const poseOf = (id: string): Pose => (id === "mule" ? far : near);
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

  it("draws the zones and the cells of Dune 7 where they lie, north up and east right, the mapped ones dark", () => {
    const shapes = radarShapes({ ...mission, survey: { ...mission.survey, mapped: [0] } }, centre, poseOf);
    const camp = circles(shapes).find((shape) => shape.dashed && shape.x === middle[0] && shape.y === middle[1]);
    expect(camp?.r).toBeCloseTo(ZONES.camp.radius * 1.5);
    const dune = circles(shapes).find((shape) => shape.dashed && shape.r === ZONES.dune7.radius * 1.5);
    expect(dune?.x).toBeGreaterThan(middle[0]);
    expect(dune?.y).toBeLessThan(middle[1]);
    const cells = shapes.filter((shape) => shape.kind === "rect" && shape.width < 10);
    expect(cells).toHaveLength(DUNE_CELLS.length);
    expect(cells[0]).toMatchObject({ tone: "dim", fill: true });
    expect(cells[1]).toMatchObject({ tone: "ink", fill: false });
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

  it("rings the ground the camera maps at its height, and none above the ceiling or for a drone that does not map", () => {
    const ring = (altitude: number | null) =>
      circles(radarShapes(mission, { ...centre, altitude }, poseOf)).filter(
        (shape) => shape.tone === "ink" && !shape.fill && !shape.dashed,
      );
    expect(ring(12)[0].r).toBeCloseTo(4.5 * 1.5);
    expect(ring(MAPPING_CEILING + 1)).toEqual([]);
    expect(ring(null)).toEqual([]);
  });
});
