import { describe, expect, it } from "vitest";
import { openCrisis } from "../game/decisions";
import { type MachineId, type MissionState, startMission } from "../game/state";
import { CANYON_VIEWS } from "../game/survey";
import { ZONES } from "../game/zones";
import { VIPER } from "../scene/outdoor";
import { type Fix, type Fixes, trackFixes } from "./mapFixes";
import { toMapAt } from "./mapDraw";
import { MAP_SIZE, mapShapes, type Shape, toMap } from "./mapShapes";

const mission = startMission(3);

function fixesAt(x: number, z: number, state = mission): Fixes {
  const bearing = { x, z, heading: 0 };
  return trackFixes(null, state, { mule: bearing, scout: bearing, drone1: bearing, drone2: bearing });
}

const fixes = fixesAt(0, 0);

function texts(shapes: readonly Shape[]): string[] {
  return shapes.flatMap((shape) => (shape.kind === "text" ? [shape.text] : []));
}

function textShape(shapes: readonly Shape[], words: string): Extract<Shape, { kind: "text" }> {
  const found = shapes.find((shape) => shape.kind === "text" && shape.text === words);
  if (found?.kind !== "text") {
    throw new Error(`No text ${words}`);
  }
  return found;
}

const lost: MissionState = {
  ...mission,
  devices: { ...mission.devices, antenna: { ...mission.devices.antenna, standby: true } },
};

/** The marker of a machine: the circle right after its heading tick. */
function marker(shapes: readonly Shape[], at: readonly [number, number]): Extract<Shape, { kind: "circle" }> {
  const found = shapes.find((shape) => shape.kind === "circle" && shape.x === at[0] && shape.y === at[1] && shape.r === 6);
  if (found?.kind !== "circle") {
    throw new Error("No marker there");
  }
  return found;
}

describe("toMap", () => {
  it("puts north up and east to the right, at four pixels a metre", () => {
    const [x, y] = toMap(0, 0);
    expect(toMap(10, 0)).toEqual([x + 40, y]);
    expect(toMap(0, -10)).toEqual([x, y - 40]);
  });

  it("keeps a point far out on the edge of the frame", () => {
    expect(toMap(-500, -500)).toEqual([16, 52]);
    expect(toMap(500, 500)).toEqual([556, 500]);
  });

  it("holds every zone whole inside the frame", () => {
    for (const zone of Object.values(ZONES)) {
      expect(toMap(zone.x - zone.radius, zone.z - zone.radius)).toEqual([
        toMap(zone.x, zone.z)[0] - zone.radius * 4,
        toMap(zone.x, zone.z)[1] - zone.radius * 4,
      ]);
      expect(toMap(zone.x + zone.radius, zone.z + zone.radius)).toEqual([
        toMap(zone.x, zone.z)[0] + zone.radius * 4,
        toMap(zone.x, zone.z)[1] + zone.radius * 4,
      ]);
    }
  });
});

