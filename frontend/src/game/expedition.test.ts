import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import {
  BATTERY_RESERVE,
  expeditionPose,
  launchExpedition,
  MULE_SPEED,
  planExpedition,
  runExpedition,
  WATER_HAUL,
} from "./expedition";
import { itineraryTo } from "./itinerary";
import { ROBOT_DRAIN } from "./machines";
import { inCrevasseField } from "./relief";
import { SITE_IDS, type SiteId } from "./sites";
import { DAY_START, type Machine, type MissionState, startMission } from "./state";
import { tick } from "./tick";

/** Day 1 at dawn with every site discovered, before the QG sent its map of the canyon, the mule at the camp. */
const uncharted: MissionState = (() => {
  const start = startMission(7);
  const found = SITE_IDS.map((site) => ({ site, day: 1, minute: DAY_START }));
  return { ...start, exploration: { ...start.exploration, found } };
})();

/** The same morning with the map of the canyon in. */
const known: MissionState = { ...uncharted, survey: { ...uncharted.survey, shots: [0, 1, 2], analysis: 1 } };

function withMule(state: MissionState, changes: Partial<Machine>): MissionState {
  return { ...state, machines: { ...state.machines, mule: { ...state.machines.mule, ...changes } } };
}

/** Drives the expedition for some mission minutes, without the rest of the mission. */
function drive(state: MissionState, minutes: number): MissionState {
  return runExpedition(state, minutes, state);
}

describe("planExpedition", () => {
  it("gives the itinerary, its duration at the speed of the mule and the battery it takes", () => {
    const plan = planExpedition(known, "arch");
    const { length } = itineraryTo("arch")!;
    expect(plan.refusal).toBeNull();
    expect(plan.minutes).toBeCloseTo((2 * length) / MULE_SPEED);
    expect(plan.battery).toBeCloseTo(plan.minutes * ROBOT_DRAIN);
    expect(plan.hazards).toEqual([]);
  });

  it("names the difficult passages and the heat on the way", () => {
    expect(planExpedition(known, "crevasses").hazards).toContain("PASSAGE DIFFICILE : CREVASSES");
    expect(planExpedition(known, "seep").hazards).toContain("PASSAGE ETROIT : LIT DU CANYON");
    const noon = { ...known, minute: 11 * 60 };
    expect(planExpedition(noon, "seep").hazards).toContain("CHALEUR : MULE EN SURCHAUFFE");
    // A near site is a trip short enough for the motors to bear the heat of noon.
    expect(planExpedition(noon, "belvedere").hazards).toEqual([]);
    expect(planExpedition(noon, "belvedere").minutes).toBeLessThan(60);
  });

  it("is slower and dearer for a degraded mule", () => {
    const sound = planExpedition(known, "arch");
    const degraded = planExpedition(withMule(known, { status: "degraded" }), "arch");
    expect(degraded.minutes).toBeCloseTo(sound.minutes * 2);
    expect(degraded.battery).toBeCloseTo(sound.battery * 3);
  });

  it("refuses with the reason", () => {
    const refusal = (state: MissionState, site: SiteId = "arch"): string | null => planExpedition(state, site).refusal;
    expect(refusal(startMission(7))).toBe("SITE NON DECOUVERT");
    expect(refusal(launchExpedition(known, "seep"))).toBe("MULE DEJA EN EXPEDITION");
    expect(refusal(withMule(known, { status: "down" }))).toBe("MULE EN PANNE");
    expect(refusal({ ...known, snake: { day: 1, until: 600, recalled: [] } })).toBe("SERPENT : ROBOTS AU CAMP");
    expect(refusal({ ...known, day: 2 })).toBe("MULE RESERVEE A L'OBJECTIF");
    expect(refusal(known, "summit")).toBe("AUCUN PASSAGE POUR LA MULE");
    const need = Math.ceil(planExpedition(known, "acacia").battery + BATTERY_RESERVE);
    expect(refusal(withMule(known, { battery: need - 1 }), "acacia")).toBe(`BATTERIE INSUFFISANTE : ${need} % REQUIS`);
    expect(refusal({ ...known, minute: 19 * 60 + 50 })).toBe("RETOUR APRES LA NUIT");
  });

  it("keeps the mule off the canyon until the QG sent its map, a site not discovered refused first", () => {
    expect(planExpedition(uncharted, "seep").refusal).toBe("CANYON SANS CARTE DU QG");
    expect(planExpedition(uncharted, "acacia").refusal).toBe("CANYON SANS CARTE DU QG");
    expect(planExpedition(uncharted, "arch").refusal).toBeNull();
    expect(planExpedition(startMission(7), "seep").refusal).toBe("SITE NON DECOUVERT");
    expect(launchExpedition(uncharted, "seep")).toBe(uncharted);
  });

  it("lets the mule go once the objective of the day is done", () => {
    const done = known.objectives.map((objective) => ({ ...objective, done: true }));
    expect(planExpedition({ ...known, day: 2, objectives: done }, "arch").refusal).toBeNull();
  });
});

