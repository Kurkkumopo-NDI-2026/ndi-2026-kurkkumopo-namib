import { describe, expect, it } from "vitest";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { CANYON_VIEWS, flySurvey, nextView } from "../game/survey";
import { ZONES } from "../game/zones";
import { applyCommand } from "../game/commands";
import type { Autopilot } from "../game/state";
import { MAPPING_CEILING } from "../game/survey";
import {
  BATTERY_WARNING,
  cameraOfKey,
  canSteer,
  compass,
  feedKeys,
  feedNotes,
  feedStatus,
  feedTitle,
  mastSubject,
  stickOf,
  surveyCamera,
  telemetry,
} from "./feed";

const start = startMission(1);
/** Drone 1 out on its survey, as on the first morning. */
const flying = flySurvey(start, 0.01);

/** The survey drone moved over a view of the canyon, at the cruise height, with the photos taken so far. */
function overView(rank: number, shots: readonly number[] = []): MissionState {
  const { x, z } = CANYON_VIEWS[rank];
  return { ...flying, survey: { ...flying.survey, x, z, shots } };
}

/** Every view of the canyon photographed. */
const ALL_SHOTS = CANYON_VIEWS.map((_, index) => index);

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
    expect(feedTitle(flying, "drone1", "", true)).toBe("CAMERA DRONE 1 · PHOTOS DU CANYON 0 / 3");
    expect(feedTitle(overView(0), "drone1", "", true)).toBe("CAMERA DRONE 1 · VUE DANS LE CADRE");
    expect(feedTitle(overView(0, ALL_SHOTS), "drone1", "", true)).toBe("CAMERA DRONE 1 · CANYON PHOTOGRAPHIE");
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
  it("shows the cameras, the one shown in brackets, and the keys of the autopilot when it works", () => {
    expect(feedKeys("mast", "JOUR", false)).toEqual(["[1 MAT]  2 DRONE 1  3 DRONE 2 · V JOUR"]);
    expect(feedKeys("drone1", "INFRAROUGE", true)).toEqual([
      "1 MAT  [2 DRONE 1]  3 DRONE 2 · V INFRAROUGE",
      "P PHOTO · C AUTO · G ALLER · F SUIVRE · X STOP · ESPACE/MAJ : HAUT/BAS",
    ]);
  });

  it("tells how to choose while a list of the autopilot is open", () => {
    expect(feedKeys("drone1", "JOUR", true, "goto")[1]).toBe("CHIFFRE : CHOISIR · ECHAP : FERMER");
  });
});

describe("feedStatus", () => {
  const engaged = (autopilot: Autopilot): MissionState => applyCommand(flying, { type: "autopilot", autopilot });

  it("says who flies the survey drone, and what for", () => {
    expect(feedStatus(flying, "drone1", true)).toBe("TU PILOTES · SOURIS : CAP · ZQSD : AVANCER · P : PHOTO");
    const mira = { ...flying, survey: { ...flying.survey, autopilot: { mode: "mira" as const }, shots: [1, 2] } };
    expect(feedStatus(mira, "drone1", true)).toBe("MIRA PILOTE · PHOTOS 2 / 3");
    expect(feedStatus(engaged({ mode: "map" }), "drone1", true)).toBe("AUTOPILOTE · PHOTOS 0 / 3");
    const distance = Math.round(Math.hypot(ZONES.dune7.x - flying.survey.x, ZONES.dune7.z - flying.survey.z));
    expect(feedStatus(engaged({ mode: "goto", zone: "dune7" }), "drone1", true)).toBe(
      `AUTOPILOTE · CAP SUR DUNE 7 · ${distance} M`,
    );
    expect(feedStatus(engaged({ mode: "follow", machine: "mule" }), "drone1", true)).toBe("AUTOPILOTE · SUIVI MULE QRX16");
  });

  it("says why the other drone does what it does", () => {
    expect(feedStatus(start, "drone2", false)).toBe("AU SOL · LANCE LE DRONE AU PUPITRE");
    expect(feedStatus(withMachine("drone2", { deployed: true }), "drone2", true)).toBe(
      "VOL PROGRAMME · L'AUTRE DRONE PHOTOGRAPHIE",
    );
    expect(feedStatus(withMachine("drone2", { battery: 19 }), "drone2", true)).toBe("RETOUR AU CAMP · BATTERIE FAIBLE");
    expect(feedStatus(start, "drone2", true)).toBe("RETOUR AU CAMP · RAPPELE AU PUPITRE");
    expect(feedStatus(withMachine("drone2", { status: "down" }), "drone2", false)).toBe(
      "EN PANNE · RAPPELLE-LE AU PUPITRE",
    );
  });

  it("tells how to reach the drones from the mast camera", () => {
    expect(feedStatus(start, "mast", false)).toBe("VUE FIXE DU CAMP · 2 ET 3 : CAMERAS DES DRONES");
  });
});

describe("feedNotes", () => {
  it("warns of a low battery before the drone flies home", () => {
    const done = overView(0, ALL_SHOTS);
    expect(feedNotes(done, "drone1")).toEqual([]);
    const low = withMachine("drone1", { battery: BATTERY_WARNING - 6.6 }, done);
    expect(feedNotes(low, "drone1")).toEqual(["BATTERIE 28 % · RETOUR A 20 %"]);
  });

  it("tells how far the next view of the canyon is, until it is in the frame and the photo can be taken", () => {
    const view = nextView(flying)!;
    const distance = Math.round(Math.hypot(view.x - flying.survey.x, view.z - flying.survey.z));
    expect(feedNotes(flying, "drone1")).toEqual([`PROCHAINE PHOTO : BELVEDERE · ${distance} M`, "VOLE JUSQU'A LA BALISE ORANGE"]);
    expect(feedNotes(overView(1, [0]), "drone1")).toEqual(["SOURCE DANS LE CADRE · P : PHOTO"]);
  });

  it("warns of a height too great for the photo", () => {
    const high = { ...overView(0), survey: { ...overView(0).survey, altitude: MAPPING_CEILING + 1 } };
    expect(feedNotes(high, "drone1")).toEqual(["TROP HAUT POUR LA PHOTO · MAX 25 M"]);
  });

  it("warns of nothing on the other cameras", () => {
    expect(feedNotes(withMachine("drone2", { battery: 5 }, flying), "drone2")).toEqual([]);
    expect(feedNotes(flying, "mast")).toEqual([]);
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