describe("mapShapes", () => {
  it("clears the whole tube first and stays on it", () => {
    const shapes = mapShapes(mission, fixes);
    expect(shapes[0]).toEqual({ kind: "rect", x: 0, y: 0, width: 800, height: 600, tone: "back", fill: true });
    for (const shape of shapes) {
      if (shape.kind === "text" || shape.kind === "circle") {
        expect(shape.x).toBeGreaterThanOrEqual(0);
        expect(shape.x).toBeLessThanOrEqual(MAP_SIZE.width);
        expect(shape.y).toBeLessThanOrEqual(MAP_SIZE.height);
      }
    }
  });

  it("gives the day and time of the mission", () => {
    expect(texts(mapShapes({ ...mission, day: 2, minute: 860 }, fixes))).toContain("JOUR 2 / 4  14:20");
  });

  it("names every zone in plain capitals, on its circle", () => {
    const shapes = mapShapes(mission, fixes);
    const names = texts(shapes);
    for (const name of ["CAMP", "HELISURFACE", "CHAMP SOLAIRE", "SITE DE PRELEVEMENT"]) {
      expect(names).toContain(name);
    }
    const [x, y] = toMap(ZONES.camp.x, ZONES.camp.z);
    expect(shapes).toContainEqual({ kind: "circle", x, y, r: 88, tone: "dim", fill: false, dashed: true });
    expect(textShape(shapes, "CAMP").y).toBeLessThan(y - 88);
    expect(textShape(shapes, "HELISURFACE").y).toBeGreaterThan(toMap(ZONES.helisurface.x, ZONES.helisurface.z)[1]);
  });

  it("marks the views of the canyon left to photograph, with their names, until their photo is taken", () => {
    const shot = { ...mission, survey: { ...mission.survey, shots: [0] } };
    const shapes = mapShapes(shot, fixes, { scale: "territory", selected: 0 });
    const [x, y] = toMapAt("territory", CANYON_VIEWS[1].x, CANYON_VIEWS[1].z);
    expect(shapes).toContainEqual({ kind: "rect", x: x - 6, y: y - 6, width: 12, height: 12, tone: "ink", fill: false });
    expect(textShape(shapes, "PHOTO SOURCE")).toMatchObject({ x: x + 12, y, tone: "ink" });
    expect(texts(shapes)).toContain("PHOTO EMBOUCHURE");
    expect(texts(shapes)).not.toContain("PHOTO BELVEDERE");
    expect(texts(shapes)).toContain("DUNE 7");
  });

  it("leaves out the views of the canyon out of the frame of the camp", () => {
    expect(texts(mapShapes(mission, fixes)).filter((words) => words.startsWith("PHOTO "))).toEqual(["PHOTO BELVEDERE", "PHOTO A PRENDRE"]);
  });

  it("draws the equipment of the camp where it stands, and none of the rocks", () => {
    const shapes = mapShapes(mission, fixes);
    const [x, y] = toMap(14, 5);
    expect(shapes).toContainEqual({ kind: "circle", x, y, r: 9, tone: "ink", fill: false, dashed: false });
    const [rockX, rockY] = toMap(27, -19);
    expect(shapes.some((shape) => shape.kind === "line" && shape.points.some(([px, py]) => px === rockX && py === rockY))).toBe(false);
  });

  it("shows the machines live, filled, with a heading tick and their short name", () => {
    const bearings = { x: 10, z: 0, heading: Math.PI / 2 };
    const live = trackFixes(null, mission, { mule: bearings, scout: bearings, drone1: bearings, drone2: bearings });
    const shapes = mapShapes(mission, live);
    const at = toMap(10, 0);
    expect(marker(shapes, at)).toMatchObject({ tone: "ink", fill: true });
    expect(shapes).toContainEqual({ kind: "line", points: [at, [at[0] + 14, at[1]]], tone: "ink", width: 2 });
    expect(texts(shapes)).toEqual(expect.arrayContaining(["MULE CH2019 D1 D2", "LIAISON : EN DIRECT"]));
    expect(texts(shapes).join()).not.toContain("LIAISON PERDUE");
  });

  it("draws the recent path of each machine up to where it is", () => {
    const first = fixesAt(0, 0);
    const moved = trackFixes(first, mission, {
      mule: { x: 10, z: 0, heading: 0 },
      scout: { x: 0, z: 0, heading: 0 },
      drone1: { x: 0, z: 0, heading: 0 },
      drone2: { x: 0, z: 0, heading: 0 },
    });
    const shapes = mapShapes(mission, moved);
    expect(shapes).toContainEqual({ kind: "line", points: [toMap(0, 0), toMap(10, 0), toMap(10, 0)], tone: "dim", width: 1 });
  });

  it("freezes the machines hollow with the time of their last fix once the link is lost", () => {
    const old = fixesAt(10, 0, { ...mission, minute: 860 });
    const shapes = mapShapes({ ...lost, minute: 900 }, old);
    expect(marker(shapes, toMap(10, 0))).toMatchObject({ tone: "dim", fill: false });
    expect(texts(shapes)).toContain("MULE CH2019 D1 D2 14:20");
    expect(texts(shapes)).toContain("LIAISON PERDUE · DERNIERES POSITIONS CONNUES");
    expect(texts(shapes)).not.toContain("LIAISON : EN DIRECT");
  });

  it("marks a machine broken down in the danger tone", () => {
    const broken = { ...mission, machines: { ...mission.machines, scout: { ...mission.machines.scout, status: "down" as const } } };
    const at: Record<MachineId, Fix> = { ...fixes, scout: { ...fixes.scout, x: -20, z: 20 } };
    const shapes = mapShapes(broken, at);
    expect(marker(shapes, toMap(-20, 20))).toMatchObject({ tone: "danger", fill: true });
    expect(textShape(shapes, "CH2019 PANNE").tone).toBe("danger");
  });

  it("hatches the map and says so while a storm blows", () => {
    const calm = mapShapes(mission, fixes);
    expect(calm.filter((shape) => shape.kind === "hatch")).toHaveLength(1);
    const stormy = mapShapes({ ...mission, storm: { day: 1, until: 700 } }, fixes);
    expect(stormy).toContainEqual({ kind: "hatch", x: 16, y: 52, width: 540, height: 448, tone: "warning" });
    expect(texts(stormy)).toContain("TEMPETE DE SABLE");
  });

  it("marks the snake where the outdoor scene shows it, while it is about", () => {
    expect(texts(mapShapes(mission, fixes)).filter((words) => words === "SERPENT")).toHaveLength(1);
    const snake = openCrisis(mission, "snake");
    const shapes = mapShapes(snake, fixes);
    expect(texts(shapes).filter((words) => words === "SERPENT")).toHaveLength(2);
    const [x, y] = toMap(VIPER.x, VIPER.z);
    expect(shapes).toContainEqual({ kind: "circle", x, y, r: 8, tone: "danger", fill: false, dashed: false });
  });

  it("explains every symbol in the legend", () => {
    const names = texts(mapShapes(mission, fixes));
    for (const name of ["LEGENDE", "EN DIRECT", "DERNIERE POSITION", "EN PANNE", "PHOTO A PRENDRE", "TENTE LABO", "HELIPAD"]) {
      expect(names).toContain(name);
    }
    expect(names).toContain("20 M");
    expect(names).toContain("N");
  });
});

