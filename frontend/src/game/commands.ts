import { decide } from "./decisions";
import { setEconomy } from "./economy";
import { repairMachine } from "./machines";
import type { Autopilot, DeviceId, MachineId, MissionState } from "./state";
import { engage, photograph, type StickOrder, steer } from "./survey";
import { heedOrder } from "./vigilance";
import { launchExpedition } from "./expedition";
import type { SiteId } from "./sites";

/** An order given from the cockpit, by the player or by MIRA. */
export type Command =
  | { readonly type: "standby"; readonly device: DeviceId; readonly standby: boolean }
  | { readonly type: "economy"; readonly on: boolean }
  | { readonly type: "foldPanels"; readonly folded: boolean }
  | { readonly type: "brakeTurbines"; readonly braked: boolean }
  | { readonly type: "shelter"; readonly on: boolean }
  | { readonly type: "generator"; readonly on: boolean }
  | { readonly type: "deploy"; readonly machine: MachineId; readonly deployed: boolean }
  | { readonly type: "repair"; readonly machine: MachineId }
  | { readonly type: "choose"; readonly crisis: number; readonly option: number }
  | ({ readonly type: "steer" } & StickOrder)
  | { readonly type: "autopilot"; readonly autopilot: Autopilot | null }
  | { readonly type: "photo" }
  | { readonly type: "expedition"; readonly site: SiteId };

/**
 * The mission once an order is carried out. Orders are ignored once the mission is over.
 * Every order counts as a sign of activity of the explorer, even one that changes nothing.
 */
export function applyCommand(state: MissionState, command: Command): MissionState {
  if (state.outcome !== "running") {
    return state;
  }
  return carryOut(heedOrder(state), command);
}

function carryOut(state: MissionState, command: Command): MissionState {
  switch (command.type) {
    case "standby": {
      // Once the player switches a device, it is no longer one MIRA shed, nor one the economy mode would switch back.
      const device = { ...state.devices[command.device], standby: command.standby };
      const shed = state.shed.filter((id) => id !== command.device);
      const modes = { ...state.modes, economy: false };
      return { ...state, devices: { ...state.devices, [command.device]: device }, shed, modes };
    }
    case "economy":
      return setEconomy(state, command.on);
    case "foldPanels":
      return { ...state, camp: { ...state.camp, panelsFolded: command.folded } };
    case "brakeTurbines":
      return { ...state, camp: { ...state.camp, turbinesBraked: command.braked } };
    case "shelter":
      // The storm lever: panels folded and turbines braked together, or both back to work.
      return { ...state, camp: { ...state.camp, panelsFolded: command.on, turbinesBraked: command.on } };
    case "generator":
      return { ...state, camp: { ...state.camp, generatorOn: command.on } };
    case "deploy": {
      if (command.deployed && state.machines[command.machine].status === "down") {
        return state;
      }
      const machine = { ...state.machines[command.machine], deployed: command.deployed };
      return { ...state, machines: { ...state.machines, [command.machine]: machine } };
    }
    case "repair":
      return repairMachine(state, command.machine);
    case "choose":
      return decide(state, command.crisis, command.option);
    case "steer":
      return steer(state, command);
    case "autopilot":
      return engage(state, command.autopilot);
    case "photo":
      return photograph(state);
    case "expedition":
      return launchExpedition(state, command.site);
  }
}
