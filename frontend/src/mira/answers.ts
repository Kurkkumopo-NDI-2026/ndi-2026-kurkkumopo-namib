import { kitReport } from "../game/kit";
import { DRONE_RETURN_BATTERY, HEAT_LIMIT, NIGHT_DRAIN } from "../game/machines";
import { NIGHT_HOURS, nightShedding, powerBalance } from "../game/power";
import {
  type CrisisKind,
  DAY_END,
  DEVICE_IDS,
  type DeviceId,
  ENERGY_CAPACITY,
  type MissionState,
} from "../game/state";
import { isCooled, NIGHT_WATER } from "../game/survival";
import { STORM_WIND, weatherOf } from "../game/weather";
import { formatClock } from "../view/hud";
import {
  type Advice,
  drainWhy,
  energyAdvice,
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
export type Topic = "status" | "weather" | "checklist" | "alerts" | "robots" | "energy" | "night";

/** What MIRA says on a subject: facts first, then one piece of advice. */
export interface Answer {
  readonly lines: readonly string[];
  readonly advice: Advice;
}

/** Above this many alerts, the last ones are only counted. */
const MAX_ALERTS = 4;
export const KIND_TEXT: Readonly<Record<CrisisKind, string>> = { sandstorm: "TEMPETE", kit: "PAQUETAGE", snake: "SERPENT" };

function reliable(probability: number): string {
  return `FIABLE A ${Math.round(probability * 100)} %`;
}

function balance(net: number): string {
  return `${net < 0 ? "DEFICIT" : "SURPLUS"} ${Math.abs(net)} W`;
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
      `ENERGIE ${energy.toFixed(1)} KWH, ${balance(net)}.`,
    ],
    advice: urgentAdvice(mission),
  };
}

function weatherAdvice(mission: MissionState): Advice {
  const { air } = weatherOf(mission);
  const forecast = mission.forecasts[0];
  if (mission.storm) {
    return {
      text: `TOUT AU CAMP JUSQU'A ${formatClock(mission.storm.until)}.`,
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
        `${KIND_TEXT[forecast.kind]} A ${at}, ${reliable(forecast.probability)}.`,
        "TIRE LE LEVIER ABRI : PANNEAUX ET EOLIENNES,",
        "RENTRE LES ROBOTS : LE SABLE LES ABIME.",
      ],
    };
  }
  if (air > HEAT_LIMIT) {
    return { text: "GARDE LES ROBOTS AU CAMP.", why: [`AIR ${air} C.`, ...HEAT_RULE] };
  }
  return {
    text: "SORS LES ROBOTS AU FRAIS.",
    why: [`AIR ${air} C, SOUS LES ${HEAT_LIMIT} C`, "OU LEURS MOTEURS SURCHAUFFENT."],
  };
}

function weather(mission: MissionState): Answer {
  const { air, ground, wind, humidity, sunlight } = weatherOf(mission);
  const storm = mission.storm ? `TEMPETE JUSQU'A ${formatClock(mission.storm.until)}` : "PAS DE TEMPETE";
  const forecasts = mission.forecasts.map(
    ({ kind, minute, probability }) => `${KIND_TEXT[kind]} PREVUE A ${formatClock(minute)}, ${reliable(probability)}.`,
  );
  return {
    lines: [
      `${formatClock(mission.minute)} AIR ${air} C, SOL ${ground} C.`,
      `VENT ${wind} KM/H, HUMIDITE ${humidity} %.`,
      `SOLEIL ${Math.round(sunlight * 100)} %, ${storm}.`,
      ...forecasts,
    ],
    advice: weatherAdvice(mission),
  };
}

