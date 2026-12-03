import type { MachineId, MissionState, Objective } from "./state";

type Check = (state: MissionState) => boolean;

/** What an objective asks for: a check that the work goes on, kept up for some mission minutes. */
interface Work {
  readonly working: Check;
  readonly minutes: number;
}

/** A machine works while it is out of the camp and not broken down. */
const out =
  (id: MachineId): Check =>
  (state) =>
    state.machines[id].deployed && state.machines[id].status !== "down";

const WORK: Readonly<Partial<Record<string, Work>>> = {
  survey: { working: (state) => out("drone1")(state) || out("drone2")(state), minutes: 120 },
  panels: { working: out("mule"), minutes: 90 },
  samples: { working: out("mule"), minutes: 180 },
  report: { working: (state) => !state.devices.antenna.standby && state.resources.energy > 0, minutes: 60 },
};

function advance(objective: Objective, state: MissionState, minutes: number): Objective {
  const work = WORK[objective.id];
  if (objective.done || objective.day !== state.day || !work?.working(state)) {
    return objective;
  }
  const progress = Math.min(1, objective.progress + minutes / work.minutes);
  return { ...objective, progress, done: progress === 1 };
}

/** Objectives of the day move on while the right machine is at work, and are ticked off once done. */
export function advanceObjectives(state: MissionState, minutes: number, before: MissionState): MissionState {
  if (state.day !== before.day) {
    return state;
  }
  return { ...state, objectives: state.objectives.map((objective) => advance(objective, state, minutes)) };
}
