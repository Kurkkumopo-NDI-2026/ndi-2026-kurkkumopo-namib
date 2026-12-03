import { DRONE_RETURN_BATTERY } from "./machines";
import { draw } from "./random";
import { DAY_END, type MachineId, type MissionState } from "./state";

/** Mission minutes a snake stays near the camp: about eighteen real seconds. */
export const SNAKE_MINUTES = 60;
/** Battery points a drone spends following a snake. It must still fly home on its reserve. */
export const SNAKE_DRONE_COST = 30;
/** Chance that a robot left at work near the snake is damaged. */
export const SNAKE_HARM_CHANCE = 0.35;
/** The robots work on the ground, where the snake is. */
const ROBOTS: readonly MachineId[] = ["mule", "scout"];
const DRONES: readonly MachineId[] = ["drone1", "drone2"];

function setDeployed(state: MissionState, ids: readonly MachineId[], deployed: boolean): MissionState {
  const machines = { ...state.machines };
  for (const id of ids) {
    machines[id] = { ...machines[id], deployed };
  }
  return { ...state, machines };
}

/** Only the scout CH2019 detects snakes: it must be out and working. */
export function scoutWatching({ machines: { scout } }: MissionState): boolean {
  return scout.deployed && scout.status !== "down";
}

/** The robots at work come back and stay docked until the snake is gone. */
export function keepAway(state: MissionState): MissionState {
  const recalled = ROBOTS.filter((id) => state.machines[id].deployed);
  const snake = { day: state.day, until: Math.min(state.minute + SNAKE_MINUTES, DAY_END), recalled };
  return setDeployed({ ...state, snake }, recalled, false);
}

/** Each robot at work near the snake may be damaged, as the draw goes. A broken down one stays so. */
export function carryOn(state: MissionState): MissionState {
  let seed = state.seed;
  const machines = { ...state.machines };
  for (const id of ROBOTS.filter((robot) => machines[robot].deployed)) {
    const roll = draw(seed);
    seed = roll.seed;
    if (roll.value < SNAKE_HARM_CHANCE && machines[id].status === "ok") {
      machines[id] = { ...machines[id], status: "degraded" };
    }
  }
  return { ...state, seed, machines };
}

/**
 * A docked drone follows the snake and lands again, while the robots go on.
 * Without a drone ready, they take their chances.
 */
export function trackSnake(state: MissionState): MissionState {
  const ready = DRONES.find((id) => {
    const { deployed, status, battery } = state.machines[id];
    return !deployed && status !== "down" && battery >= DRONE_RETURN_BATTERY + SNAKE_DRONE_COST;
  });
  if (!ready) {
    return carryOn(state);
  }
  const drone = { ...state.machines[ready], battery: state.machines[ready].battery - SNAKE_DRONE_COST };
  return { ...state, machines: { ...state.machines, [ready]: drone } };
}

/** While the snake is near, the robots stay docked; once it is gone, the ones it called back go out again. */
export function watchSnake(state: MissionState): MissionState {
  const { snake } = state;
  if (!snake) {
    return state;
  }
  if (snake.day !== state.day) {
    return { ...state, snake: null };
  }
  if (state.minute < snake.until) {
    return setDeployed(state, ROBOTS, false);
  }
  const back = snake.recalled.filter((id) => state.machines[id].status !== "down");
  return setDeployed({ ...state, snake: null }, back, true);
}