describe("launchExpedition", () => {
  it("sends the mule out on the itinerary, by an order from the map", () => {
    const sent = applyCommand(known, { type: "expedition", site: "seep" });
    expect(sent.machines.mule.deployed).toBe(true);
    expect(sent.exploration.expedition).toMatchObject({ site: "seep", travelled: 0, path: itineraryTo("seep")!.path });
  });

  it("changes nothing when refused", () => {
    const unknown = startMission(7);
    expect(launchExpedition(unknown, "seep")).toBe(unknown);
  });
});

describe("expeditionPose", () => {
  it("drives out along the itinerary, then back the same way, facing the way it goes", () => {
    expect(expeditionPose(known)).toBeNull();
    const sent = launchExpedition(known, "wreck");
    const { path, length } = sent.exploration.expedition!;
    expect(expeditionPose(sent)).toMatchObject({ x: path[0][0], z: path[0][1] });
    const at = (travelled: number): MissionState => ({
      ...sent,
      exploration: { ...sent.exploration, expedition: { ...sent.exploration.expedition!, travelled } },
    });
    const out = expeditionPose(at(length / 2))!;
    const back = expeditionPose(at(length * 1.5))!;
    expect(out.x).toBeCloseTo(back.x);
    expect(out.z).toBeCloseTo(back.z);
    expect(Math.abs(Math.cos(out.heading - back.heading) + 1)).toBeLessThan(1e-9);
    expect(expeditionPose(at(length * 3))).toMatchObject({ x: path[0][0], z: path[0][1] });
  });
});

describe("runExpedition", () => {
  it("drives the mule at its speed, slower once degraded, not at all broken down", () => {
    const sent = launchExpedition(known, "arch");
    expect(drive(sent, 10).exploration.expedition?.travelled).toBeCloseTo(10 * MULE_SPEED);
    expect(drive(withMule(sent, { status: "degraded" }), 10).exploration.expedition?.travelled).toBeCloseTo(5 * MULE_SPEED);
    const down = withMule(sent, { status: "down" });
    expect(drive(down, 10)).toBe(down);
    expect(drive(known, 10)).toBe(known);
  });

  it("brings water back from the seep every time, and docks the mule", () => {
    const sent = launchExpedition(known, "seep");
    const back = drive(sent, (2 * sent.exploration.expedition!.length) / MULE_SPEED);
    expect(back.resources.water).toBe(known.resources.water + WATER_HAUL);
    expect(back.machines.mule.deployed).toBe(false);
    expect(back.exploration.expedition).toBeNull();
  });

  it("salvages a part from the wreck once, and nothing from a plain site", () => {
    const trip = (state: MissionState, site: SiteId): MissionState => {
      const sent = launchExpedition(state, site);
      return drive(sent, (2 * sent.exploration.expedition!.length) / MULE_SPEED);
    };
    const first = trip(known, "wreck");
    expect(first.resources.parts).toBe(known.resources.parts + 1);
    expect(first.exploration.hauled).toEqual(["wreck"]);
    expect(trip(first, "wreck").resources.parts).toBe(first.resources.parts);
    expect(trip(known, "arch").resources).toEqual(known.resources);
  });

  it("damages a mule driving into the crevasses", () => {
    let state = launchExpedition(known, "crevasses");
    while (state.machines.mule.status === "ok" && state.exploration.expedition) {
      state = drive(state, 1);
    }
    const { x, z } = expeditionPose(state)!;
    expect(inCrevasseField(x, z)).toBe(true);
    expect(state.machines.mule.status).toBe("degraded");
    expect(drive(state, 1).machines.mule.status).toBe("degraded");
  });

  it("drops the expedition when the mule is called back, and brings it home at nightfall", () => {
    const sent = launchExpedition(known, "arch");
    const called = applyCommand(sent, { type: "deploy", machine: "mule", deployed: false });
    expect(drive(called, 1).exploration.expedition).toBeNull();
    const night = runExpedition({ ...sent, day: 2 }, 1, sent);
    expect(night.exploration.expedition).toBeNull();
    expect(night.machines.mule.deployed).toBe(false);
  });

  it("runs with the mission clock", () => {
    const sent = launchExpedition(known, "arch");
    expect(tick(sent, 4).exploration.expedition?.travelled).toBeCloseTo(4 * MULE_SPEED);
  });
});
