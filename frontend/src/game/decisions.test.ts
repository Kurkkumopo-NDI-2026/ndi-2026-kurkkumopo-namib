import { describe, expect, it } from "vitest";
import { DECISIONS_KEPT, decide, openCrisis, runCountdown, STORM_MINUTES } from "./decisions";
import { KIT_CHECK_MINUTE, KIT_FIX_MINUTES } from "./kit";
import { carryOn, keepAway, trackSnake } from "./snake";
import { DAY_END, DAY_SECONDS, type MachineStatus, type MissionState, startMission } from "./state";
import { noteReaction, runVigilance } from "./vigilance";

const SAFE = 0;
const SHELTER = 1;
const CARRY_ON = 2;

/** The demo mission at 13:00, the storm on its doorstep. */
function stormAt(seed: number, minute = 13 * 60): MissionState {
  return openCrisis({ ...startMission(seed), minute }, "sandstorm");
}

function statusesOver(seeds: number, option: number): Set<MachineStatus> {
  const statuses = new Set<MachineStatus>();
  for (let seed = 0; seed < seeds; seed += 1) {
    statuses.add(decide(stormAt(seed), 1, option).machines.scout.status);
  }
  return statuses;
}

describe("openCrisis", () => {
  it("opens a sandstorm with three options, each with a cost, and its countdown full", () => {
    const state = stormAt(1);
    expect(state.crisesOpened).toBe(1);
    expect(state.crises).toHaveLength(1);
    const [crisis] = state.crises;
    expect(crisis).toMatchObject({ id: 1, kind: "sandstorm", title: "Tempête de sable sur le camp", secondsLeft: 30 });
    expect(crisis.options).toHaveLength(3);
    for (const option of crisis.options) {
      expect(Object.keys(option)).toEqual(["label", "cost"]);
      expect(option.cost.length).toBeGreaterThan(0);
    }
  });

  it("numbers each crisis after the ones before it", () => {
    const twice = openCrisis(stormAt(1), "sandstorm");
    expect(twice.crises.map(({ id }) => id)).toEqual([1, 2]);
  });
});

/** The first morning, the beacon of the kit found at 34 %, its crisis open. */
function beaconLow(): MissionState {
  const state = { ...startMission(1), minute: KIT_CHECK_MINUTE };
  const kit = { ...state.kit, day: 1, checked: [], faulty: "beacon" as const, level: 34, leavesAt: KIT_CHECK_MINUTE };
  return openCrisis({ ...state, kit }, "kit");
}

describe("snake crisis", () => {
  const snakeAt = (): MissionState => openCrisis({ ...startMission(2019), minute: 8 * 60 }, "snake");
  const closed = (): MissionState => ({ ...snakeAt(), crises: [] });

  it("opens with three options and thirty seconds", () => {
    const [crisis] = snakeAt().crises;
    expect(crisis).toMatchObject({ kind: "snake", title: "CH2019 : SERPENT PRES DU CAMP", secondsLeft: 30 });
    expect(crisis.options.map(({ cost }) => cost)).toEqual([
      "Aucun risque, mais les robots restent au camp 60 min et leur travail s'arrête",
      "30 % de la batterie d'un drone au camp ; sans drone assez chargé, les robots restent exposés",
      "Chaque robot dehors a 35 % de risque d'être endommagé",
    ]);
  });

  it("keeps the robots away, sends a drone after it, or carries on", () => {
    const noted = { vigilance: expect.anything(), decisions: expect.anything() };
    expect(decide(snakeAt(), 1, 0)).toEqual({ ...keepAway(closed()), ...noted });
    expect(decide(snakeAt(), 1, 1)).toEqual({ ...trackSnake(closed()), ...noted });
    expect(runCountdown(snakeAt(), 30)).toEqual({ ...carryOn(closed()), ...noted });
  });
});

