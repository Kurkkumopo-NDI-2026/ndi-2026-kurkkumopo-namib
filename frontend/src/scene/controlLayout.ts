import type { Command } from "../game/commands";
import {
  type Camp,
  MACHINE_IDS,
  type MachineId,
  type MachineStatus,
  type MissionState,
} from "../game/state";

/** How a control is worked: pulled or pushed. */
export type ControlKind = "lever" | "brake" | "button";
export type Lamp = "green" | "amber" | "red" | "off";

/** What a control acts on in the mission. */
export type ControlTarget =
  | { readonly kind: "machine"; readonly machine: MachineId }
  | { readonly kind: "economy" | "shelter" | "generator" | "repair" };

export interface ControlSpec {
  /** Node name of the control in the scene. */
  readonly name: string;
  readonly kind: ControlKind;
  readonly target: ControlTarget;
  /** Short word printed under it. */
  readonly plate: string;
  /** Left (-1) or right (1) of the Minitel. */
  readonly side: -1 | 1;
  /** Where it sits on its panel, in metres from the centre; z grows towards the seat. */
  readonly x: number;
  readonly z: number;
}

/** What a control shows, and what a click on it does, for the mission as it stands. */
export interface Binding {
  /** Name of what it acts on, shown on the visor. */
  readonly name: string;
  /** Lever up, brake pulled, button in. */
  readonly on: boolean;
  readonly lamp: Lamp;
  /** The order a click sends: always the opposite of what the mission says now. */
  readonly order: Command;
  /** What the click does, in the words of the visor. */
  readonly action: string;
}

const MACHINE_PLATES: Readonly<Record<MachineId, string>> = {
  mule: "MULE",
  scout: "ÉCLAIREUR",
  drone1: "DRONE 1",
  drone2: "DRONE 2",
};

const STATUS_LAMPS: Readonly<Record<MachineStatus, Lamp>> = { ok: "green", degraded: "amber", down: "red" };

/** Each panel has two rows of two controls, spaced wide so that each one is large and easy to aim at. */
const BACK_ROW = -0.07;
const FRONT_ROW = 0.07;
const LEFT_COLUMN = -0.11;
const RIGHT_COLUMN = 0.11;

/**
 * Every control of the switchboard, eight in all: the camp on the left (economy mode, storm shelter, generator,
 * repair), a launch button per machine on the right.
 */
export const CONTROLS: readonly ControlSpec[] = [
  { name: "Control_economy", kind: "lever", target: { kind: "economy" }, plate: "ÉCO", side: -1, x: LEFT_COLUMN, z: BACK_ROW },
  { name: "Control_shelter", kind: "brake", target: { kind: "shelter" }, plate: "ABRI", side: -1, x: RIGHT_COLUMN, z: BACK_ROW },
  {
    name: "Control_generator",
    kind: "button",
    target: { kind: "generator" },
    plate: "GROUPE",
    side: -1,
    x: LEFT_COLUMN,
    z: FRONT_ROW,
  },
  { name: "Control_repair", kind: "button", target: { kind: "repair" }, plate: "RÉPARER", side: -1, x: RIGHT_COLUMN, z: FRONT_ROW },
  ...MACHINE_IDS.map(
    (machine, index): ControlSpec => ({
      name: `Control_${machine}`,
      kind: "button",
      target: { kind: "machine", machine },
      plate: MACHINE_PLATES[machine],
      side: 1,
      x: index % 2 === 0 ? LEFT_COLUMN : RIGHT_COLUMN,
      z: index < 2 ? BACK_ROW : FRONT_ROW,
    }),
  ),
];

function machineBinding(machine: MachineId, mission: MissionState): Binding {
  const { label, deployed, status } = mission.machines[machine];
  return {
    name: label,
    on: deployed,
    lamp: STATUS_LAMPS[status],
    order: { type: "deploy", machine, deployed: !deployed },
    action: deployed ? "rappeler" : "lancer",
  };
}

function economyBinding({ modes }: MissionState): Binding {
  return {
    name: "Mode économie",
    on: modes.economy,
    lamp: modes.economy ? "green" : "off",
    order: { type: "economy", on: !modes.economy },
    action: modes.economy ? "tout rallumer" : "MIRA met en veille ce qui ne sert pas",
  };
}

function shelterLamp({ panelsFolded, turbinesBraked, turbinesBroken }: Camp): Lamp {
  if (turbinesBroken) {
    return "red";
  }
  return panelsFolded || turbinesBraked ? "amber" : "green";
}

/** Pulled once both are safe; a half-sheltered camp is sheltered whole by the next pull. */
function shelterBinding(camp: Camp): Binding {
  const sheltered = camp.panelsFolded && camp.turbinesBraked;
  return {
    name: "Abri tempête",
    on: sheltered,
    lamp: shelterLamp(camp),
    order: { type: "shelter", on: !sheltered },
    action: sheltered ? "redéployer panneaux et éoliennes" : "replier les panneaux, freiner les éoliennes",
  };
}

function generatorBinding({ generatorOn }: Camp): Binding {
  return {
    name: "Groupe électrogène",
    on: generatorOn,
    lamp: generatorOn ? "green" : "off",
    order: { type: "generator", on: !generatorOn },
    action: generatorOn ? "arrêter" : "démarrer",
  };
}

/** The broken machine the repair button acts on: one at the camp first, the worst first, else one out there. */
function brokenMachine(mission: MissionState): MachineId | null {
  const broken = MACHINE_IDS.filter((id) => mission.machines[id].status !== "ok").sort(
    (one, other) =>
      Number(mission.machines[one].deployed) - Number(mission.machines[other].deployed) ||
      Number(mission.machines[other].status === "down") - Number(mission.machines[one].status === "down"),
  );
  return broken.at(0) ?? null;
}

/**
 * One repair button for every machine: lit red while a broken machine waits at the camp, amber while it is still out
 * there and must be recalled first. With nothing to repair, a press is refused.
 */
function repairBinding(mission: MissionState): Binding {
  const id = brokenMachine(mission);
  if (id === null) {
    return { name: "Réparation", on: false, lamp: "off", order: { type: "repair", machine: "mule" }, action: "rien à réparer" };
  }
  const { label, deployed } = mission.machines[id];
  const parts = mission.resources.parts;
  const action = deployed ? "à rappeler d'abord au camp" : `réparer (${parts} pièce${parts > 1 ? "s" : ""})`;
  return { name: label, on: false, lamp: deployed ? "amber" : "red", order: { type: "repair", machine: id }, action };
}

/** What a control shows and does for the mission as it stands. */
export function bindControl(target: ControlTarget, mission: MissionState): Binding {
  switch (target.kind) {
    case "machine":
      return machineBinding(target.machine, mission);
    case "economy":
      return economyBinding(mission);
    case "shelter":
      return shelterBinding(mission.camp);
    case "generator":
      return generatorBinding(mission.camp);
    case "repair":
      return repairBinding(mission);
  }
}

/** The visor line for a control under the reticle: "Groupe électrogène : démarrer". */
export function aimText(binding: Binding): string {
  return `${binding.name} : ${binding.action}`;
}
