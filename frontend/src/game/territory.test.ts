import { describe, expect, it } from "vitest";
import { cellsWithin, startExploration, TERRITORY_CELLS } from "./exploration";
import { SITE_IDS, SITES } from "./sites";
import { type MissionState, startMission } from "./state";
import {
  dayExploration,
  explorationLabel,
  explore,
  foundSites,
  isFound,
  NEWS_MINUTES,
  newDiscoveries,
  recentDiscovery,
  relayPace,
  RELAY_PACE,
  revealRadius,
    territoryShare,
} from "./territory";
import { tick } from "./tick";

const start = startMission(5);

/** The survey drone in flight at a place and a height. */
function flyingAt(x: number, z: number, altitude = 12, state: MissionState = start): MissionState {
  return { ...state, survey: { ...state.survey, drone: "drone1", x, z, altitude } };
}

describe("revealRadius", () => {
  it("grows with the height of the drone, up to a limit", () => {
    expect(revealRadius(0)).toBe(10);
    expect(revealRadius(12)).toBe(34);
    expect(revealRadius(40)).toBe(80);
    expect(revealRadius(-3)).toBe(10);
  });
});

describe("explore", () => {
  it("reveals the cells under the camera of the survey drone, more from higher up", () => {
    const low = explore(flyingAt(150, 150, 3));
    const fresh = cellsWithin(150, 150, revealRadius(3));
    expect(low.exploration.explored).toEqual(expect.arrayContaining(fresh));
    expect(low.exploration.explored).toEqual([...low.exploration.explored].sort((a, b) => a - b));
    const high = explore(flyingAt(150, 150, 40));
    expect(high.exploration.explored.length).toBeGreaterThan(low.exploration.explored.length);
  });

  it("changes nothing without a survey drone, or where all is known already", () => {
    const grounded = { ...start, machines: { ...start.machines, drone1: { ...start.machines.drone1, deployed: false } } };
    expect(explore(grounded)).toBe(grounded);
    const known = flyingAt(0, 0);
    expect(explore(known)).toBe(known);
  });

  it("discovers a site once the drone comes within its radius, once, with the time", () => {
    const { seep } = SITES;
    const near = { ...flyingAt(seep.x + seep.radius, seep.z), day: 2, minute: 600 };
    const found = explore(near);
    expect(found.exploration.found).toEqual([{ site: "seep", day: 2, minute: 600 }]);
    expect(isFound(found, "seep")).toBe(true);
    expect(isFound(found, "arch")).toBe(false);
    expect(explore(found).exploration.found).toHaveLength(1);
    expect(explore(flyingAt(seep.x + seep.radius + 1, seep.z)).exploration.found).toEqual([]);
  });

  it("runs with the mission clock", () => {
    const near = flyingAt(SITES.arch.x, SITES.arch.z);
    expect(foundSites(tick(near, 1))).toEqual([SITES.arch]);
  });
});

describe("the exploration objective", () => {
  const everything: MissionState = {
    ...start,
    exploration: {
      ...startExploration(),
      explored: TERRITORY_CELLS.slice(0, 64).map((_, index) => index),
      found: SITE_IDS.slice(0, 3).map((site) => ({ site, day: 1, minute: 300 })),
    },
  };

  it("counts the sites found and the share of the territory seen", () => {
    expect(territoryShare(everything)).toBe(0.25);
    expect(explorationLabel(everything)).toBe("EXPLORER : 3 / 10 SITES · 25 % DU TERRITOIRE");
    expect(explorationLabel(start).startsWith("EXPLORER : 0 / 10 SITES · ")).toBe(true);
  });

  it("keeps the last discovery as news for a while the same day", () => {
    const at = (day: number, minute: number): MissionState => ({ ...everything, day, minute });
    expect(recentDiscovery(at(1, 300 + NEWS_MINUTES - 1))).toBe(SITES[SITE_IDS[2]]);
    expect(recentDiscovery(at(1, 300 + NEWS_MINUTES))).toBeNull();
    expect(recentDiscovery(at(2, 300))).toBeNull();
    expect(recentDiscovery(start)).toBeNull();
  });

  it("sums the exploration of the day up for the recap of MIRA", () => {
    expect(dayExploration(everything)).toEqual([
      "Aujourd'hui, 3 sites découverts : Belvédère du canyon, Source du canyon, Embouchure du canyon.",
      "Territoire connu : 25 %, 3 sites sur 10.",
    ]);
    const one = { ...everything, exploration: { ...everything.exploration, found: everything.exploration.found.slice(0, 1) } };
    expect(dayExploration(one)[0]).toBe("Aujourd'hui, 1 site découvert : Belvédère du canyon.");
    expect(dayExploration({ ...everything, day: 2 })[0]).toBe("Aucun site découvert aujourd'hui.");
  });

  it("tells the sites found from one state to the next", () => {
    expect(newDiscoveries(start, everything).map(({ id }) => id)).toEqual(SITE_IDS.slice(0, 3));
    expect(newDiscoveries(everything, everything)).toEqual([]);
  });

  it("speeds the report up once a relay is found", () => {
    const summit = { ...start, exploration: { ...start.exploration, found: [{ site: "summit" as const, day: 1, minute: 0 }] } };
    expect(relayPace(summit, "report")).toBe(RELAY_PACE);
    expect(relayPace(summit, "panels")).toBe(1);
    expect(relayPace(start, "report")).toBe(1);
  });
});
