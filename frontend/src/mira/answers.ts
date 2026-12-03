import { DRONE_RETURN_BATTERY, HEAT_LIMIT } from "../game/machines";
import { score } from "../game/mission";
import { powerBalance } from "../game/power";
import type { CrisisKind, DeviceId, MissionState } from "../game/state";
import { isCooled } from "../game/survival";
import { STORM_WIND, weatherOf } from "../game/weather";
import { formatClock } from "../view/hud";
import {
  type Advice,
  feverish,
  HEAT_RULE,
  machineAdvice,
  machineList,
  needOf,
  objectiveAdvice,
  STATUS_TEXT,
  thirsty,
  todayObjective,
  urgentAdvice,
} from "./advice";

/** Subjects on which MIRA gives advice, that "pourquoi" can explain afterwards. */
export type Topic = "status" | "weather" | "checklist" | "alerts" | "robots";

/** What MIRA says on a subject: facts first, then one piece of advice. */
export interface Answer {
  readonly lines: readonly string[];
  readonly advice: Advice;
}

/** Above this many alerts, the last ones are only counted. */
const MAX_ALERTS = 4;
const KIND_TEXT: Readonly<Record<CrisisKind, string>> = { sandstorm: "TEMPETE DE SABLE" };

function sure(probability: number): string {
  return `SURE A ${Math.round(probability * 100)} %`;
}

function deviceLabels(mission: MissionState, ids: readonly DeviceId[]): string {
  return ids.map((id) => mission.devices[id].label).join(", ");
}

function status(mission: MissionState): Answer {
  const { water, energy } = mission.resources;
  const { hydration, temperature } = mission.explorer;
  const { net } = powerBalance(mission);
  return {
    lines: [
      `EAU ${water.toFixed(1)} L, HYDRATATION ${Math.round(hydration)} %.`,
      `CORPS ${temperature.toFixed(1)} C, COCKPIT ${isCooled(mission) ? "" : "NON "}CLIMATISE.`,
      `STOCK ${energy.toFixed(1)} KWH, ${net < 0 ? "DEFICIT" : "SURPLUS"} ${Math.abs(net)} W.`,
    ],
    advice: urgentAdvice(mission),
  };
}

function weatherAdvice(mission: MissionState): Advice {
  const { air } = weatherOf(mission);
  const forecast = mission.forecasts[0];
  if (mission.storm) {
    return {
      text: `GARDE LES MACHINES AU CAMP JUSQU'A ${formatClock(mission.storm.until)}.`,
      why: [
        `VENT ${STORM_WIND} KM/H : LES DRONES RESTENT AU SOL,`,
        "LES EOLIENNES NON FREINEES CASSENT,",
        "LES PANNEAUX OUVERTS S'ENSABLENT.",
      ],
    };
  }
  if (forecast) {
    const at = formatClock(forecast.minute);
    return {
      text: `PREPARE LE CAMP AVANT ${at}.`,
      why: [
        `${KIND_TEXT[forecast.kind]} A ${at}, ${sure(forecast.probability)}.`,
        "REPLIE LES PANNEAUX, FREINE LES EOLIENNES,",
        "RENTRE LES ROBOTS : LE SABLE LES ABIME.",
      ],
    };
  }
  if (air > HEAT_LIMIT) {
    return { text: "GARDE LES ROBOTS AU CAMP.", why: [`AIR ${air} C.`, ...HEAT_RULE] };
  }
  return {
    text: "FAIS TRAVAILLER LES ROBOTS AU FRAIS.",
    why: [`AIR ${air} C, SOUS LES ${HEAT_LIMIT} C`, "OU LEURS MOTEURS SURCHAUFFENT."],
  };
}

