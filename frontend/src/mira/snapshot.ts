import { DRONE_RETURN_BATTERY } from "../game/machines";
import { powerBalance } from "../game/power";
import { type Outlook, type Projection, project } from "../game/projection";
import { DEVICE_IDS, ENERGY_CAPACITY, MACHINE_IDS, type MissionState } from "../game/state";
import { vitalReport } from "../game/vigilance";
import { weatherOf } from "../game/weather";
import { formatClock } from "../view/hud";

/** Longest label of a crisis or of one of its options the gateway takes. */
const LABEL_CHARS = 80;
/** Most forecasts sent, and the widest power in watts the backend takes either way. */
const MOST_FORECASTS = 3;
const MOST_WATTS = 20000;

const tenth = (value: number): number => Math.round(value * 10) / 10;
const hundredth = (value: number): number => Math.round(value * 100) / 100;
const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));
const kwh = (value: number): number => within(tenth(value), 0, 100);
const watts = (value: number): number => within(Math.round(value), -MOST_WATTS, MOST_WATTS);

function outlookSummary(outlook: Outlook) {
  return {
    time: formatClock(outlook.minute),
    energy: kwh(outlook.energy),
    low: { energy: kwh(outlook.low.energy), time: formatClock(outlook.low.minute) },
    shedding: outlook.shedding && { time: formatClock(outlook.shedding.minute), devices: outlook.shedding.devices },
    objective: outlook.objective === null ? null : Math.round(outlook.objective * 100),
    risk: outlook.risk,
  };
}

/**
 * A projection in plain numbers for the model and the QG: where the day ends if nothing announced comes, and the
 * energy if the announced event comes, with its reliability. Times as HH:MM, energy in kWh, objective in percent.
 */
export function projectionSummary(projection: Projection) {
  const { calm, forecast } = projection;
  return {
    ...outlookSummary(calm),
    forecast: forecast && {
      kind: forecast.kind,
      time: formatClock(forecast.minute),
      probability: hundredth(forecast.probability),
      energy: kwh(forecast.outlook.energy),
      risk: forecast.outlook.risk,
    },
  };
}

function powerSummary(state: MissionState) {
  const { solar, wind, generator, consumption, net } = powerBalance(state);
  return {
    solar: watts(solar),
    wind: watts(wind),
    generator: watts(generator),
    consumption: watts(consumption),
    net: watts(net),
    capacity: ENERGY_CAPACITY,
    shed: state.shed,
  };
}

/**
 * The compact state of the mission the gateway hands the model of MIRA with a question, in the names of
 * `MissionState` and within the bounds the backend checks: the clock, the weather and what is announced, the power
 * balance, and where the day is heading if nothing changes.
 */
export function missionSnapshot(state: MissionState) {
  const { energy, water, fuel, parts } = state.resources;
  const report = vitalReport(state);
  const weather = weatherOf(state);
  return {
    day: within(state.day, 1, 10),
    minute: within(Math.floor(state.minute), 0, 1440),
    time: formatClock(state.minute),
    outcome: state.outcome,
    resources: {
      energy: kwh(energy),
      water: within(tenth(water), 0, 1000),
      fuel: within(tenth(fuel), 0, 1000),
      parts: within(Math.floor(parts), 0, 100),
    },
    explorer: { hydration: within(report.hydration, 0, 100), temperature: within(report.temperature, 30, 45) },
    vigilance: { score: within(report.vigilanceScore, 0, 100), level: report.vigilanceLevel },
    weather: { air: weather.air, ground: weather.ground, wind: weather.wind, sunlight: weather.sunlight },
    forecasts: state.forecasts.slice(0, MOST_FORECASTS).map(({ kind, minute, probability }) => ({
      kind,
      time: formatClock(minute),
      probability: hundredth(probability),
    })),
    camp: state.camp,
    power: powerSummary(state),
    standby: DEVICE_IDS.filter((id) => state.devices[id].standby),
    machines: MACHINE_IDS.map((id) => {
      const { battery, status, deployed } = state.machines[id];
      return { id, battery: within(Math.round(battery), 0, 100), status, deployed };
    }),
    droneReturnBattery: DRONE_RETURN_BATTERY,
    crises: state.crises.slice(0, 2).map(({ id, title, options, secondsLeft }) => ({
      id,
      title: title.slice(0, LABEL_CHARS),
      options: options.slice(0, 3).map(({ label }) => label.slice(0, LABEL_CHARS)),
      secondsLeft: within(Math.ceil(secondsLeft), 0, 600),
    })),
    objective: state.objectives.find((objective) => objective.day === state.day)?.label.slice(0, LABEL_CHARS) ?? null,
    projection: projectionSummary(project(state)),
  };
}

export type MissionSnapshot = ReturnType<typeof missionSnapshot>;
