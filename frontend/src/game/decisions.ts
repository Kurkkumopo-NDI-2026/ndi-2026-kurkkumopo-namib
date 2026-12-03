import { draw } from "./random";
import {
  type CrisisKind,
  type CrisisOption,
  DAY_END,
  MACHINE_IDS,
  type Machine,
  type MachineId,
  type MachineStatus,
  type MissionState,
} from "./state";
import { noteReaction } from "./vigilance";

type Effect = (state: MissionState) => MissionState;

/** One way out of a crisis, and what it does to the mission. */
export interface Choice extends CrisisOption {
  readonly apply: Effect;
}

/** What the player is asked when a crisis opens. */
export interface Dilemma {
  readonly title: string;
  /** Real seconds to choose. */
  readonly seconds: number;
  /** Two or three of them. The last one does nothing and is taken when time runs out. */
  readonly choices: readonly Choice[];
  /** What comes once the choice is carried out, whatever it was. */
  readonly then: Effect;
}

/** Mission minutes a sandstorm blows: about half a real minute. */
export const STORM_MINUTES = 90;
const DRONES: readonly MachineId[] = ["drone1", "drone2"];
/** A machine left out in a storm breaks down below the first chance, and is damaged below the second. */
const MACHINE_DOWN_CHANCE = 0.15;
const MACHINE_HARM_CHANCE = 0.5;
/** Unfolded panels get covered with sand below this chance. */
const PANELS_SANDED_CHANCE = 0.7;

function mapMachines(state: MissionState, change: (machine: Machine, id: MachineId) => Machine): MissionState {
  const entries = MACHINE_IDS.map((id) => [id, change(state.machines[id], id)] as const);
  return { ...state, machines: Object.fromEntries(entries) as Record<MachineId, Machine> };
}

/** Drones may not fly in a storm: the ones out land at the camp. */
export function groundDrones(state: MissionState): MissionState {
  return mapMachines(state, (machine, id) => (DRONES.includes(id) ? { ...machine, deployed: false } : machine));
}

function harm(status: MachineStatus, roll: number): MachineStatus {
  if (roll < MACHINE_DOWN_CHANCE) {
    return "down";
  }
  return roll < MACHINE_HARM_CHANCE && status === "ok" ? "degraded" : status;
}

function exposeMachines(state: MissionState): MissionState {
  let seed = state.seed;
  const exposed = mapMachines(state, (machine) => {
    if (!machine.deployed) {
      return machine;
    }
    const roll = draw(seed);
    seed = roll.seed;
    return { ...machine, status: harm(machine.status, roll.value) };
  });
  return { ...exposed, seed };
}

function exposePanels(state: MissionState): MissionState {
  if (state.camp.panelsFolded) {
    return state;
  }
  const roll = draw(state.seed);
  const panelsSanded = state.camp.panelsSanded || roll.value < PANELS_SANDED_CHANCE;
  return { ...state, seed: roll.seed, camp: { ...state.camp, panelsSanded } };
}

/** The storm rises: drones land, and what is left out takes its chances. */
function startStorm(state: MissionState): MissionState {
  const storm = { day: state.day, until: Math.min(state.minute + STORM_MINUTES, DAY_END) };
  return exposePanels(exposeMachines(groundDrones({ ...state, storm })));
}

const shelterCamp: Effect = (state) => ({ ...state, camp: { ...state.camp, panelsFolded: true, turbinesBraked: true } });

const DILEMMAS: Readonly<Record<CrisisKind, Dilemma>> = {
  sandstorm: {
    title: "Tempête de sable sur le camp",
    seconds: 30,
    choices: [
      {
        label: "Tout mettre à l'abri : rappeler les robots, replier les panneaux, freiner les éoliennes",
        cost: "Rien ne casse, mais le travail du jour s'arrête et le camp ne produit plus",
        apply: (state) => shelterCamp(mapMachines(state, (machine) => ({ ...machine, deployed: false }))),
      },
      {
        label: "Protéger le camp : replier les panneaux, freiner les éoliennes",
        cost: "Les robots continuent dehors et risquent la panne",
        apply: shelterCamp,
      },
      {
        label: "Continuer et prendre le risque",
        cost: "Robots exposés, panneaux ensablés, éoliennes cassées par les rafales",
        apply: (state) => state,
      },
    ],
    then: startStorm,
  },
};

/** Opens a crisis of a kind, numbered after the ones before it, with its countdown full. */
export function openCrisis(state: MissionState, kind: CrisisKind): MissionState {
  const { title, seconds, choices } = DILEMMAS[kind];
  const id = state.crisesOpened + 1;
  const options = choices.map(({ label, cost }) => ({ label, cost }));
  const crisis = { id, kind, title, options, secondsLeft: seconds };
  return { ...state, crisesOpened: id, crises: [...state.crises, crisis] };
}

/**
 * Closes a crisis with one of its options, notes how long it took, and carries out what follows.
 * Unknown ones change nothing.
 */
export function decide(state: MissionState, crisisId: number, option: number): MissionState {
  const crisis = state.crises.find(({ id }) => id === crisisId);
  const choice = crisis && DILEMMAS[crisis.kind].choices[option];
  if (!crisis || !choice) {
    return state;
  }
  const { seconds, then } = DILEMMAS[crisis.kind];
  const noted = noteReaction(state, seconds - crisis.secondsLeft, seconds);
  const closed = { ...noted, crises: state.crises.filter(({ id }) => id !== crisisId) };
  return then(choice.apply(closed));
}

/**
 * Runs the countdown of the open crises by real seconds, while the mission clock stands still.
 * A crisis whose time is up takes its last option, the one that does nothing.
 */
export function runCountdown(state: MissionState, seconds: number): MissionState {
  if (state.outcome !== "running" || state.crises.length === 0 || seconds <= 0) {
    return state;
  }
  const crises = state.crises.map((crisis) => ({ ...crisis, secondsLeft: Math.max(0, crisis.secondsLeft - seconds) }));
  return crises
    .filter(({ secondsLeft }) => secondsLeft === 0)
    .reduce<MissionState>((current, { id, kind }) => decide(current, id, DILEMMAS[kind].choices.length - 1), { ...state, crises });
}