describe("kit crisis", () => {
  it("opens named after the faulty item, with two options and thirty seconds", () => {
    const [crisis] = beaconLow().crises;
    expect(crisis).toMatchObject({ kind: "kit", title: "BALISE : PILE A 34 %", secondsLeft: 30 });
    expect(crisis.options.map(({ label }) => label)).toEqual(["REPARER AVANT LE DEPART", "PARTIR TEL QUEL"]);
    expect(crisis.options[1].cost).toBe("Le travail du jour avance 25 % moins vite");
  });

  it("fixes the item before the sortie, or lets it leave as it is", () => {
    expect(decide(beaconLow(), 1, 0).kit).toMatchObject({ fixed: true, leavesAt: KIT_CHECK_MINUTE + KIT_FIX_MINUTES });
    const left = decide(beaconLow(), 1, 1);
    expect(left.kit.fixed).toBe(false);
    expect(left.resources).toEqual(beaconLow().resources);
    expect(runCountdown(beaconLow(), 30)).toEqual({
      ...left,
      vigilance: expect.anything(),
      decisions: expect.anything(),
    });
  });
});

describe("decide", () => {
  it("calls everyone back and shelters the camp on the safe option, so nothing breaks", () => {
    const state = decide(stormAt(2019), 1, SAFE);
    expect(state.crises).toEqual([]);
    expect(Object.values(state.machines).every(({ deployed, status }) => !deployed && status === "ok")).toBe(true);
    expect(state.camp).toMatchObject({ panelsFolded: true, turbinesBraked: true, panelsSanded: false });
    expect(state.seed).toBe(2019);
  });

  it("starts the storm whatever the choice, for a while but never past dusk", () => {
    expect(decide(stormAt(1), 1, CARRY_ON).storm).toEqual({ day: 1, until: 13 * 60 + STORM_MINUTES });
    expect(decide(stormAt(1, DAY_END - 30), 1, SAFE).storm).toEqual({ day: 1, until: DAY_END });
  });

  it("lands the drones out, whatever the choice", () => {
    expect(stormAt(1).machines.drone1.deployed).toBe(true);
    expect(decide(stormAt(1), 1, CARRY_ON).machines.drone1).toMatchObject({ deployed: false, status: "ok" });
  });

  it("leaves the robots out on the shelter option, with the camp safe", () => {
    const state = decide(stormAt(5), 1, SHELTER);
    expect(state.machines.scout.deployed).toBe(true);
    expect(state.camp).toMatchObject({ panelsFolded: true, turbinesBraked: true, panelsSanded: false });
  });

  it("damages a robot left out, breaks it down or spares it, as the draw goes", () => {
    expect(statusesOver(60, SHELTER)).toEqual(new Set(["ok", "degraded", "down"]));
    expect(statusesOver(60, SAFE)).toEqual(new Set(["ok"]));
  });

  it("does not mend a damaged robot by luck", () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const state = stormAt(seed);
      const worn = {
        ...state,
        machines: { ...state.machines, scout: { ...state.machines.scout, status: "degraded" as const } },
      };
      expect(decide(worn, 1, CARRY_ON).machines.scout.status).not.toBe("ok");
    }
  });

  it("covers the panels left unfolded with sand, most of the time", () => {
    let sanded = 0;
    for (let seed = 0; seed < 100; seed += 1) {
      sanded += Number(decide(stormAt(seed), 1, CARRY_ON).camp.panelsSanded);
    }
    expect(sanded).toBeGreaterThan(50);
    expect(sanded).toBeLessThan(90);
  });

  it("draws the same outcome from the same seed", () => {
    expect(decide(stormAt(2019), 1, CARRY_ON)).toEqual(decide(stormAt(2019), 1, CARRY_ON));
    expect(decide(stormAt(2019), 1, CARRY_ON).seed).not.toBe(2019);
  });

  it("notes how many seconds the decision took out of the seconds allowed", () => {
    const state = decide(runCountdown(stormAt(1), 4.5), 1, SAFE);
    expect(state.vigilance.reactions).toEqual([{ seconds: 4.5, allowed: 30 }]);
  });

  it("keeps what was taken, by whom, when, the last few only", () => {
    const state = { ...stormAt(1), day: 2, minute: 600 };
    expect(decide(state, 1, SAFE).decisions).toEqual([
      {
        crisis: 1,
        kind: "sandstorm",
        title: "Tempête de sable sur le camp",
        day: 2,
        minute: 600,
        option: SAFE,
        label: state.crises[0].options[SAFE].label,
        cost: state.crises[0].options[SAFE].cost,
        by: "explorer",
      },
    ]);
    const full = {
      ...state,
      decisions: Array.from({ length: DECISIONS_KEPT }, () => decide(state, 1, SAFE).decisions[0]),
    };
    expect(decide(full, 1, CARRY_ON).decisions).toHaveLength(DECISIONS_KEPT);
    expect(decide(full, 1, CARRY_ON).decisions.at(-1)?.option).toBe(CARRY_ON);
  });

  it("changes nothing for an unknown crisis or option", () => {
    const state = stormAt(1);
    expect(decide(state, 9, SAFE)).toBe(state);
    expect(decide(state, 1, 3)).toBe(state);
  });
});

