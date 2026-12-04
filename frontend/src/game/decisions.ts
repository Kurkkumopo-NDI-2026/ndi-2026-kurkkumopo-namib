import { fixKit, KIT_FIX_MINUTES, KIT_LEFT_PACE, kitTitle } from "./kit";
import { draw } from "./random";
import { carryOn, keepAway, SNAKE_DRONE_COST, SNAKE_HARM_CHANCE, SNAKE_MINUTES, trackSnake } from "./snake";
import {
  type Crisis,
  type CrisisKind,
  type CrisisOption,
  DAY_END,
  type DecidedBy,
  MACHINE_IDS,
  type Machine,
  type MachineId,
  type MachineStatus,
  type MissionState,
  type VigilanceLevel,
} from "./state";
import { countdownPace, noteReaction, takeOver, vigilanceLevel } from "./vigilance";

type Effect = (state: MissionState) => MissionState;

/** One way out of a crisis, and what it does to the mission. */
export interface Choice extends CrisisOption {
  readonly apply: Effect;
}

/** What the player is asked when a crisis opens. */
export interface Dilemma {
  /** Named as the mission stands when it opens. */
  readonly title: (state: MissionState) => string;
  /** Real seconds to choose. */
  readonly seconds: number;
  /** Two or three of them. The last one does nothing and is taken when time runs out on an alert explorer. */
  readonly choices: readonly Choice[];
  /** What comes once the choice is carried out, whatever it was. */
  readonly after: Effect;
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

const asIs: Effect = (state) => state;
const shelterCamp: Effect = (state) => ({ ...state, camp: { ...state.camp, panelsFolded: true, turbinesBraked: true } });

const DILEMMAS: Readonly<Record<CrisisKind, Dilemma>> = {
  sandstorm: {
    title: () => "Tempête de sable sur le camp",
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
        apply: asIs,
      },
    ],
    after: startStorm,
  },
  kit: {
    title: kitTitle,
    seconds: 30,
    choices: [
      {
        label: "REPARER AVANT LE DEPART",
        cost: `Eau, énergie ou pièce de rechange selon l'objet, et la sortie part ${KIT_FIX_MINUTES} min plus tard`,
        apply: fixKit,
      },
      {
        label: "PARTIR TEL QUEL",
        cost: `Le travail du jour avance ${100 - KIT_LEFT_PACE * 100} % moins vite`,
        apply: asIs,
      },
    ],
    after: asIs,
  },
  snake: {
    title: () => "CH2019 : SERPENT PRES DU CAMP",
    seconds: 30,
    choices: [
      {
        label: "RAPPELER LA MULE ET L'ECLAIREUR",
        cost: `Aucun risque, mais les robots restent au camp ${SNAKE_MINUTES} min et leur travail s'arrête`,
        apply: keepAway,
      },
      {
        label: "FAIRE SUIVRE LE SERPENT PAR UN DRONE",
        cost: `${SNAKE_DRONE_COST} % de la batterie d'un drone au camp ; sans drone assez chargé, les robots restent exposés`,
        apply: trackSnake,
      },
      {
        label: "CONTINUER LE TRAVAIL",
        cost: `Chaque robot dehors a ${SNAKE_HARM_CHANCE * 100} % de risque d'être endommagé`,
        apply: carryOn,
      },
    ],
    after: asIs,
  },
};

/** Crises closed the mission keeps a record of, about two days' worth. */
export const DECISIONS_KEPT = 8;

/** Opens a crisis of a kind, numbered after the ones before it, with its countdown full. */
export function openCrisis(state: MissionState, kind: CrisisKind): MissionState {
  const { title, seconds, choices } = DILEMMAS[kind];
  const id = state.crisesOpened + 1;
  const options = choices.map(({ label, cost }) => ({ label, cost }));
  const crisis = { id, kind, title: title(state), options, secondsLeft: seconds };
  return { ...state, crisesOpened: id, crises: [...state.crises, crisis] };
}

/**
 * Closes a crisis with one of its options, by the explorer unless said otherwise, notes how long it took and what was
 * taken, and carries out what follows. Unknown ones change nothing.
 */
export function decide(state: MissionState, crisisId: number, option: number, by: DecidedBy = "explorer"): MissionState {
  const crisis = state.crises.find(({ id }) => id === crisisId);
  const choice = crisis && DILEMMAS[crisis.kind].choices[option];
  if (!crisis || !choice) {
    return state;
  }
  const { seconds, after } = DILEMMAS[crisis.kind];
  const noted = noteReaction(state, seconds - crisis.secondsLeft, seconds);
  const { id, kind, title } = crisis;
  const { day, minute } = state;
  const decision = { crisis: id, kind, title, day, minute, option, label: choice.label, cost: choice.cost, by };
  const decisions = [...state.decisions, decision].slice(-DECISIONS_KEPT);
  const closed = { ...noted, decisions, crises: state.crises.filter((open) => open.id !== crisisId) };
  return after(choice.apply(closed));
}

/**
 * Time is up on a crisis. An alert explorer gets its last option, the one that does nothing.
 * A tired or unresponsive one does not: MIRA takes the first option, the safest, in his place.
 */
function timeUp(state: MissionState, crisis: Crisis, level: VigilanceLevel): MissionState {
  const { choices } = DILEMMAS[crisis.kind];
  if (level === "alert") {
    return decide(state, crisis.id, choices.length - 1, "timeout");
  }
  const takeover = { crisis: crisis.id, title: crisis.title, option: choices[0].label, level };
  const decided = decide(state, crisis.id, 0, "mira");
  return takeOver({ ...decided, takeovers: decided.takeovers + 1 }, takeover);
}

/**
 * Runs the countdown of the open crises by real seconds, while the mission clock stands still,
 * and faster once the explorer is unresponsive. Vigilance is judged before any time is up.
 */
export function runCountdown(state: MissionState, seconds: number): MissionState {
  if (state.outcome !== "running" || state.crises.length === 0 || seconds <= 0) {
    return state;
  }
  const level = vigilanceLevel(state);
  const elapsed = seconds * countdownPace(level);
  const crises = state.crises.map((crisis) => ({ ...crisis, secondsLeft: Math.max(0, crisis.secondsLeft - elapsed) }));
  return crises
    .filter(({ secondsLeft }) => secondsLeft === 0)
    .reduce<MissionState>((current, crisis) => timeUp(current, crisis, level), { ...state, crises });
}