describe("the map moved over the territory", () => {
  it("moves the ground under the frame, and keeps what falls out of it inside the frame", () => {
    const view = { scale: "camp" as const, selected: 0, pan: [-200, 0] as const };
    const shapes = mapShapes(mission, fixes, view);
    const [x, y] = toMap(ZONES.camp.x, ZONES.camp.z);
    expect(shapes).toContainEqual({ kind: "circle", x: x + 200, y, r: 88, tone: "dim", fill: false, dashed: true });
    const clip = shapes.findIndex((shape) => shape.kind === "clip");
    const unclip = shapes.findIndex((shape) => shape.kind === "unclip");
    expect(shapes[clip]).toEqual({ kind: "clip", x: 16, y: 52, width: 540, height: 448, tone: "back" });
    expect(shapes.slice(clip, unclip).some((shape) => shape.kind === "circle" && shape.r === 88)).toBe(true);
    expect(shapes.filter((shape) => shape.kind === "relief")[0]).toMatchObject({ column: -4, cropX: 56 });
  });

  it("writes no name over another", () => {
    const busy = { ...mission, exploration: { ...mission.exploration, found: [{ site: "belvedere" as const, day: 1, minute: 0 }] } };
    for (const view of [{ scale: "territory" as const, selected: 0 }, { scale: "camp" as const, selected: 0 }]) {
      const shapes = mapShapes(busy, fixes, view);
      const clip = shapes.findIndex((shape) => shape.kind === "clip");
      const unclip = shapes.findIndex((shape) => shape.kind === "unclip");
      const plates = shapes.slice(clip, unclip).filter((shape) => shape.kind === "rect" && shape.tone === "back" && shape.fill);
      for (const [rank, a] of plates.entries()) {
        for (const b of plates.slice(rank + 1)) {
          if (a.kind === "rect" && b.kind === "rect") {
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
            expect(apart).toBe(true);
          }
        }
      }
    }
  });

  it("says a lost link under the frame, outlined in red, and leaves the map in sight", () => {
    const shapes = mapShapes(lost, fixes);
    const said = textShape(shapes, "LIAISON PERDUE · DERNIERES POSITIONS CONNUES");
    expect(said.y).toBeGreaterThan(500);
    expect(shapes).toContainEqual({ kind: "rect", x: 16, y: 52, width: 540, height: 448, tone: "danger", fill: false });
    expect(shapes.some((shape) => shape.kind === "rect" && shape.fill && shape.tone === "danger" && shape.y < 500)).toBe(false);
  });
});

describe("the map of the territory", () => {
  const territory = { scale: "territory" as const, selected: 0 };

  it("lays the relief under the frame, then the dark of the territory not explored", () => {
    const shapes = mapShapes(mission, fixes, territory);
    expect(shapes[4]).toMatchObject({ kind: "relief", scale: "territory", column: 0, row: 0, x: 16, y: 52 });
    const fog = shapes.findIndex((shape, index) => index > 4 && shape.kind !== "relief");
    expect(shapes.slice(4, fog).every((shape) => shape.kind === "relief")).toBe(true);
    expect(shapes[fog]).toMatchObject({ kind: "rect", tone: "back", fill: true });
    expect(texts(shapes)).toContain("CARTE DU TERRITOIRE");
    expect(texts(shapes)).toContain("100 M");
  });

  it("names the camp and Dune 7 small, and leaves out the names of the zones inside the camp", () => {
    const names = texts(mapShapes(mission, fixes, territory));
    expect(names).toContain("CAMP");
    expect(names).not.toContain("HELISURFACE");
    expect(names).not.toContain("TENTE LABO");
  });

  it("shows the panel of the sites in place of the legend", () => {
    const names = texts(mapShapes(mission, fixes, territory));
    expect(names).toContain("AUCUN SITE CONNU");
    expect(names).not.toContain("LEGENDE");
    expect(texts(mapShapes(mission, fixes))).toEqual(expect.arrayContaining(["T, MOLETTE : TERRITOIRE", "SOURIS : DEPLACER LA CARTE"]));
  });
});
