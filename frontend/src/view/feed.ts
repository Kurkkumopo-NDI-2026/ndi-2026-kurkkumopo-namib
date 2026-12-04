import { DRONE_RETURN_BATTERY } from "../game/machines";
import { destination } from "../game/sites";
import type { MachineId, MissionState, Stick } from "../game/state";
import {
  CANYON_VIEWS,
  MAPPING_CEILING,
  nextView,
  type SurveyDrone,
  surveyActivity,
  surveyDrone,
  viewInFrame,
} from "../game/survey";
import type { Vision } from "../scene/crt";
import type { News } from "../scene/drone";
import { MACHINE_NAMES, machineActivity } from "./activity";
import { discoveryNote } from "./discovery";
import { shout } from "./pages";
import type { PilotMenu } from "./pilot";

/** The cameras the drone screen can show: on top of the weather mast, and under the nose of each drone. */
export const CAMERAS = ["mast", "drone1", "drone2"] as const;
export type CameraId = (typeof CAMERAS)[number];
const CAMERA_LABELS: Readonly<Record<CameraId, string>> = { mast: "MAT", drone1: "DRONE 1", drone2: "DRONE 2" };
const CAMERA_DIGITS = ["1", "2", "3"];

/** The position of the stick on its three axes, as the `steer` order sends it. */
export interface StickPosition {
  readonly thrust: Stick;
  readonly strafe: Stick;
  readonly climb: Stick;
}

export const NEUTRAL: StickPosition = { thrust: 0, strafe: 0, climb: 0 };

/**
 * Keys of the stick by `KeyboardEvent.code`, so that the same keys work on AZERTY (ZQSD) and QWERTY (WASD). Space
 * climbs and Shift comes down; Control is left out, as Control with W closes the tab in most browsers.
 */
const FORWARD = ["KeyW", "ArrowUp"];
const BACK = ["KeyS", "ArrowDown"];
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];
const UP = ["Space"];
const DOWN = ["ShiftLeft", "ShiftRight"];
export const STEER_CODES: readonly string[] = [...FORWARD, ...BACK, ...LEFT, ...RIGHT, ...UP, ...DOWN];

/** The camera picked by a key: 1 to 3 on the digit row, whatever the layout, or on the keypad. */
export function cameraOfKey(key: string, code: string): CameraId | null {
  const rank = CAMERA_DIGITS.findIndex((digit) => key === digit || code === `Digit${digit}` || code === `Numpad${digit}`);
  return rank < 0 ? null : CAMERAS[rank];
}

function axis(held: ReadonlySet<string>, minus: readonly string[], plus: readonly string[]): Stick {
  const pressed = (codes: readonly string[]): number => (codes.some((code) => held.has(code)) ? 1 : 0);
  return (pressed(plus) - pressed(minus)) as Stick;
}

/** The stick as the held keys set it: forward, right and up are 1; two opposite keys cancel out. */
export function stickOf(held: ReadonlySet<string>): StickPosition {
  return { thrust: axis(held, BACK, FORWARD), strafe: axis(held, LEFT, RIGHT), climb: axis(held, DOWN, UP) };
}

/** The camera of the survey drone, or `null` when none flies. */
export function surveyCamera(mission: MissionState): CameraId | null {
  const flown = surveyDrone(mission)?.machine;
  return CAMERAS.find((id) => id === flown) ?? null;
}

/** True when the camera shown is the one of the survey drone, which the explorer can then steer. */
export function canSteer(mission: MissionState, camera: CameraId): boolean {
  return surveyCamera(mission) === camera;
}

/** What the mast camera looks at: a machine that left or came back, a spot of the camp, or the camp. */
export function mastSubject(news: News | null): string {
  if (!news) {
    return "CAMP";
  }
  return "machine" in news ? MACHINE_NAMES[news.machine] : news.name;
}

/** What a drone does, as its own camera can tell: the survey, the flight, or what it does on the ground. */
function droneDoing(mission: MissionState, id: MachineId, flying: boolean): string {
  if (surveyDrone(mission)?.machine === id) {
    return surveyActivity(mission);
  }
  const { deployed, status } = mission.machines[id];
  if (status === "down" || (!flying && !deployed)) {
    return machineActivity(mission, id).long;
  }
  if (!deployed) {
    return "RETOUR AU CAMP";
  }
  return flying ? "SURVOL DES DUNES" : "DECOLLAGE";
}

/**
 * The top line of the feed: the camera and what it shows. The mast camera names what it looks at; the camera
 * of a drone tells what the drone does, `flying` when it is off the sand.
 */
export function feedTitle(mission: MissionState, camera: CameraId, subject: string, flying: boolean): string {
  if (camera === "mast") {
    return `CAMERA DU MAT · ${subject}`;
  }
  return `CAMERA ${CAMERA_LABELS[camera]} · ${droneDoing(mission, camera, flying)}`;
}

/**
 * The bottom lines of the feed: the cameras, the one shown in brackets, and the vision mode; then, on the camera of
 * the survey drone, the keys of the autopilot, or how to choose in its list while one is open.
 */
export function feedKeys(camera: CameraId, vision: Vision, steering: boolean, menu: PilotMenu = null): readonly string[] {
  const cameras = CAMERAS.map((id, rank) => {
    const key = `${CAMERA_DIGITS[rank]} ${CAMERA_LABELS[id]}`;
    return id === camera ? `[${key}]` : key;
  }).join("  ");
  const keys = `${cameras} · V ${vision}`;
  if (!steering) {
    return [keys];
  }
  const pilot = menu ? "CHIFFRE : CHOISIR · ECHAP : FERMER" : "P PHOTO · C AUTO · G ALLER · F SUIVRE · X STOP · ESPACE/MAJ : HAUT/BAS";
  return [keys, pilot];
}

