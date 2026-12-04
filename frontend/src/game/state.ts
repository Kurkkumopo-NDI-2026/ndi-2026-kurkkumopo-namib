import { type Exploration, startExploration } from "./exploration";
import type { Destination } from "./sites";

/** Days of the raid, as in the brief of the mission: four days out of the camp. */
export const RAID_DAYS = 4;
/** The watch starts before dawn and ends after dusk, in minutes of the day. */
export const DAY_START = 5 * 60;
export const DAY_END = 20 * 60;
/** Mission minutes for one real second: a day of watch lasts ten minutes, so that events leave time to breathe. */
export const MISSION_MINUTES_PER_SECOND = (DAY_END - DAY_START) / 600;
/** Real seconds of play of a day of watch. */
export const DAY_SECONDS = (DAY_END - DAY_START) / MISSION_MINUTES_PER_SECOND;

/** What draws power in the camp. Each one can be put on standby from the cockpit. */
export const DEVICE_IDS = ["climate", "antenna", "monitors", "droneCharger", "robotCharger", "lab"] as const;
export type DeviceId = (typeof DEVICE_IDS)[number];

export interface Device {
  /** Name shown on the screens and on the switchboard. */
  readonly label: string;
  /** Power drawn while it runs, in watts. On standby it draws nothing. */
  readonly watts: number;
  readonly standby: boolean;
}

/** The machines the explorer commands from the cockpit. */
export const MACHINE_IDS = ["mule", "scout", "drone1", "drone2"] as const;
export type MachineId = (typeof MACHINE_IDS)[number];
export type MachineStatus = "ok" | "degraded" | "down";

export interface Machine {
  readonly label: string;
  /** Charge of its battery, from 0 to 100. */
  readonly battery: number;
  readonly status: MachineStatus;
  /** Out at work. Otherwise docked at the camp, where it can recharge. */
  readonly deployed: boolean;
  /** Minutes of exposure to more than 40 °C in the air while out. Falls back as it cools down. */
  readonly overheat: number;
}

/** What the camp has in store. */
export interface Resources {
  /** Energy in the batteries of the camp, in kWh. */
  readonly energy: number;
  /** Drinking water, in litres. */
  readonly water: number;
  /** Fuel of the backup generator, in litres. */
  readonly fuel: number;
  /** Spare parts: each repair takes one. */
  readonly parts: number;
}

/** The most the batteries of the camp can hold, in kWh. */
export const ENERGY_CAPACITY = 12;

/** How the explorer is doing. */
export interface Explorer {
  /** From 0, parched, to 100. */
  readonly hydration: number;
  /** Body temperature, in degrees Celsius. A heat stroke starts at 40. */
  readonly temperature: number;
}

/** Positions of the controls of the camp. */
export interface Camp {
  /** Folded panels are safe from the sand and produce nothing. */
  readonly panelsFolded: boolean;
  /** Braked turbines are safe from the gusts and produce nothing. */
  readonly turbinesBraked: boolean;
  /** Broken by a gust: no wind power until repaired. */
  readonly turbinesBroken: boolean;
  /** The backup generator burns fuel while it runs. */
  readonly generatorOn: boolean;
  /** Covered with sand by a storm: they produce less until cleaned. */
  readonly panelsSanded: boolean;
}

/** A sandstorm blowing over the camp. */
export interface Storm {
  /** Day of the raid it blows on: it dies down at dusk. */
  readonly day: number;
  /** Minute of that day it ends at. */
  readonly until: number;
}

/**
 * A snake the scout CH2019 found near the camp, while the robots are kept away from it.
 * It is gone at `until` or at dusk; the other ways out of the crisis leave no snake in the state.
 */
export interface Snake {
  readonly day: number;
  /** Minute of that day it moves off. */
  readonly until: number;
  /** Robots called back to the camp, sent out again once it is gone. */
  readonly recalled: readonly MachineId[];
}

/** What MIRA checks in the kit of the sortie, every morning. */
export const KIT_ITEMS = ["water", "radio", "phone", "beacon", "connectors"] as const;
export type KitItem = (typeof KIT_ITEMS)[number];

/** The last check of the kit of the sortie. */
export interface KitCheck {
  /** Day of the raid it was done on, 0 before the first one. */
  readonly day: number;
  readonly checked: readonly KitItem[];
  /** The item found faulty, null when the kit is complete. */
  readonly faulty: KitItem | null;
  /** Charge or filling of the faulty item, in %: 100 when none is. */
  readonly level: number;
  /** The faulty item was fixed before the sortie. */
  readonly fixed: boolean;
  /** Minute of that day the sortie leaves at: later when an item is fixed first. */
  readonly leavesAt: number;
}