describe("runCountdown", () => {
  it("counts down the open crises in real seconds", () => {
    const state = runCountdown(openCrisis(stormAt(1), "sandstorm"), 12.5);
    expect(state.crises.map(({ secondsLeft }) => secondsLeft)).toEqual([17.5, 17.5]);
    expect(state.storm).toBeNull();
  });

  it("takes the last option, the one that does nothing, when time is up", () => {
    const state = runCountdown(stormAt(2019), 31);
    expect(state.crises).toEqual([]);
    expect(state.vigilance.takeover).toBeNull();
    const late = stormAt(2019);
    const timedOut = { ...late, crises: late.crises.map((crisis) => ({ ...crisis, secondsLeft: 0 })) };
    expect(state).toEqual(decide(timedOut, 1, CARRY_ON, "timeout"));
  });

  it("notes a countdown that ran out as a reaction that took all its seconds", () => {
    expect(runCountdown(stormAt(1), 31).vigilance.reactions).toEqual([{ seconds: 30, allowed: 30 }]);
  });

  it("lets MIRA take the safe option in place of a tired explorer, and keeps that she did", () => {
    const tired = noteReaction(stormAt(2019), 30, 30);
    const state = runCountdown(tired, 31);
    expect(state.crises).toEqual([]);
    expect(state.machines.scout).toMatchObject({ deployed: false, status: "ok" });
    expect(state.camp).toMatchObject({ panelsFolded: true, turbinesBraked: true, panelsSanded: false });
    expect(state.vigilance.takeover).toEqual({
      crisis: 1,
      title: "Tempête de sable sur le camp",
      option: "Tout mettre à l'abri : rappeler les robots, replier les panneaux, freiner les éoliennes",
      level: "tired",
    });
    expect(state.decisions.map(({ option, by }) => ({ option, by }))).toEqual([{ option: 0, by: "mira" }]);
    expect(state.takeovers).toBe(1);
    expect(runCountdown(stormAt(2019), 31).decisions.map(({ by }) => by)).toEqual(["timeout"]);
    expect(runCountdown(stormAt(2019), 31).takeovers).toBe(0);
  });

  it("does not wait the full time for an unresponsive explorer", () => {
    const unresponsive = runVigilance(noteReaction(stormAt(2019), 30, 30), 0.65 * DAY_SECONDS);
    expect(runCountdown(unresponsive, 5).crises[0].secondsLeft).toBe(15);
    const state = runCountdown(unresponsive, 10);
    expect(state.crises).toEqual([]);
    expect(state.camp.panelsFolded).toBe(true);
    expect(state.vigilance.takeover).toMatchObject({ crisis: 1, level: "unresponsive" });
  });

  it("leaves the decision to the explorer again once he answers a crisis himself", () => {
    const taken = runCountdown(noteReaction(stormAt(1), 30, 30), 31);
    const answered = decide(runCountdown(openCrisis(taken, "sandstorm"), 2), 2, CARRY_ON);
    expect(answered.vigilance.takeover).toBeNull();
  });

  it("only closes the crises whose time is up", () => {
    const later = runCountdown(stormAt(1), 20);
    const state = runCountdown(openCrisis(later, "sandstorm"), 10);
    expect(state.crises.map(({ id, secondsLeft }) => [id, secondsLeft])).toEqual([[2, 20]]);
  });

  it("changes nothing without a crisis, without time, or once the mission is over", () => {
    const calm = startMission(1);
    expect(runCountdown(calm, 5)).toBe(calm);
    const waiting = stormAt(1);
    expect(runCountdown(waiting, 0)).toBe(waiting);
    const lost: MissionState = { ...waiting, outcome: "lost" };
    expect(runCountdown(lost, 60)).toBe(lost);
  });
});