function checklist(mission: MissionState): Answer {
  const done = mission.objectives.filter((objective) => objective.done).length;
  const tally = `OBJECTIFS ATTEINTS : ${done} SUR ${mission.objectives.length}. TIENS JUSQU'AU SOIR.`;
  const today = todayObjective(mission);
  if (!today) {
    return { lines: ["AUCUN OBJECTIF AUJOURD'HUI.", tally], advice: objectiveAdvice(mission) };
  }
  const need = needOf(today, mission);
  const progress = `FAIT A ${Math.round(today.progress * 100)} %`;
  return {
    lines: [
      `${today.label}.`,
      today.done ? `${progress}, ATTEINT.` : `${progress}, IL FAUT ${need.what}.`,
      tally,
      `${kitReport(mission).text}.`,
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
    ...flag(mission.snake !== null, "SERPENT PRES DU CAMP, ROBOTS A L'ABRI."),
    ...flag(kitReport(mission).faulty, `${kitReport(mission).text}.`),
    ...flag(mission.shed.length > 0, `J'AI COUPE : ${deviceLabels(mission, mission.shed)}.`),
    ...machines.filter((machine) => machine.status !== "ok").map((m) => `${m.label} ${STATUS_TEXT[m.status]}.`),
    ...machines
      .filter((machine) => machine.battery < DRONE_RETURN_BATTERY)
      .map((machine) => `${machine.label} : BATTERIE ${Math.round(machine.battery)} %.`),
    ...flag(camp.turbinesBroken, "EOLIENNES CASSEES."),
    ...flag(camp.panelsSanded, "PANNEAUX ENSABLES."),
    ...flag(camp.panelsFolded && !mission.storm, "PANNEAUX REPLIES SANS TEMPETE."),
    ...flag(thirsty(mission), `EAU BASSE : ${resources.water.toFixed(1)} L.`),
    ...flag(feverish(mission), `TON CORPS EST A ${explorer.temperature.toFixed(1)} C.`),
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

/** Where the player sees the machines on the ground. */
const MAP_HINT = "CARTE : ECRAN A GAUCHE DU BUREAU.";

function robots(mission: MissionState): Answer {
  return {
    lines: [
      ...machineList(mission).map((machine) => {
        const where = machine.deployed ? "DEHORS" : "AU CAMP";
        return `${machine.label} : ${Math.round(machine.battery)} %, ${where}, ${STATUS_TEXT[machine.status]}.`;
      }),
      MAP_HINT,
    ],
    advice: machineAdvice(mission) ?? MACHINES_FINE,
  };
}

function energyTopicAdvice(mission: MissionState): Advice {
  const { production, consumption, net } = powerBalance(mission);
  if (net >= 0) {
    return {
      text: "SURPLUS : RECHARGE LES MACHINES AU CAMP.",
      why: [`PRODUCTION ${production} W POUR ${consumption} W :`, `LE STOCK MONTE, JUSQU'A ${ENERGY_CAPACITY} KWH.`],
    };
  }
  return energyAdvice(mission) ?? { text: "SURVEILLE LE STOCK.", why: drainWhy(mission) };
}

function energy(mission: MissionState): Answer {
  const { solar, wind, generator, consumption, net } = powerBalance(mission);
  const running = generator > 0 ? `, GROUPE ELECTROGENE ${generator} W` : "";
  const standby = DEVICE_IDS.filter((id) => mission.devices[id].standby);
  const shed = nightShedding(mission);
  return {
    lines: [
      `SOLAIRE ${solar} W, EOLIEN ${wind} W${running}.`,
      `CONSOMMATION ${consumption} W, ${balance(net)}.`,
      ...(standby.length > 0 ? [`EN VEILLE : ${deviceLabels(mission, standby)}.`] : []),
      shed.length > 0 ? `LA NUIT, JE COUPERAIS ${deviceLabels(mission, shed)}.` : "LA NUIT PASSERAIT SANS COUPURE.",
    ],
    advice: energyTopicAdvice(mission),
  };
}

function nightAdvice(mission: MissionState, shed: readonly DeviceId[], out: string): Advice {
  if (shed.length > 0) {
    const { consumption } = powerBalance(mission);
    return {
      text: `TIRE LE LEVIER ECO AVANT ${formatClock(DAY_END)}.`,
      why: [
        `${NIGHT_HOURS} H SANS SOLEIL A ${consumption} W DEMANDENT`,
        `PLUS QUE LES ${mission.resources.energy.toFixed(1)} KWH EN STOCK.`,
        "JE COUPE ALORS LE MOINS UTILE D'ABORD.",
      ],
    };
  }
  if (out !== "") {
    return {
      text: `RENTRE ${out} AVANT ${formatClock(DAY_END)}.`,
      why: [`DEHORS, UNE MACHINE PERD ${NIGHT_DRAIN} % LA NUIT.`, "AU CAMP, SA RECHARGE LA REMPLIT SI ELLE TOURNE."],
    };
  }
  return { text: "LE CAMP EST PRET POUR LA NUIT.", why: ["LES BATTERIES TIENNENT,", "LES MACHINES SONT AU CAMP."] };
}

function night(mission: MissionState): Answer {
  const shed = nightShedding(mission);
  const out = machineList(mission)
    .filter((machine) => machine.deployed)
    .map((machine) => machine.label)
    .join(", ");
  const water = Math.max(0, mission.resources.water - NIGHT_WATER);
  return {
    lines: [
      `TU BOIS ${NIGHT_WATER} L, RESTE ${water.toFixed(1)} L.`,
      shed.length > 0 ? `JE COUPERAIS : ${deviceLabels(mission, shed)}.` : "LES BATTERIES TIENDRAIENT.",
      out === "" ? "TOUTES LES MACHINES SONT AU CAMP." : `PERDRAIENT ${NIGHT_DRAIN} % DEHORS : ${out}.`,
    ],
    advice: nightAdvice(mission, shed, out),
  };
}

/** What MIRA answers on each subject, from the mission as it stands. */
export const ANSWERS: Readonly<Record<Topic, (mission: MissionState) => Answer>> = {
  status,
  weather,
  checklist,
  alerts,
  robots,
  energy,
  night,
};
