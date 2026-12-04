import { type Comparison, DUSK, type Outlook, type Projection, project } from "../game/projection";
import {
  type Crisis,
  type CrisisKind,
  type DeviceId,
  type LossReason,
  MACHINE_IDS,
  type MachineId,
  type MissionState,
} from "../game/state";
import { formatClock } from "../view/hud";

/** Short names for the tube, uppercase without accents. */
const MACHINE_NAMES: Readonly<Record<MachineId, string>> = {
  mule: "MULE",
  scout: "ECLAIREUR",
  drone1: "DRONE 1",
  drone2: "DRONE 2",
};
const DEVICE_NAMES: Readonly<Record<DeviceId, string>> = {
  climate: "CLIM",
  antenna: "ANTENNE",
  monitors: "ECRANS",
  droneCharger: "RECHARGE DRONES",
  robotCharger: "RECHARGE ROBOTS",
  lab: "LABO",
};
const KIND_NAMES: Readonly<Record<CrisisKind, string>> = { sandstorm: "TEMPETE", kit: "PAQUETAGE", snake: "SERPENT" };
const LOSS_TEXT: Readonly<Record<LossReason, string>> = {
  heat: "COUP DE CHALEUR AVANT LE SOIR !",
  water: "PLUS D'EAU NI D'HYDRATATION : TU NE TIENS PAS !",
};
/** Body temperature, in degrees Celsius, and hydration, in percent, from which MIRA tells them. */
const WARM_BODY = 38.5;
const LOW_HYDRATION = 50;
/** Smallest change MIRA tells: a tenth of a kWh, a point of the objective. */
const ENERGY_STEP = 0.05;
const OBJECTIVE_STEP = 0.005;

const kwh = (value: number): string => value.toFixed(1);
/** A change with its sign, never "-0.0". */
function signed(value: number, digits: number): string {
  const rounded = Number(value.toFixed(digits)) || 0;
  return `${rounded >= 0 ? "+" : ""}${rounded.toFixed(digits)}`;
}
const percent = (share: number): number => Math.round(share * 100);

function names(devices: readonly DeviceId[]): string {
  return devices.map((id) => DEVICE_NAMES[id]).join(", ");
}

/** When the projection ends: tonight, or at its time. */
function when(outlook: Outlook): string {
  return outlook.minute >= DUSK ? "CE SOIR" : `A ${formatClock(outlook.minute)}`;
}

function riskText({ risk }: Outlook, head = "RISQUE :"): string | null {
  const parts = [...risk.machines.map((id) => MACHINE_NAMES[id]), ...(risk.panels ? ["PANNEAUX"] : [])];
  return parts.length > 0 ? `${head} ${parts.join(", ")}` : null;
}

/** Where a machine ends up: broken down, out with its charge, or back at the camp. */
function fate(outlook: Outlook, id: MachineId): string {
  const { status, deployed, battery } = outlook.machines[id];
  if (status === "down") {
    return "EN PANNE";
  }
  return `${deployed ? "DEHORS" : "AU CAMP"} A ${Math.round(battery)} %`;
}

function sameFate(one: Outlook, other: Outlook, id: MachineId): boolean {
  const a = one.machines[id];
  const b = other.machines[id];
  return a.status === b.status && a.deployed === b.deployed;
}

function energyLine(outlook: Outlook): string {
  const { low, minute } = outlook;
  const dips = low.minute < minute && low.energy < outlook.energy - ENERGY_STEP;
  const lowest = dips ? `, MINI ${kwh(low.energy)} A ${formatClock(low.minute)}` : "";
  return `ENERGIE ${when(outlook)} ${kwh(outlook.energy)} KWH${lowest}.`;
}

function sheddingLine({ shedding }: Outlook): string {
  return shedding ? `DELESTAGE A ${formatClock(shedding.minute)} : ${names(shedding.devices)}.` : "PAS DE DELESTAGE.";
}

/** What happens to the machines between now and the end: the ones that break down, the drones that come home. */
function machineLines(state: MissionState, outlook: Outlook): string[] {
  return MACHINE_IDS.flatMap((id) => {
    const now = state.machines[id];
    const then = outlook.machines[id];
    if (then.status === "down" && now.status !== "down") {
      return [`${MACHINE_NAMES[id]} EN PANNE.`];
    }
    return now.deployed && !then.deployed ? [`${MACHINE_NAMES[id]} RENTRE A ${Math.round(then.battery)} %.`] : [];
  });
}