function weather(mission: MissionState): Answer {
  const { air, ground, wind, humidity, sunlight } = weatherOf(mission);
  const storm = mission.storm ? [`TEMPETE DE SABLE JUSQU'A ${formatClock(mission.storm.until)}.`] : [];
  const forecasts = mission.forecasts.map(
    ({ kind, minute, probability }) => `${KIND_TEXT[kind]} PREVUE A ${formatClock(minute)}, ${sure(probability)}.`,
  );
  const announced = [...storm, ...forecasts];
  return {
    lines: [
      `${formatClock(mission.minute)} AIR ${air} C, SOL ${ground} C.`,
      `VENT ${wind} KM/H, HUMIDITE ${humidity} %, SOLEIL ${Math.round(sunlight * 100)} %.`,
      ...(announced.length > 0 ? announced : ["AUCUNE TEMPETE ANNONCEE."]),
    ],
    advice: weatherAdvice(mission),
  };
}

function checklist(mission: MissionState): Answer {
  const done = mission.objectives.filter((objective) => objective.done).length;
  const tally = `OBJECTIFS ATTEINTS : ${done} SUR ${mission.objectives.length}. SCORE ${score(mission)}.`;
  const today = todayObjective(mission);
  if (!today) {
    return { lines: ["AUCUN OBJECTIF AUJOURD'HUI.", tally], advice: objectiveAdvice(mission) };
  }
  const need = needOf(today, mission);
  const progress = `FAIT A ${Math.round(today.progress * 100)} %.`;
  return {
    lines: [
      `JOUR ${today.day} : ${today.label}.`,
      today.done ? `${progress} ATTEINT.` : `${progress} IL FAUT ${need.what}.`,
      tally,
    ],
    advice: objectiveAdvice(mission),
  };
}

function alertLines(mission: MissionState): string[] {
  const { camp, resources, explorer } = mission;
  const machines = machineList(mission);
  const flag = (on: boolean, text: string): string[] => (on ? [text] : []);
  return [
    ...mission.crises.map((crisis) => `${crisis.title} : ${Math.ceil(crisis.secondsLeft)} S.`),
    ...flag(mission.shed.length > 0, `MIRA A COUPE : ${deviceLabels(mission, mission.shed)}.`),
    ...machines.filter((machine) => machine.status !== "ok").map((m) => `${m.label} ${STATUS_TEXT[m.status]}.`),
    ...machines
      .filter((machine) => machine.battery < DRONE_RETURN_BATTERY)
      .map((machine) => `${machine.label} : BATTERIE ${Math.round(machine.battery)} %.`),
    ...flag(camp.turbinesBroken, "EOLIENNES CASSEES."),
    ...flag(camp.panelsSanded, "PANNEAUX ENSABLES."),
    ...flag(camp.panelsFolded && !mission.storm, "PANNEAUX REPLIES SANS TEMPETE."),
    ...flag(thirsty(mission), `EAU BASSE : ${resources.water.toFixed(1)} L.`),
    ...flag(feverish(mission), `STEPHANE A ${explorer.temperature.toFixed(1)} C.`),
  ];
}

function alerts(mission: MissionState): Answer {
  const found = alertLines(mission);
  const shown =
    found.length > MAX_ALERTS
      ? [...found.slice(0, MAX_ALERTS - 1), `ET ${found.length - MAX_ALERTS + 1} AUTRES ALERTES.`]
      : found;
  return { lines: shown.length > 0 ? shown : ["RIEN A SIGNALER."], advice: urgentAdvice(mission) };
}

const MACHINES_FINE: Advice = {
  text: "TOUT TOURNE, RIEN A FAIRE.",
  why: ["AUCUNE PANNE, AUCUNE SURCHAUFFE,", `AUCUNE BATTERIE DEHORS SOUS ${DRONE_RETURN_BATTERY} %.`],
};

function robots(mission: MissionState): Answer {
  return {
    lines: machineList(mission).map((machine) => {
      const where = machine.deployed ? "DEHORS" : "AU CAMP";
      return `${machine.label} : ${Math.round(machine.battery)} %, ${where}, ${STATUS_TEXT[machine.status]}.`;
    }),
    advice: machineAdvice(mission) ?? MACHINES_FINE,
  };
}

/** What MIRA answers on each subject, from the mission as it stands. */
export const ANSWERS: Readonly<Record<Topic, (mission: MissionState) => Answer>> = {
  status,
  weather,
  checklist,
  alerts,
  robots,
};
