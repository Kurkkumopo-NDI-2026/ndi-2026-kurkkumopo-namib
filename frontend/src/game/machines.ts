import { type DeviceId, MACHINE_IDS, type Machine, type MachineId, type MissionState } from "./state";
import type { System } from "./tick";

/** A drone flies home by itself once its battery falls under this charge. */
export const DRONE_RETURN_BATTERY = 20;
/** A degraded machine works harder for the same job. */
const DEGRADED_DRAIN = 1.5;

/** How a kind of machine uses and takes its charge. */
interface Profile {
  /** Battery points used per mission minute while out: a drone flies a morning, a robot most of a day. */
  readonly drain: number;
  /** Battery points taken per mission minute on its running charger. */
  readonly recharge: number;
  readonly charger: DeviceId;
  /** Flies home under DRONE_RETURN_BATTERY. */
  readonly returnsAlone: boolean;
}

const DRONE: Profile = { drain: 1 / 3, recharge: 1, charger: "droneCharger", returnsAlone: true };
const ROBOT: Profile = { drain: 1 / 7, recharge: 0.5, charger: "robotCharger", returnsAlone: false };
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

function mapMachines(state: MissionState, update: (machine: Machine, profile: Profile) => Machine): MissionState {
  const entries = MACHINE_IDS.map((id) => [id, update(state.machines[id], PROFILES[id])]);
  return { ...state, machines: Object.fromEntries(entries) as Record<MachineId, Machine> };
}

/**
 * Batteries of the machines over the mission minutes. The chargers draw their watts in the energy
 * balance: here they only fill the batteries.
 */
export const updateMachines: System = (state, minutes) =>
  mapMachines(state, (machine, profile) => spend(machine, profile, minutes, state));
