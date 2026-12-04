import { describe, expect, it } from "vitest";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { DUNE_CELLS, flySurvey } from "../game/survey";
import { ZONES } from "../game/zones";
import {
  cameraOfKey,
  canSteer,
  compass,
  feedKeys,
  feedTitle,
  mastSubject,
  stickOf,
  surveyCamera,
  telemetry,
} from "./feed";

const start = startMission(1);
/** Drone 1 out on its survey, as on the first morning. */
const flying = flySurvey(start, 0.01);

function withMachine(id: MachineId, change: Partial<Machine>, mission: MissionState = start): MissionState {
  return { ...mission, machines: { ...mission.machines, [id]: { ...mission.machines[id], ...change } } };
}

describe("cameraOfKey", () => {
  it("picks the mast and the drones on 1 to 3, on the digit row of any layout or on the keypad", () => {
    expect(cameraOfKey("1", "Digit1")).toBe("mast");
    expect(cameraOfKey("&", "Digit1")).toBe("mast");
    expect(cameraOfKey("é", "Digit2")).toBe("drone1");
    expect(cameraOfKey("3", "Numpad3")).toBe("drone2");
    expect(cameraOfKey("2", "")).toBe("drone1");
  });

  it("leaves the other keys alone", () => {
    expect(cameraOfKey("4", "Digit4")).toBeNull();
    expect(cameraOfKey("z", "KeyW")).toBeNull();
  });
});

describe("stickOf", () => {
  it("is neutral without keys", () => {
    expect(stickOf(new Set())).toEqual({ thrust: 0, strafe: 0, climb: 0 });
  });

  it("goes forward on W (Z on AZERTY) or up, back on S or down", () => {
    expect(stickOf(new Set(["KeyW"]))).toEqual({ thrust: 1, strafe: 0, climb: 0 });
    expect(stickOf(new Set(["ArrowUp"]))).toEqual({ thrust: 1, strafe: 0, climb: 0 });
    expect(stickOf(new Set(["KeyS"]))).toEqual({ thrust: -1, strafe: 0, climb: 0 });
    expect(stickOf(new Set(["ArrowDown"]))).toEqual({ thrust: -1, strafe: 0, climb: 0 });
  });

  it("slides left on A (Q on AZERTY) or left, right on D or right, both with thrust", () => {
    expect(stickOf(new Set(["KeyA", "KeyW"]))).toEqual({ thrust: 1, strafe: -1, climb: 0 });
    expect(stickOf(new Set(["ArrowLeft"]))).toEqual({ thrust: 0, strafe: -1, climb: 0 });
    expect(stickOf(new Set(["KeyD"]))).toEqual({ thrust: 0, strafe: 1, climb: 0 });
    expect(stickOf(new Set(["ArrowRight"]))).toEqual({ thrust: 0, strafe: 1, climb: 0 });
  });

  it("climbs on Space and comes down on either Shift", () => {
    expect(stickOf(new Set(["Space"]))).toEqual({ thrust: 0, strafe: 0, climb: 1 });
    expect(stickOf(new Set(["ShiftLeft"]))).toEqual({ thrust: 0, strafe: 0, climb: -1 });
    expect(stickOf(new Set(["ShiftRight", "KeyW"]))).toEqual({ thrust: 1, strafe: 0, climb: -1 });
  });

  it("cancels out two opposite keys", () => {
    const all = ["KeyA", "KeyD", "KeyW", "ArrowDown", "Space", "ShiftLeft"];
    expect(stickOf(new Set(all))).toEqual({ thrust: 0, strafe: 0, climb: 0 });
  });
});

describe("surveyCamera and canSteer", () => {
  it("steer from the camera of the survey drone only", () => {
    expect(surveyCamera(start)).toBe("drone1");
    expect(canSteer(start, "drone1")).toBe(true);
    expect(canSteer(start, "mast")).toBe(false);
    expect(canSteer(start, "drone2")).toBe(false);
    expect(surveyCamera(withMachine("drone1", { deployed: false }))).toBeNull();
  });
});

