import { isTransmitting } from "../game/cartography";
import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { energyAdvice, machineAdvice, needOf, todayObjective, urgentAdvice } from "../mira/advice";
import { minitelText } from "../mira/reply";
import { CONTROLS } from "../scene/controlLayout";
import { objectiveGuide } from "../view/guide";
import { controlId } from "./game";

interface Said {
  readonly text: string;
  readonly why: string;
}

export type Guide =
  | (Said & { readonly kind: "crisis" | "drone" | "map" | "wait" })
  | (Said & { readonly kind: "look"; readonly route: string })
  | (Said & { readonly kind: "control"; readonly control: string });

const MACHINE_CONTROLS: Readonly<Record<string, string>> = Object.fromEntries(
  CONTROLS.flatMap(({ target, plate }) => (target.kind === "machine" ? [[target.machine, controlId(plate)]] : [])),
);
const EXPLORER_ADVICE = ["REMETS LA CLIMATISATION.", "RESTE AU FRAIS.", "ECONOMISE L'EAU."];
const DRONES: readonly MachineId[] = ["drone1", "drone2"];
const LAUNCH = 0;
const PHOTOS = 1;
const ANALYSIS = 2;

export function guideOf(mission: MissionState): Guide {
  const advice = urgentAdvice(mission);
  const said: Said = { text: minitelText(advice.text), why: minitelText(advice.why.join(" ")) };
  if (mission.crises.length > 0) {
    return { ...said, kind: "crisis" };
  }
  if (EXPLORER_ADVICE.includes(advice.text)) {
    return { ...said, kind: "look", route: "cockpit" };
  }
  if (advice.text === energyAdvice(mission)?.text) {
    return { ...said, kind: "control", control: "eco" };
  }
  if (advice.text === machineAdvice(mission)?.text) {
    return machineGuide(mission, advice.text, said);
  }
  return objectiveGuideOf(mission, said);
}

function machineGuide(mission: MissionState, text: string, said: Said): Guide {
  const id = MACHINE_IDS.find((machine) => text.includes(mission.machines[machine].label));
  if (id && text.startsWith("RAPPELLE")) {
    return { ...said, kind: "control", control: MACHINE_CONTROLS[id] };
  }
  return { ...said, kind: "control", control: "reparer" };
}

function antennaControl(mission: MissionState): string {
  return mission.modes.economy ? "eco" : "groupe";
}

function objectiveGuideOf(mission: MissionState, said: Said): Guide {
  const today = todayObjective(mission);
  if (!today || today.done) {
    return { ...said, kind: "wait" };
  }
  return today.id === "survey" ? canyonGuide(mission, said) : workGuide(mission, said, needOf(today, mission));
}

function canyonGuide(mission: MissionState, said: Said): Guide {
  const rank = objectiveGuide(mission).steps.findIndex(({ state }) => state === "now");
  if (rank === LAUNCH) {
    const [control] = DRONES.filter((id) => mission.machines[id].status !== "down").map((id) => MACHINE_CONTROLS[id]);
    return { ...said, kind: "control", control };
  }
  if (rank === PHOTOS) {
    return { ...said, kind: "drone" };
  }
  if (rank === ANALYSIS) {
    return isTransmitting(mission) ? { ...said, kind: "wait" } : { ...said, kind: "control", control: antennaControl(mission) };
  }
  return { ...said, kind: "map" };
}

function workGuide(mission: MissionState, said: Said, need: ReturnType<typeof needOf>): Guide {
  if (need.met) {
    return { ...said, kind: "wait" };
  }
  const machine: MachineId | undefined = MACHINE_IDS.find((id) => need.what.includes(mission.machines[id].label));
  return { ...said, kind: "control", control: machine ? MACHINE_CONTROLS[machine] : antennaControl(mission) };
}
