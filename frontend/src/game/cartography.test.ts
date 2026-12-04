import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import {
  ANALYSIS_MINUTES,
  analyse,
  CANYON_CELLS,
  CANYON_SITES,
  cartographyProgress,
  cartographyStage,
  inCanyonSites,
  isCharted,
  isTransmitting,
  roverShare,
} from "./cartography";
import { cellsWithin } from "./exploration";
import { CANYON } from "./relief";
import type { SiteId } from "./sites";
import { type MissionState, startMission } from "./state";

const ALL_SHOTS = [0, 1, 2];

function surveyed(shots: readonly number[], analysis = 0, state: MissionState = startMission(1)): MissionState {
  return { ...state, survey: { ...state.survey, shots, analysis } };
}

/** The mule some metres out on its way to a site, out of a trip 100 m long. */
function roving(state: MissionState, site: SiteId, travelled: number): MissionState {
  const expedition = { site, path: [], length: 100, travelled };
  return { ...state, exploration: { ...state.exploration, expedition } };
}

function read(state: MissionState, minutes: number): MissionState {
  return analyse(state, minutes, state);
}

const charted = surveyed(ALL_SHOTS, 1);

describe("isCharted", () => {
  it("is true once the QG read all of the photos", () => {
    expect(isCharted(startMission(1))).toBe(false);
    expect(isCharted(surveyed(ALL_SHOTS, 0.99))).toBe(false);
    expect(isCharted(charted)).toBe(true);
  });
});

describe("inCanyonSites", () => {
  it("knows the sites of the canyon from the others", () => {
    expect(CANYON_SITES.every(inCanyonSites)).toBe(true);
    expect(inCanyonSites("arch")).toBe(false);
  });
});

describe("isTransmitting", () => {
  it("is true while the antenna runs on the energy of the camp", () => {
    const start = startMission(1);
    expect(isTransmitting(start)).toBe(true);
    expect(isTransmitting(applyCommand(start, { type: "standby", device: "antenna", standby: true }))).toBe(false);
    expect(isTransmitting({ ...start, resources: { ...start.resources, energy: 0 } })).toBe(false);
  });
});

describe("roverShare", () => {
  it("is how far the mule is on its way out to a site of the canyon, once the map is in", () => {
    expect(roverShare(charted)).toBe(0);
    expect(roverShare(roving(charted, "seep", 40))).toBeCloseTo(0.4);
    expect(roverShare(roving(charted, "seep", 160))).toBe(1);
  });

  it("is none before the map is in, or for a site out of the canyon", () => {
    expect(roverShare(roving(surveyed(ALL_SHOTS, 0.5), "seep", 40))).toBe(0);
    expect(roverShare(roving(charted, "arch", 40))).toBe(0);
  });
});

describe("cartographyProgress", () => {
  it("weighs the photos, their analysis and the trip of the mule", () => {
    expect(cartographyProgress(startMission(1))).toBe(0);
    expect(cartographyProgress(surveyed([0]))).toBeCloseTo(0.4 / 3);
    expect(cartographyProgress(surveyed(ALL_SHOTS, 0.5))).toBeCloseTo(0.55);
    expect(cartographyProgress(roving(charted, "seep", 50))).toBeCloseTo(0.85);
  });

  it("is whole once the mule reached a site of the canyon", () => {
    expect(cartographyProgress(roving(charted, "mouth", 100))).toBe(1);
  });
});

describe("cartographyStage", () => {
  it("goes from the photos to their analysis, then to the trip of the mule", () => {
    expect(cartographyStage(surveyed([0, 1]))).toBe("photos");
    expect(cartographyStage(surveyed(ALL_SHOTS, 0.5))).toBe("analysis");
    expect(cartographyStage(charted)).toBe("rover");
  });

  it("is done once the objective is ticked off, whatever the steps", () => {
    const objectives = startMission(1).objectives.map((objective) => ({ ...objective, done: objective.id === "survey" }));
    expect(cartographyStage({ ...startMission(1), objectives })).toBe("done");
    const others = startMission(1).objectives.map((objective) => ({ ...objective, done: objective.id !== "survey" }));
    expect(cartographyStage({ ...startMission(1), objectives: others })).toBe("photos");
  });
});

describe("CANYON_CELLS", () => {
  it("covers the course of the canyon, each cell once", () => {
    expect(new Set(CANYON_CELLS).size).toBe(CANYON_CELLS.length);
    for (const [x, z] of CANYON.path) {
      expect(CANYON_CELLS).toEqual(expect.arrayContaining(cellsWithin(x, z, CANYON.shelfHalf)));
    }
  });
});

describe("analyse", () => {
  it("reads the photos as minutes go by, once all of them are taken", () => {
    const shot = surveyed(ALL_SHOTS);
    const halfway = read(shot, ANALYSIS_MINUTES / 2);
    expect(halfway.survey.analysis).toBeCloseTo(0.5);
    expect(halfway.exploration).toBe(shot.exploration);
  });

  it("waits for every photo, for the antenna, and stops once the map is in", () => {
    const missing = surveyed([0, 1]);
    expect(read(missing, 30)).toBe(missing);
    const off = applyCommand(surveyed(ALL_SHOTS), { type: "standby", device: "antenna", standby: true });
    expect(read(off, 30)).toBe(off);
    expect(read(charted, 30)).toBe(charted);
  });

  it("reveals the canyon and its views on the map once the reading is done, the sites found before kept as they were", () => {
    const start = startMission(1);
    const belvedere = { site: "belvedere" as const, day: 1, minute: 400 };
    const shot = surveyed(ALL_SHOTS, 0.9, { ...start, exploration: { ...start.exploration, found: [belvedere] } });
    const done = read(shot, ANALYSIS_MINUTES);
    expect(done.survey.analysis).toBe(1);
    expect(done.exploration.explored).toEqual(expect.arrayContaining([...CANYON_CELLS, ...start.exploration.explored]));
    expect(done.exploration.explored).toEqual([...new Set(done.exploration.explored)].sort((a, b) => a - b));
    expect(done.exploration.found).toEqual([
      belvedere,
      { site: "seep", day: start.day, minute: start.minute },
      { site: "mouth", day: start.day, minute: start.minute },
    ]);
  });
});