describe("feedTitle", () => {
  it("names what the mast camera looks at", () => {
    expect(feedTitle(start, "mast", "CAMP", false)).toBe("CAMERA DU MAT · CAMP");
    expect(mastSubject(null)).toBe("CAMP");
    expect(mastSubject({ machine: "mule" })).toBe("MULE QRX16");
    expect(mastSubject({ spot: [0, 0], name: "EOLIENNES" })).toBe("EOLIENNES");
  });

  it("tells the survey from the camera of the survey drone", () => {
    expect(feedTitle(flying, "drone1", "", true)).toBe("CAMERA DRONE 1 · EN VOL VERS LA DUNE 7");
    const over = { ...flying, survey: { ...flying.survey, x: ZONES.dune7.x, z: ZONES.dune7.z, mapped: [0, 1] } };
    expect(feedTitle(over, "drone1", "", true)).toBe(`CAMERA DRONE 1 · CARTOGRAPHIE 2 / ${DUNE_CELLS.length}`);
    const mira = { ...flying, survey: { ...flying.survey, autopilot: { mode: "mira" as const } } };
    expect(feedTitle(mira, "drone1", "", true)).toBe("CAMERA DRONE 1 · MIRA AUX COMMANDES");
  });

  it("says a drone is on the ground, taking off, flying, coming back or broken down", () => {
    expect(feedTitle(start, "drone2", "", false)).toBe("CAMERA DRONE 2 · AU SOL, EN ATTENTE");
    const both = withMachine("drone2", { deployed: true });
    expect(feedTitle(both, "drone2", "", false)).toBe("CAMERA DRONE 2 · DECOLLAGE");
    expect(feedTitle(both, "drone2", "", true)).toBe("CAMERA DRONE 2 · SURVOL DES DUNES");
    expect(feedTitle(start, "drone2", "", true)).toBe("CAMERA DRONE 2 · RETOUR AU CAMP");
    const down = withMachine("drone2", { deployed: true, status: "down" });
    expect(feedTitle(down, "drone2", "", true)).toBe("CAMERA DRONE 2 · EN PANNE");
  });
});

describe("feedKeys", () => {
  it("shows the cameras, the one shown in brackets, and the stick when it works", () => {
    expect(feedKeys("mast", "JOUR", false)).toBe("[1 MAT]  2 DRONE 1  3 DRONE 2 · V JOUR");
    expect(feedKeys("drone1", "INFRAROUGE", true)).toBe("1 MAT  [2 DRONE 1]  3 DRONE 2 · V INFRAROUGE · ZQSD PILOTER");
  });
});

describe("compass", () => {
  it("counts the bearing clockwise from north, -z, east being +x", () => {
    expect(compass(Math.PI)).toBe("000 N");
    expect(compass(Math.PI / 2)).toBe("090 E");
    expect(compass(0)).toBe("180 S");
    expect(compass(-Math.PI / 2)).toBe("270 O");
    expect(compass((3 * Math.PI) / 4)).toBe("045 NE");
    expect(compass(Math.PI + 0.001)).toBe("000 N");
    expect(compass(Math.PI - (359.6 * Math.PI) / 180)).toBe("000 N");
  });
});

describe("telemetry", () => {
  it("reads the battery, the heading, the ground speed and the height of a drone", () => {
    expect(telemetry({ vision: "NUIT", battery: 86.6, heading: Math.PI / 2, speed: -3.5, height: 12.2 })).toEqual([
      "MODE NUIT",
      "BATT 87 %",
      "CAP 090 E",
      "VIT 13 KM/H",
      "HAUT 12 M",
    ]);
  });

  it("shows the mast on the power of the camp, never under the sand", () => {
    expect(telemetry({ vision: "JOUR", battery: null, heading: 0, speed: 0, height: -0.1 })).toEqual([
      "MODE JOUR",
      "ALIM CAMP",
      "CAP 180 S",
      "VIT 0 KM/H",
      "HAUT 0 M",
    ]);
  });
});