/** Under this charge, in percent, the feed warns that the drone will soon fly home. */
export const BATTERY_WARNING = 35;

/** Who flies the survey drone and what for. */
function surveyStatus(mission: MissionState, drone: SurveyDrone): string {
  const photos = `PHOTOS ${mission.survey.shots.length} / ${CANYON_VIEWS.length}`;
  const autopilot = drone.autopilot;
  switch (autopilot?.mode) {
    case undefined:
      return "TU PILOTES · SOURIS : CAP · ZQSD : AVANCER · P : PHOTO";
    case "mira":
      return `MIRA PILOTE · ${photos}`;
    case "map":
      return `AUTOPILOTE · ${photos}`;
    case "goto": {
      const zone = destination(autopilot.zone);
      const distance = Math.round(Math.hypot(zone.x - drone.x, zone.z - drone.z));
      return `AUTOPILOTE · CAP SUR ${shout(zone.label)} · ${distance} M`;
    }
    case "follow":
      return `AUTOPILOTE · SUIVI ${MACHINE_NAMES[autopilot.machine]}`;
  }
}

/** Why a drone that is not the survey drone does what it does. */
function droneStatus(mission: MissionState, id: MachineId, flying: boolean): string {
  const { deployed, status, battery } = mission.machines[id];
  if (status === "down") {
    return "EN PANNE · RAPPELLE-LE AU PUPITRE";
  }
  if (deployed) {
    return "VOL PROGRAMME · L'AUTRE DRONE PHOTOGRAPHIE";
  }
  if (!flying) {
    return "AU SOL · LANCE LE DRONE AU PUPITRE";
  }
  return battery < DRONE_RETURN_BATTERY ? "RETOUR AU CAMP · BATTERIE FAIBLE" : "RETOUR AU CAMP · RAPPELE AU PUPITRE";
}

/**
 * The status line of the feed, in plain words: who flies the drone of the camera and what for, `flying` when it is
 * off the sand. The mast camera tells how to reach the drones.
 */
export function feedStatus(mission: MissionState, camera: CameraId, flying: boolean): string {
  if (camera === "mast") {
    return "VUE FIXE DU CAMP · 2 ET 3 : CAMERAS DES DRONES";
  }
  const drone = surveyDrone(mission);
  return drone?.machine === camera ? surveyStatus(mission, drone) : droneStatus(mission, camera, flying);
}

/** What the feed says of the photos of the canyon: the one to take now, or where the next view is and how far. */
function photoNotes(mission: MissionState, drone: SurveyDrone): string[] {
  const view = nextView(mission);
  if (!view) {
    return [];
  }
  if (drone.altitude > MAPPING_CEILING) {
    return [`TROP HAUT POUR LA PHOTO · MAX ${MAPPING_CEILING} M`];
  }
  if (viewInFrame(mission)) {
    return [`${view.label} DANS LE CADRE · P : PHOTO`];
  }
  const distance = Math.round(Math.hypot(view.x - drone.x, view.z - drone.z));
  return [`PROCHAINE PHOTO : ${view.label} · ${distance} M`, "VOLE JUSQU'A LA BALISE ORANGE"];
}

/**
 * The warnings of the feed of the survey drone: a battery soon too low to keep flying, and the next photo of the
 * canyon, to take now or to fly to. None on the other cameras.
 */
export function feedNotes(mission: MissionState, camera: CameraId): readonly string[] {
  const drone = surveyDrone(mission);
  if (drone?.machine !== camera) {
    return [];
  }
  const notes: string[] = [...discoveryNote(mission)];
  const battery = Math.round(mission.machines[camera].battery);
  if (battery < BATTERY_WARNING) {
    notes.push(`BATTERIE ${battery} % · RETOUR A ${DRONE_RETURN_BATTERY} %`);
  }
  return [...notes, ...photoNotes(mission, drone)];
}

const CARDINALS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

/** A heading of the scene (0 towards +z, π/2 towards +x) as a compass bearing: east is +x, north is -z. */
export function compass(heading: number): string {
  const degrees = (((180 - (heading * 180) / Math.PI) % 360) + 360) % 360;
  const rounded = Math.round(degrees) % 360;
  return `${String(rounded).padStart(3, "0")} ${CARDINALS[Math.round(rounded / 45) % 8]}`;
}

/** What a camera measures of itself, for the telemetry of the feed. */
export interface Readings {
  readonly vision: Vision;
  /** Charge of the battery of the drone in percent, or `null` for the mast, on the power of the camp. */
  readonly battery: number | null;
  /** Heading of the camera as the scene counts it. */
  readonly heading: number;
  /** Ground speed in metres per second. */
  readonly speed: number;
  /** Height above the sand under it, in metres. */
  readonly height: number;
}

/** The telemetry block of the feed, one reading per line, under the vision mode. */
export function telemetry({ vision, battery, heading, speed, height }: Readings): readonly string[] {
  return [
    `MODE ${vision}`,
    battery === null ? "ALIM CAMP" : `BATT ${Math.round(battery)} %`,
    `CAP ${compass(heading)}`,
    `VIT ${Math.round(Math.abs(speed) * 3.6)} KM/H`,
    `HAUT ${Math.round(Math.max(0, height))} M`,
  ];
}
