import type { Command } from "../game/commands";
import {
  type Camp,
  DEVICE_IDS,
  type DeviceId,
  MACHINE_IDS,
  type MachineId,
  type MachineStatus,
  type MissionState,
} from "../game/state";

/** How a control is worked: flipped, pulled or pushed. */
export type ControlKind = "switch" | "lever" | "brake" | "button";
export type Lamp = "green" | "amber" | "red" | "off";

/** What a control acts on in the mission. */
export type ControlTarget =
  | { readonly kind: "device"; readonly device: DeviceId }
  | { readonly kind: "machine"; readonly machine: MachineId }
  | { readonly kind: "panels" | "turbines" | "generator" };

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
  /** Switch up, lever up, brake pulled, button in. */
  readonly on: boolean;
  readonly lamp: Lamp;
  /** The order a click sends: always the opposite of what the mission says now. */
  readonly order: Command;
  /** What the click does, in the words of the visor. */
  readonly action: string;
}

const DEVICE_PLATES: Readonly<Record<DeviceId, string>> = {
  climate: "CLIM",
  antenna: "ANTENNE",
  monitors: "ÉCRANS",
  droneCharger: "CHG DRONES",
  robotCharger: "CHG ROBOTS",
  lab: "LABO",
};

const MACHINE_PLATES: Readonly<Record<MachineId, string>> = {
  mule: "MULE",
  scout: "ÉCLAIREUR",
  drone1: "DRONE 1",
  drone2: "DRONE 2",
};

const STATUS_LAMPS: Readonly<Record<MachineStatus, Lamp>> = { ok: "green", degraded: "amber", down: "red" };

/** Each panel has two rows of controls. */
const BACK_ROW = -0.065;
const FRONT_ROW = 0.07;

/** Every control of the switchboard: the power switches on the left, energy and machines on the right. */
export const CONTROLS: readonly ControlSpec[] = [
  ...DEVICE_IDS.map(
    (device, index): ControlSpec => ({
      name: `Control_${device}`,
      kind: "switch",
      target: { kind: "device", device },
      plate: DEVICE_PLATES[device],
      side: -1,
      x: ((index % 3) - 1) * 0.15,
      z: index < 3 ? BACK_ROW : FRONT_ROW,
    }),
  ),
  { name: "Control_panels", kind: "lever", target: { kind: "panels" }, plate: "SOLAIRE", side: 1, x: -0.15, z: BACK_ROW },
  { name: "Control_turbines", kind: "brake", target: { kind: "turbines" }, plate: "ÉOLIENNES", side: 1, x: 0, z: BACK_ROW },
  { name: "Control_generator", kind: "button", target: { kind: "generator" }, plate: "GROUPE", side: 1, x: 0.15, z: BACK_ROW },
  ...MACHINE_IDS.map(
    (machine, index): ControlSpec => ({
      name: `Control_${machine}`,
      kind: "button",
      target: { kind: "machine", machine },
      plate: MACHINE_PLATES[machine],
      side: 1,
      x: (index - 1.5) * 0.115,
      z: FRONT_ROW,
    }),
  ),
];

function deviceBinding(device: DeviceId, mission: MissionState): Binding {
  const { label, standby } = mission.devices[device];
  return {
    name: label,
    on: !standby,
    lamp: standby ? "amber" : "green",
    order: { type: "standby", device, standby: !standby },
    action: standby ? "remettre en marche" : "mettre en veille",
  };
}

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

function panelsBinding({ panelsFolded }: Camp): Binding {
  return {
    name: "Panneaux solaires",
    on: !panelsFolded,
    lamp: panelsFolded ? "amber" : "green",
    order: { type: "foldPanels", folded: !panelsFolded },
    action: panelsFolded ? "déployer" : "replier",
  };
}

function turbinesLamp({ turbinesBraked, turbinesBroken }: Camp): Lamp {
  if (turbinesBroken) {
    return "red";
  }
  return turbinesBraked ? "amber" : "green";
}

function turbinesBinding(camp: Camp): Binding {
  return {
    name: "Éoliennes",
    on: camp.turbinesBraked,
    lamp: turbinesLamp(camp),
    order: { type: "brakeTurbines", braked: !camp.turbinesBraked },
    action: camp.turbinesBraked ? "desserrer le frein" : "serrer le frein",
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

/** What a control shows and does for the mission as it stands. */
export function bindControl(target: ControlTarget, mission: MissionState): Binding {
  switch (target.kind) {
    case "device":
      return deviceBinding(target.device, mission);
    case "machine":
      return machineBinding(target.machine, mission);
    case "panels":
      return panelsBinding(mission.camp);
    case "turbines":
      return turbinesBinding(mission.camp);
    case "generator":
      return generatorBinding(mission.camp);
  }
}

/** The visor line for a control under the reticle: "Labo : mettre en veille". */
export function aimText(binding: Binding): string {
  return `${binding.name} : ${binding.action}`;
}