function explorerLines(outlook: Outlook): string[] {
  if (outlook.lost) {
    return [LOSS_TEXT[outlook.lost]];
  }
  return [
    ...(outlook.temperature >= WARM_BODY ? [`TON CORPS MONTE A ${outlook.temperature.toFixed(1)} C.`] : []),
    ...(outlook.hydration < LOW_HYDRATION ? [`HYDRATATION JUSQU'A ${Math.round(outlook.hydration)} %.`] : []),
  ];
}

function forecastLine(projection: Projection): string[] {
  const { forecast } = projection;
  if (!forecast) {
    return [];
  }
  const risk = riskText(forecast.outlook);
  const head = `SI ${KIND_NAMES[forecast.kind]} A ${formatClock(forecast.minute)} (${percent(forecast.probability)} %)`;
  return [`${head} : ${kwh(forecast.outlook.energy)} KWH${risk ? `, ${risk}` : ""}.`];
}

/** Where the day is heading if nothing changes, for `PROJECTION` on the Minitel. */
export function outlookLines(state: MissionState, projection: Projection): string[] {
  const { calm } = projection;
  const today = state.objectives.find((objective) => objective.day === state.day);
  const objective =
    today && calm.objective !== null
      ? [`OBJECTIF DU JOUR ${percent(today.progress)} -> ${percent(calm.objective)} %.`]
      : [];
  const night = calm.night.length > 0 ? [`LA NUIT, JE COUPERAIS : ${names(calm.night)}.`] : [];
  return [
    energyLine(calm),
    sheddingLine(calm),
    ...objective,
    ...explorerLines(calm),
    ...machineLines(state, calm),
    ...forecastLine(projection),
    ...night,
  ];
}

function sameEnergy(without: Outlook, withOrder: Outlook): boolean {
  return Math.abs(withOrder.energy - without.energy) < ENERGY_STEP;
}

function energyChange(without: Outlook, withOrder: Outlook): string {
  if (sameEnergy(without, withOrder)) {
    return `ENERGIE ${when(withOrder)} INCHANGEE : ${kwh(withOrder.energy)} KWH.`;
  }
  return `ENERGIE ${when(withOrder)} ${kwh(withOrder.energy)} KWH AU LIEU DE ${kwh(without.energy)}.`;
}

function sheddingChange(without: Outlook, withOrder: Outlook): string {
  const before = without.shedding;
  const after = withOrder.shedding;
  if (!after) {
    const avoided = before && `PLUS DE DELESTAGE (SINON ${names(before.devices)} A ${formatClock(before.minute)}).`;
    return avoided || "PAS DE DELESTAGE.";
  }
  const from = before ? ` AU LIEU DE ${formatClock(before.minute)}` : "";
  return `DELESTAGE A ${formatClock(after.minute)}${from} : ${names(after.devices)}.`;
}

function objectiveChange(without: Outlook, withOrder: Outlook): string[] {
  if (without.objective === null || withOrder.objective === null) {
    return [];
  }
  if (Math.abs(withOrder.objective - without.objective) < OBJECTIVE_STEP) {
    return ["OBJECTIF INCHANGE."];
  }
  return [`OBJECTIF ${percent(withOrder.objective)} % AU LIEU DE ${percent(without.objective)} %.`];
}

function machineChanges(without: Outlook, withOrder: Outlook): string[] {
  return MACHINE_IDS.filter((id) => !sameFate(without, withOrder, id)).map(
    (id) => `${MACHINE_NAMES[id]} ${fate(withOrder, id)} (SINON ${fate(without, id)}).`,
  );
}

function riskChange(without: Outlook, withOrder: Outlook): string[] {
  const before = riskText(without);
  const after = riskText(withOrder);
  if (after === before) {
    return [];
  }
  return [after ? `${after}.` : "PLUS AUCUN RISQUE."];
}

function lossChange(without: Outlook, withOrder: Outlook): string[] {
  if (withOrder.lost === without.lost) {
    return [];
  }
  return [withOrder.lost ? LOSS_TEXT[withOrder.lost] : "TU TIENS JUSQU'AU SOIR."];
}

function forecastChange(comparison: Comparison): string[] {
  const without = comparison.without.forecast;
  const withOrder = comparison.with.forecast;
  if (!without || !withOrder || sameEnergy(without.outlook, withOrder.outlook)) {
    return [];
  }
  const energy = `${kwh(withOrder.outlook.energy)} KWH AU LIEU DE ${kwh(without.outlook.energy)}`;
  const risk = riskText(withOrder.outlook) ?? "SANS RISQUE";
  return [`SI ${KIND_NAMES[withOrder.kind]} : ${energy}, ${risk}.`];
}

