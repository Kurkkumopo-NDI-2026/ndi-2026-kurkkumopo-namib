import { compare, project } from "../game/projection";
import type { DeviceId, MachineId, MissionState } from "../game/state";
import { shout } from "../view/pages";
import { comparisonLines, outlookLines } from "./projectionText";
import { orderLabel, orderRefusal, type ToolCommand } from "./tools";

/**
 * Questions `SI ...` on the Minitel: "SI LABO VEILLE", "SI GROUPE", "SI RAPPEL DRONE", "SI REPLI PANNEAUX", "SI 2" on an
 * open crisis. Keywords, not grammar: the first thing named is the target, a word of action tells which way, and
 * without one the order is the other way from now. Words are matched by their start, so that "RAPPELLE" and
 * "RAPPELER" are both "RAPPEL".
 */

/** Which way an order goes: on, out, open; or off, in, closed; or `null` for the other way from now. */
type Way = boolean | null;

const ON_WORDS = ["ALLUM", "RALLUM", "MARCH", "DEMARR", "REMET", "DEPLOI", "DEPLOY", "SORS", "SORT", "LANC", "ENVOI"];
const OFF_WORDS = ["VEILL", "COUP", "ETEI", "ARRET", "STOP", "RAPPEL", "RENTR"];
const OPEN_WORDS = ["DEPLI", "OUVR", "LIBER"];
const CLOSE_WORDS = ["REPLI", "FERM", "FREIN"];
const REPAIR_WORD = "REPAR";
const CRISIS_OPTIONS = ["1", "2", "3"];

const DEVICE_WORDS: readonly (readonly [DeviceId, readonly string[]])[] = [
  ["climate", ["CLIM"]],
  ["antenna", ["ANTEN"]],
  ["monitors", ["ECRAN", "MONIT"]],
  ["lab", ["LABO"]],
];
const MACHINE_WORDS: readonly (readonly [MachineId, readonly string[]])[] = [
  ["mule", ["MULE", "QRX"]],
  ["scout", ["ECLAIR", "SCOUT", "CH2019"]],
  ["drone1", ["DRONE1"]],
  ["drone2", ["DRONE2"]],
];
const DRONES: readonly MachineId[] = ["drone1", "drone2"];

const startsAny = (word: string, stems: readonly string[]): boolean => stems.some((stem) => word.startsWith(stem));

class Words {
  constructor(readonly list: readonly string[]) {}

  has(stems: readonly string[]): boolean {
    return this.list.some((word) => startsAny(word, stems));
  }

  way(): Way {
    if (this.has([...ON_WORDS, ...OPEN_WORDS])) {
      return true;
    }
    return this.has([...OFF_WORDS, ...CLOSE_WORDS]) ? false : null;
  }
}

/** Uppercase words without accents, as typed on the Minitel. */
function wordsOf(input: string): Words {
  return new Words(
    shout(input)
      .split(/[^A-Z0-9]+/)
      .filter((word) => word !== ""),
  );
}

const towards = (way: Way, now: boolean): boolean => way ?? !now;

function charger(words: Words, way: Way, state: MissionState): ToolCommand | null {
  if (!words.has(["RECHARG", "CHARG"])) {
    return null;
  }
  const device: DeviceId = words.has(["DRONE"]) ? "droneCharger" : "robotCharger";
  return { type: "standby", device, standby: !towards(way, !state.devices[device].standby) };
}

function device(words: Words, way: Way, state: MissionState): ToolCommand | null {
  const found = DEVICE_WORDS.find(([, stems]) => words.has(stems));
  if (!found) {
    return null;
  }
  const [id] = found;
  return { type: "standby", device: id, standby: !towards(way, !state.devices[id].standby) };
}

function camp(words: Words, way: Way, state: MissionState): ToolCommand | null {
  const { panelsFolded, turbinesBraked, generatorOn } = state.camp;
  if (words.has(["PANNEAU"])) {
    return { type: "foldPanels", folded: !towards(way, !panelsFolded) };
  }
  if (words.has(["EOLIEN"])) {
    return { type: "brakeTurbines", braked: !towards(way, !turbinesBraked) };
  }
  return words.has(["GROUPE", "GENERAT"]) ? { type: "generator", on: towards(way, generatorOn) } : null;
}

/** The drone named by its number, or the one the order can move: out to recall, docked to send. */
function drone(words: Words, way: Way, state: MissionState): MachineId {
  const numbered = words.list.includes("2") ? "drone2" : "drone1";
  if (words.list.includes("1") || words.list.includes("2") || way === null) {
    return numbered;
  }
  return DRONES.find((id) => state.machines[id].deployed !== way) ?? numbered;
}

function machine(words: Words, way: Way, state: MissionState): ToolCommand | null {
  const named = MACHINE_WORDS.find(([, stems]) => words.has(stems))?.[0];
  const id = named ?? (words.has(["DRONE"]) ? drone(words, way, state) : null);
  if (id === null) {
    return null;
  }
  if (words.has([REPAIR_WORD])) {
    return { type: "repair", machine: id };
  }
  return { type: "deploy", machine: id, deployed: towards(way, state.machines[id].deployed) };
}

/** "SI 2" while a crisis is open: its second option. */
function option(words: Words, state: MissionState): ToolCommand | null {
  const picked = CRISIS_OPTIONS.find((number) => words.list.includes(number));
  const crisis = state.crises.at(0);
  return picked && crisis ? { type: "choose", crisis: crisis.id, option: Number(picked) - 1 } : null;
}

/** True when a message asks what an order would do: SI, then something MIRA can order. */
export function isWhatIf(input: string): boolean {
  const words = wordsOf(input);
  const targets = ["RECHARG", "CHARG", "PANNEAU", "EOLIEN", "GROUPE", "GENERAT", "DRONE"];
  const named = [...DEVICE_WORDS, ...MACHINE_WORDS].some(([, stems]) => words.has(stems));
  const numbered = CRISIS_OPTIONS.some((number) => words.list.includes(number));
  return words.list.includes("SI") && (named || numbered || words.has(targets));
}

/** The order a question `SI ...` asks about, or `null` when it names nothing MIRA can order. */
export function whatIfCommand(input: string, state: MissionState): ToolCommand | null {
  const words = wordsOf(input);
  const way = words.way();
  return (
    charger(words, way, state) ??
    device(words, way, state) ??
    camp(words, way, state) ??
    machine(words, way, state) ??
    option(words, state)
  );
}

/**
 * MIRA's answer to `SI ...`: what the order changes by tonight, computed with the rules of the game, or why it cannot be
 * given now. `null` when the question is not one.
 */
export function whatIfLines(input: string, state: MissionState): string[] | null {
  if (!isWhatIf(input)) {
    return null;
  }
  const command = whatIfCommand(input, state);
  if (!command) {
    return ["AUCUNE CRISE OUVERTE A CHOISIR."];
  }
  const refusal = orderRefusal(command, state);
  if (refusal) {
    return [refusal];
  }
  return comparisonLines(orderLabel(command, state), compare(state, command));
}

/** MIRA's answer to `PROJECTION` or `BILAN`: where the day is heading if nothing changes. */
export function projectionLines(state: MissionState): string[] {
  return outlookLines(state, project(state));
}
