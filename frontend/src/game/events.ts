import { groundDrones, openCrisis } from "./decisions";
import { checkKit, KIT_CHECK_MINUTE } from "./kit";
import { draw } from "./random";
import { scoutWatching, watchSnake } from "./snake";
import type { CrisisKind, Forecast, MissionState } from "./state";
import type { System } from "./tick";

/** When an event of a kind comes, and how long before MIRA announces it. */
export interface Schedule {
  /** Chance that one comes on a day of the raid: at most one of each kind a day. */
  readonly chance: number;
  /** Earliest and latest minute of the day it may come at. */
  readonly window: (day: number) => readonly [number, number];
  /** Mission minutes between the forecast and the moment it may come: 0 for what is detected, not predicted. */
  readonly lead: number;
  /** How sure the forecast is, from its draw. */
  readonly reliability: (roll: number) => number;
  /** What happens when it comes: most open their crisis, some only on a condition. */
  readonly arrive: (state: MissionState) => MissionState;
}

/** Never more crises open at once. */
export const MAX_CRISES = 2;
/** Draws taken for each kind and day: whether it comes, when, and how sure the forecast is. */
const ROLLS = 3;

/** What is found by a check is sure. */
const certain = (): number => 1;

/** A forecast is right from 50 to 90 % of the time, by tenths. */
function forecastReliability(roll: number): number {
  return (5 + Math.floor(roll * 5)) / 10;
}

const SCHEDULES: Readonly<Record<CrisisKind, Schedule>> = {
  // The afternoon wind lifts the sand; the first morning is left to learn the cockpit.
  sandstorm: {
    chance: 0.6,
    lead: 2 * 60,
    window: (day) => [(day === 1 ? 14 : 10) * 60, 18 * 60],
    reliability: forecastReliability,
    arrive: (state) => openCrisis(state, "sandstorm"),
  },
  // Every morning before the sortie MIRA checks the kit: a faulty item opens its crisis at once.
  kit: {
    chance: 1,
    lead: 0,
    window: () => [KIT_CHECK_MINUTE, KIT_CHECK_MINUTE],
    reliability: certain,
    arrive: (state) => {
      const checked = checkKit(state);
      return checked.kit.faulty ? openCrisis(checked, "kit") : checked;
    },
  },
  // The scout finds a snake in the cool of the morning, when it is out to see it.
  snake: {
    chance: 0.4,
    lead: 0,
    window: () => [7 * 60, 12 * 60],
    reliability: certain,
    arrive: (state) => (scoutWatching(state) ? openCrisis(state, "snake") : state),
  },
};
/** Kinds in the order of their draws: a new kind goes last, so the ones before keep their draws of the day. */
const KINDS = Object.keys(SCHEDULES) as CrisisKind[];

function rolls(seed: number, count: number): { readonly values: number[]; readonly seed: number } {
  const values: number[] = [];
  let current = seed;
  for (let index = 0; index < count; index += 1) {
    const next = draw(current);
    values.push(next.value);
    current = next.seed;
  }
  return { values, seed: current };
}

function planEvent(kind: CrisisKind, day: number, [comes, when, sure]: readonly number[]): Forecast[] {
  const { chance, window, reliability } = SCHEDULES[kind];
  if (comes >= chance) {
    return [];
  }
  const [start, end] = window(day);
  return [{ kind, day, minute: start + Math.floor(when * (end - start)), probability: reliability(sure) }];
}

/** At the first moment of a day, draws what will come that day. */
function planDay(state: MissionState): MissionState {
  if (state.plannedDay >= state.day) {
    return state;
  }
  const { values, seed } = rolls(state.seed, KINDS.length * ROLLS);
  const planned = KINDS.flatMap((kind, index) =>
    planEvent(kind, state.day, values.slice(index * ROLLS, (index + 1) * ROLLS)),
  );
  return { ...state, seed, plannedDay: state.day, upcoming: [...state.upcoming, ...planned] };
}

/**
 * The night blows the storm away and leaves the forecasts of the day before behind.
 * Once a storm has died down, MIRA puts the camp back to work: panels unfolded, turbines released.
 */
function forgetPast(state: MissionState): MissionState {
  const today = (forecast: Forecast): boolean => forecast.day === state.day;
  const { storm, camp } = state;
  const blowing = storm !== null && storm.day === state.day && state.minute < storm.until;
  return {
    ...state,
    upcoming: state.upcoming.filter(today),
    forecasts: state.forecasts.filter(today),
    storm: blowing ? storm : null,
    camp: storm !== null && !blowing ? { ...camp, panelsFolded: false, turbinesBraked: false } : camp,
  };
}

/** While a storm blows, drones stay down and the gusts break the wind turbines left unbraked. */
function blow(state: MissionState): MissionState {
  if (!state.storm) {
    return state;
  }
  const { camp } = state;
  return groundDrones({ ...state, camp: { ...camp, turbinesBroken: camp.turbinesBroken || !camp.turbinesBraked } });
}

/** MIRA announces what is due within its lead time. */
function announce(state: MissionState): MissionState {
  const due = (forecast: Forecast): boolean => forecast.minute - SCHEDULES[forecast.kind].lead <= state.minute;
  return {
    ...state,
    upcoming: state.upcoming.filter((forecast) => !due(forecast)),
    forecasts: [...state.forecasts, ...state.upcoming.filter(due)],
  };
}

/** When its time comes, a forecast comes true or not, as likely as it said, and leaves the list. */
function comeTrue(state: MissionState, forecast: Forecast): MissionState {
  if (forecast.minute > state.minute || state.crises.length >= MAX_CRISES) {
    return state;
  }
  const roll = draw(state.seed);
  const passed = { ...state, seed: roll.seed, forecasts: state.forecasts.filter((other) => other !== forecast) };
  return roll.value < forecast.probability ? SCHEDULES[forecast.kind].arrive(passed) : passed;
}

/**
 * Blows the storm, keeps the robots from the snake, plans each day, announces what is coming,
 * and opens a crisis when it comes.
 */
export const events: System = (state) => {
  const announced = announce(planDay(watchSnake(blow(forgetPast(state)))));
  return announced.forecasts.reduce((state, forecast) => comeTrue(state, forecast), announced);
};