export type CrisisKind = "sandstorm" | "kit" | "snake";

/** One way out of a crisis, with what it costs, in the words shown to the player. */
export interface CrisisOption {
  readonly label: string;
  readonly cost: string;
}

/** A decision the player has to take. The mission clock stops while one is open. */
export interface Crisis {
  readonly id: number;
  readonly kind: CrisisKind;
  readonly title: string;
  /** Two or three of them. */
  readonly options: readonly CrisisOption[];
  /** Real seconds left to choose. */
  readonly secondsLeft: number;
}

/** Who closed a crisis: the explorer, the countdown run out on him, or MIRA in his place. */
export type DecidedBy = "explorer" | "timeout" | "mira";

/** A crisis as it was closed, and with what. */
export interface Decision {
  readonly crisis: number;
  readonly kind: CrisisKind;
  readonly title: string;
  readonly day: number;
  readonly minute: number;
  /** The option taken, by its index, with its label and its cost in words. */
  readonly option: number;
  readonly label: string;
  readonly cost: string;
  readonly by: DecidedBy;
}

/** Something announced before it happens, so that getting ready pays off. */
export interface Forecast {
  readonly kind: CrisisKind;
  readonly day: number;
  /** Minute of the day it is expected at. */
  readonly minute: number;
  /** From 0 to 1. */
  readonly probability: number;
}

export interface Objective {
  readonly id: string;
  readonly label: string;
  /** Day of the raid it belongs to. */
  readonly day: number;
  readonly done: boolean;
  /** Share of the work done, from 0 to 1. */
  readonly progress: number;
}

/** A crisis closed: the real seconds it took, out of the seconds there were to decide. */
export interface Reaction {
  readonly seconds: number;
  readonly allowed: number;
}

/** How awake the explorer seems, from his own behaviour and his body. */
export type VigilanceLevel = "alert" | "tired" | "unresponsive";

/** A crisis MIRA closed in the explorer's place, and why: how little vigilant he was. */
export interface Takeover {
  readonly crisis: number;
  readonly title: string;
  /** Label of the option MIRA took. */
  readonly option: string;
  readonly level: Exclude<VigilanceLevel, "alert">;
}

/** What MIRA notes of the explorer without asking him anything. */
export interface VigilanceRecord {
  /** The last crises closed, oldest first. A countdown that ran out took all its seconds. */
  readonly reactions: readonly Reaction[];
  /** Real seconds since his last order. */
  readonly idleSeconds: number;
  /** Set when MIRA closed the last crisis in his place, null otherwise. */
  readonly takeover: Takeover | null;
}

/** A position of the stick on one axis: -1 back or left, 0 neutral, 1 forward or right. */
export type Stick = -1 | 0 | 1;

/**
 * Who flies the survey drone in the explorer's place, and what for: MIRA taking the photos by herself once the stick
 * was left alone, the photos asked by the explorer, a trip to a zone, or station kept behind a machine out at work.
 */
export type Autopilot =
  | { readonly mode: "mira" }
  | { readonly mode: "map" }
  | { readonly mode: "goto"; readonly zone: Destination }
  | { readonly mode: "follow"; readonly machine: MachineId };

/** The drone that photographs the canyon, as flown by the explorer or by the autopilot, and what the QG made of it. */
export interface Survey {
  /** Drone this flight belongs to, null when none flies. Another one starts from the helisurface. */
  readonly drone: MachineId | null;
  /** Position over the ground, in metres, in the frame of the zones. */
  readonly x: number;
  readonly z: number;
  /** Radians from +x towards +z: forward is (cos, sin) on (x, z). */
  readonly heading: number;
  /** Height above the sand under the drone, in metres. */
  readonly altitude: number;
  /** The stick as last set by the explorer: forward, right and up are 1. */
  readonly thrust: Stick;
  readonly strafe: Stick;
  readonly climb: Stick;
  /** Real seconds the stick has been left neutral during this flight. */
  readonly idle: number;
  /** Indices of the views of the canyon photographed so far, in the order they were. */
  readonly shots: readonly number[];
  /** Share of the analysis of the photos done by the QG, from 0 to 1: at 1, the map of the canyon is in. */
  readonly analysis: number;
  /** Who flies in the explorer's place, null while the stick is his. */
  readonly autopilot: Autopilot | null;
}

/** Standing orders of the switchboard, which MIRA keeps carrying out as the mission goes. */
export interface Modes {
  /** MIRA keeps on standby the devices the camp does not need now, and brings them back once it does. */
  readonly economy: boolean;
}

export type Outcome = "running" | "won" | "lost";
/** Why a lost mission was lost: the water ran out, or a heat stroke. */
export type LossReason = "water" | "heat";

