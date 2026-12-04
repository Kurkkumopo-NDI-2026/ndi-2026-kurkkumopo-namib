import { DEVICE_IDS, MACHINE_IDS, type MissionState } from "../game/state";
import { vitalReport } from "../game/vigilance";

/** Longest label of a crisis or of one of its options the gateway takes. */
const LABEL_CHARS = 80;

const tenth = (value: number): number => Math.round(value * 10) / 10;
const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/**
 * The compact state of the mission the gateway hands the model of MIRA with a question, in the names of
 * `MissionState` and within the bounds the backend checks.
 */
export function missionSnapshot(state: MissionState) {
  const { energy, water, fuel, parts } = state.resources;
  const report = vitalReport(state);
  return {
    day: within(state.day, 1, 10),
    minute: within(Math.floor(state.minute), 0, 1440),
    outcome: state.outcome,
    resources: {
      energy: within(tenth(energy), 0, 100),
      water: within(tenth(water), 0, 1000),
      fuel: within(tenth(fuel), 0, 1000),
      parts: within(Math.floor(parts), 0, 100),
    },
    explorer: { hydration: within(report.hydration, 0, 100), temperature: within(report.temperature, 30, 45) },
    vigilance: { score: within(report.vigilanceScore, 0, 100), level: report.vigilanceLevel },
    camp: state.camp,
    standby: DEVICE_IDS.filter((id) => state.devices[id].standby),
    machines: MACHINE_IDS.map((id) => {
      const { battery, status, deployed } = state.machines[id];
      return { id, battery: within(Math.round(battery), 0, 100), status, deployed };
    }),
    crises: state.crises.slice(0, 2).map(({ id, title, options, secondsLeft }) => ({
      id,
      title: title.slice(0, LABEL_CHARS),
      options: options.slice(0, 3).map(({ label }) => label.slice(0, LABEL_CHARS)),
      secondsLeft: within(Math.ceil(secondsLeft), 0, 600),
    })),
    objective: state.objectives.find((objective) => objective.day === state.day)?.label.slice(0, LABEL_CHARS) ?? null,
  };
}

export type MissionSnapshot = ReturnType<typeof missionSnapshot>;
