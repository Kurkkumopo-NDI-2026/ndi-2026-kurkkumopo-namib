import { isCharted } from "./cartography";
import { SHED_ORDER } from "./power";
import { type DeviceId, type MachineId, type MissionState } from "./state";
import { shotShare } from "./survey";

const DRONES: readonly MachineId[] = ["drone1", "drone2"];
const ROBOTS: readonly MachineId[] = ["mule", "scout"];

/** True when one of these machines waits at the camp with its battery short of full. */
function waitsForCharge(state: MissionState, ids: readonly MachineId[]): boolean {
  return ids.some((id) => !state.machines[id].deployed && state.machines[id].battery < 100);
}

/**
 * The antenna sends the report and the photos of the canyon the QG reads, and keeps the QG within reach while
 * something threatens the camp.
 */
function antennaNeeded(state: MissionState): boolean {
  const report = state.objectives.some(({ id, day, done }) => id === "report" && day === state.day && !done);
  const photos = shotShare(state) === 1 && !isCharted(state);
  return report || photos || state.crises.length > 0 || state.forecasts.length > 0 || state.storm !== null;
}

/**
 * What the camp needs now, by device: the air conditioning keeps Stéphane alive and the wall of screens is what he
 * watches, so both always run; a charger runs while a machine waits on it; the lab is never needed to get by.
 */
const NEEDS: Readonly<Record<DeviceId, (state: MissionState) => boolean>> = {
  climate: () => true,
  monitors: () => true,
  antenna: antennaNeeded,
  droneCharger: (state) => waitsForCharge(state, DRONES),
  robotCharger: (state) => waitsForCharge(state, ROBOTS),
  lab: () => false,
};

/** True when the camp needs a device now. */
export function isNeeded(state: MissionState, id: DeviceId): boolean {
  return NEEDS[id](state);
}

/**
 * In economy mode, MIRA goes down the list she sheds in and keeps on standby what is not needed now, bringing back
 * what is. The devices she shed for lack of energy stay hers to give back when the batteries recover.
 */
export function economize(state: MissionState): MissionState {
  if (!state.modes.economy) {
    return state;
  }
  const changed = SHED_ORDER.filter((id) => !state.shed.includes(id) && state.devices[id].standby === isNeeded(state, id));
  if (changed.length === 0) {
    return state;
  }
  const devices = { ...state.devices };
  for (const id of changed) {
    devices[id] = { ...devices[id], standby: !devices[id].standby };
  }
  return { ...state, devices };
}

/**
 * The economy lever. Pulled, MIRA puts on standby at once what the camp does not need, and keeps doing so. Pushed
 * back, everything comes back on but what she shed for lack of energy.
 */
export function setEconomy(state: MissionState, on: boolean): MissionState {
  const modes = { ...state.modes, economy: on };
  if (on) {
    return economize({ ...state, modes });
  }
  const devices = { ...state.devices };
  for (const id of SHED_ORDER.filter((device) => !state.shed.includes(device))) {
    devices[id] = { ...devices[id], standby: false };
  }
  return { ...state, modes, devices };
}