/** Everything the game knows about the mission. Screens and MIRA only read it. */
export interface MissionState {
  /** Seed of the next random draw. */
  readonly seed: number;
  /** Day of the raid, from 1. */
  readonly day: number;
  /** Minute of the day. */
  readonly minute: number;
  readonly outcome: Outcome;
  /** Set when the mission is lost, null otherwise. */
  readonly lossReason: LossReason | null;
  readonly resources: Resources;
  readonly explorer: Explorer;
  readonly camp: Camp;
  readonly devices: Readonly<Record<DeviceId, Device>>;
  /** Devices MIRA put on standby by herself for lack of energy, in the order she shed them. */
  readonly shed: readonly DeviceId[];
  readonly modes: Modes;
  readonly machines: Readonly<Record<MachineId, Machine>>;
  /** Open crises, oldest first. Never more than two. */
  readonly crises: readonly Crisis[];
  readonly forecasts: readonly Forecast[];
  /** What will come but is not announced yet: each one turns into a forecast some time before. */
  readonly upcoming: readonly Forecast[];
  /** Last day whose events were drawn, 0 before the first one. */
  readonly plannedDay: number;
  /** Crises opened so far, which numbers the next one. */
  readonly crisesOpened: number;
  /** The last crises closed, oldest first. */
  readonly decisions: readonly Decision[];
  /** Crises MIRA closed in place of the explorer over the whole raid, beyond the few decisions kept. */
  readonly takeovers: number;
  readonly storm: Storm | null;
  readonly snake: Snake | null;
  readonly kit: KitCheck;
  readonly objectives: readonly Objective[];
  readonly vigilance: VigilanceRecord;
  readonly survey: Survey;
  /** The territory around the camp as the survey drone revealed it, and the trip of the mule to a site. */
  readonly exploration: Exploration;
}

const DEVICES: Readonly<Record<DeviceId, Device>> = {
  climate: { label: "Climatisation cockpit", watts: 900, standby: false },
  antenna: { label: "Antenne", watts: 150, standby: false },
  monitors: { label: "Mur d'écrans", watts: 300, standby: false },
  droneCharger: { label: "Recharge drones", watts: 400, standby: false },
  robotCharger: { label: "Recharge robots", watts: 600, standby: false },
  lab: { label: "Labo", watts: 250, standby: false },
};

const MACHINES: Readonly<Record<MachineId, Machine>> = {
  mule: { label: "Mule QrX16", battery: 100, status: "ok", deployed: false, overheat: 0 },
  scout: { label: "Éclaireur CH2019", battery: 100, status: "ok", deployed: true, overheat: 0 },
  drone1: { label: "Drone 1", battery: 100, status: "ok", deployed: true, overheat: 0 },
  drone2: { label: "Drone 2", battery: 100, status: "ok", deployed: false, overheat: 0 },
};

const OBJECTIVES: readonly Objective[] = [
  { id: "survey", label: "Cartographier le canyon", day: 1, done: false, progress: 0 },
  { id: "panels", label: "Nettoyer les panneaux solaires", day: 2, done: false, progress: 0 },
  { id: "samples", label: "Rapporter les relevés de la mule", day: 3, done: false, progress: 0 },
  { id: "report", label: "Envoyer le rapport au QG", day: 4, done: false, progress: 0 },
];

/** The mission at the first briefing. The same seed replays the same mission. */
export function startMission(seed: number): MissionState {
  return {
    seed,
    day: 1,
    minute: DAY_START,
    outcome: "running",
    lossReason: null,
    resources: { energy: 8, water: 12, fuel: 10, parts: 3 },
    explorer: { hydration: 100, temperature: 37 },
    camp: { panelsFolded: false, turbinesBraked: false, turbinesBroken: false, generatorOn: false, panelsSanded: false },
    devices: DEVICES,
    shed: [],
    modes: { economy: false },
    machines: MACHINES,
    crises: [],
    forecasts: [],
    upcoming: [],
    plannedDay: 0,
    crisesOpened: 0,
    decisions: [],
    takeovers: 0,
    storm: null,
    snake: null,
    kit: { day: 0, checked: [], faulty: null, level: 100, fixed: false, leavesAt: DAY_START },
    objectives: OBJECTIVES,
    vigilance: { reactions: [], idleSeconds: 0, takeover: null },
    survey: {
      drone: null,
      x: 0,
      z: 0,
      heading: 0,
      altitude: 0,
      thrust: 0,
      strafe: 0,
      climb: 0,
      idle: 0,
      shots: [],
      analysis: 0,
      autopilot: null,
    },
    exploration: startExploration(),
  };
}
