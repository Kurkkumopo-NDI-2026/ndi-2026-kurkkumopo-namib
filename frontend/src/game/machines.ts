import {
  type DeviceId,
  MACHINE_IDS,
  type Machine,
  type MachineId,
  type MachineStatus,
  type MissionState,
} from "./state";
import type { System } from "./tick";
import { weatherOf } from "./weather";

/** A drone flies home by itself once its battery falls under this charge. */
export const DRONE_RETURN_BATTERY = 20;
/** A degraded machine works harder for the same job. */
export const DEGRADED_DRAIN = 1.5;
/** Above this air temperature, in degrees Celsius, the motors of the robots overheat while out. */
export const HEAT_LIMIT = 40;
/** Minutes out in the heat before a robot is degraded, then down. */
export const OVERHEAT_DEGRADED = 60;
export const OVERHEAT_DOWN = 150;
/** Minutes of exposure shed per minute out of the heat. */
const COOLING = 2;
/** Battery points a machine left out loses over the night. */
export const NIGHT_DRAIN = 25;
const SEVERITY: Readonly<Record<MachineStatus, number>> = { ok: 0, degraded: 1, down: 2 };

/** How a kind of machine uses and takes its charge. */
interface Profile {
  /**
   * Battery points used per mission minute while out: a drone flies about four and a half real minutes before it
   * turns home, long enough to map Dune 7 in one flight with some margin; a robot works most of a day.
   */
  readonly drain: number;
  /** Battery points taken per mission minute on its running charger. */
  readonly recharge: number;
  readonly charger: DeviceId;
  /** Flies home under DRONE_RETURN_BATTERY. */
  readonly returnsAlone: boolean;
  /** Its motors overheat above HEAT_LIMIT. */
  readonly heatProne: boolean;
}

const DRONE: Profile = { drain: 1 / 5, recharge: 1, charger: "droneCharger", returnsAlone: true, heatProne: false };
/** Battery points a robot uses per mission minute while out. */
export const ROBOT_DRAIN = 1 / 7;
const ROBOT: Profile = { drain: ROBOT_DRAIN, recharge: 0.5, charger: "robotCharger", returnsAlone: false, heatProne: true };
const PROFILES: Readonly<Record<MachineId, Profile>> = { mule: ROBOT, scout: ROBOT, drone1: DRONE, drone2: DRONE };

/** A machine out drains its battery; it stops where it stands when empty, a drone flies home when low. */
function work(machine: Machine, profile: Profile, minutes: number): Machine {
  if (machine.status === "down") {
    return machine;
  }
  const rate = machine.status === "degraded" ? profile.drain * DEGRADED_DRAIN : profile.drain;
  const battery = Math.max(0, machine.battery - rate * minutes);
  if (battery === 0) {
    return { ...machine, battery, status: "down" };
  }
  return { ...machine, battery, deployed: !(profile.returnsAlone && battery < DRONE_RETURN_BATTERY) };
}

/** True when the charger of the machine runs and the camp has energy to feed it. */
function charging(state: MissionState, profile: Profile): boolean {
  return !state.devices[profile.charger].standby && state.resources.energy > 0;
}

function charge(machine: Machine, profile: Profile, minutes: number, state: MissionState): Machine {
  if (!charging(state, profile)) {
    return machine;
  }
  return { ...machine, battery: Math.min(100, machine.battery + profile.recharge * minutes) };
}

function spend(machine: Machine, profile: Profile, minutes: number, state: MissionState): Machine {
  return machine.deployed ? work(machine, profile, minutes) : charge(machine, profile, minutes, state);
}

function worse(status: MachineStatus, other: MachineStatus): MachineStatus {
  return SEVERITY[other] > SEVERITY[status] ? other : status;
}

function heatDamage(overheat: number): MachineStatus {
  if (overheat >= OVERHEAT_DOWN) {
    return "down";
  }
  return overheat >= OVERHEAT_DEGRADED ? "degraded" : "ok";
}

/** A robot out in the heat builds up exposure and breaks down; anywhere else it cools down. */
function bake(machine: Machine, profile: Profile, minutes: number, hot: boolean): Machine {
  if (!profile.heatProne) {
    return machine;
  }
  if (machine.deployed && hot) {
    const overheat = Math.min(OVERHEAT_DOWN, machine.overheat + minutes);
    return { ...machine, overheat, status: worse(machine.status, heatDamage(overheat)) };
  }
  return { ...machine, overheat: Math.max(0, machine.overheat - COOLING * minutes) };
}

/** Over the night every machine cools down; docked ones fill up on a running charger, the others lose charge. */
function sleep(machine: Machine, profile: Profile, state: MissionState): Machine {
  if (machine.deployed) {
    const battery = Math.max(0, machine.battery - NIGHT_DRAIN);
    return { ...machine, battery, overheat: 0, status: battery === 0 ? "down" : machine.status };
  }
  const battery = state.devices[profile.charger].standby ? machine.battery : 100;
  return { ...machine, battery, overheat: 0 };
}

function mapMachines(state: MissionState, update: (machine: Machine, profile: Profile) => Machine): MissionState {
  const entries = MACHINE_IDS.map((id) => [id, update(state.machines[id], PROFILES[id])]);
  return { ...state, machines: Object.fromEntries(entries) as Record<MachineId, Machine> };
}

/**
 * Batteries and heat of the machines over the mission minutes, or over the night when the day
 * changed. The chargers draw their watts in the energy balance: here they only fill the batteries.
 */
export const updateMachines: System = (state, minutes, before) => {
  if (state.day !== before.day) {
    return mapMachines(state, (machine, profile) => sleep(machine, profile, state));
  }
  const hot = weatherOf(state).air > HEAT_LIMIT;
  return mapMachines(state, (machine, profile) =>
    bake(spend(machine, profile, minutes, state), profile, minutes, hot),
  );
};

/**
 * A spare part brings a docked machine back to sound and cool. Refused, the mission unchanged,
 * without a part, for a machine out or for one that is already sound.
 */
export function repairMachine(state: MissionState, id: MachineId): MissionState {
  const machine = state.machines[id];
  if (state.resources.parts < 1 || machine.deployed || machine.status === "ok") {
    return state;
  }
  return {
    ...state,
    resources: { ...state.resources, parts: state.resources.parts - 1 },
    machines: { ...state.machines, [id]: { ...machine, status: "ok", overheat: 0 } },
  };
}