/**
 * What an order changes by tonight, for a question `SI ...` on the Minitel: its label, uppercase, then the energy, the
 * shedding, the objective, the machines, the risks and Stéphane, then the announced event if it comes.
 */
export function comparisonLines(label: string, comparison: Comparison): string[] {
  const without = comparison.without.calm;
  const withOrder = comparison.with.calm;
  return [
    `${label} :`,
    ...lossChange(without, withOrder),
    energyChange(without, withOrder),
    sheddingChange(without, withOrder),
    ...objectiveChange(without, withOrder),
    ...machineChanges(without, withOrder),
    ...riskChange(without, withOrder),
    ...forecastChange(comparison),
  ];
}

/** How the short forms name things: roomy on the panel of a proposal, tight on a tube. */
interface Terms {
  readonly objective: string;
  readonly shedding: string;
  readonly down: string;
  readonly risk: string;
  readonly danger: string;
}

const PANEL_TERMS: Terms = {
  objective: "OBJECTIF",
  shedding: "DELESTAGE A",
  down: "PANNE :",
  risk: "RISQUE :",
  danger: "STEPHANE EN DANGER",
};
const TUBE_TERMS: Terms = { objective: "OBJ", shedding: "COUPE", down: "PANNE", risk: "RISQUE", danger: "DANGER" };

/** The change of the objective of the day, in points, or `null` when it does not change. */
function objectiveDelta(without: Outlook, withOrder: Outlook, terms: Terms): string | null {
  if (without.objective === null || withOrder.objective === null) {
    return null;
  }
  const delta = withOrder.objective - without.objective;
  return Math.abs(delta) < OBJECTIVE_STEP ? null : `${terms.objective} ${signed(delta * 100, 0)} %`;
}

function sheddingShort(without: Outlook, withOrder: Outlook): string {
  if (withOrder.shedding) {
    const instead = without.shedding ? ` (SINON ${formatClock(without.shedding.minute)})` : "";
    return `${PANEL_TERMS.shedding} ${formatClock(withOrder.shedding.minute)}${instead}`;
  }
  return without.shedding ? "DELESTAGE EVITE" : "PAS DE DELESTAGE";
}

/** The machines an outlook breaks down that the other one keeps going. */
function newlyDown(without: Outlook, withOrder: Outlook, terms: Terms): string | null {
  const down = MACHINE_IDS.filter(
    (id) => withOrder.machines[id].status === "down" && without.machines[id].status !== "down",
  );
  return down.length > 0 ? `${terms.down} ${down.map((id) => MACHINE_NAMES[id]).join(", ")}` : null;
}

/** What else changes, in short words: the objective, the machines, the risks, Stéphane. */
function sideEffects(without: Outlook, withOrder: Outlook, terms: Terms): string[] {
  const loss = withOrder.lost && withOrder.lost !== without.lost ? terms.danger : null;
  const parts = [
    objectiveDelta(without, withOrder, terms),
    newlyDown(without, withOrder, terms),
    riskText(withOrder, terms.risk),
    loss,
  ];
  return parts.filter((part): part is string => part !== null);
}

/**
 * The effect of a proposed order in one or two short lines, under the order on its panel:
 * "ENERGIE CE SOIR +1.4 KWH · PAS DE DELESTAGE", then what else it changes.
 */
export function effectLines(comparison: Comparison): string[] {
  const without = comparison.without.calm;
  const withOrder = comparison.with.calm;
  const energy = `ENERGIE ${when(withOrder)} ${signed(withOrder.energy - without.energy, 1)} KWH`;
  const others = sideEffects(without, withOrder, PANEL_TERMS);
  return [`${energy} · ${sheddingShort(without, withOrder)}`, ...(others.length > 0 ? [others.join(" · ")] : [])];
}

/**
 * What each option of a crisis costs by tonight against the day without the crisis, in one short line each for the
 * Alerts screen: "-0.8 KWH, COUPE 17:50, OBJ -20 %, RISQUE MULE". Played by the crisis' own rules.
 */
export function optionCosts(state: MissionState, crisis: Crisis): string[] {
  const without = project({ ...state, crises: state.crises.filter(({ id }) => id !== crisis.id) }).calm;
  return crisis.options.map((_, option) => {
    const chosen = project(state, DUSK, { type: "choose", crisis: crisis.id, option }).calm;
    const shedding = chosen.shedding ? [`${TUBE_TERMS.shedding} ${formatClock(chosen.shedding.minute)}`] : [];
    const energy = `${signed(chosen.energy - without.energy, 1)} KWH`;
    return [energy, ...shedding, ...sideEffects(without, chosen, TUBE_TERMS)].join(", ");
  });
}
