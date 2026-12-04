import type { ToolOutcome } from "../domain/link.js";

/** The fixed mission of the fake game tab: day 2, mid-morning, a sandstorm to decide on. */
const READS: Readonly<Record<string, unknown>> = {
  lire_etat_mission: {
    day: 2,
    minute: 610,
    time: "10:10",
    outcome: "running",
    resources: { energy: 5.2, water: 9, fuel: 7, parts: 2 },
    explorer: { hydration: 64, temperature: 37.8 },
    camp: { panelsFolded: false, turbinesBraked: false, turbinesBroken: false, generatorOn: false, panelsSanded: true },
    standby: ["lab"],
    objective: { label: "Nettoyer les panneaux solaires", progress: 0.4 },
  },
  lister_alertes: {
    crises: [
      {
        id: 3,
        kind: "sandstorm",
        title: "Tempête de sable",
        options: [
          { label: "Replier les panneaux", cost: "plus de solaire jusqu'au soir" },
          { label: "Attendre", cost: "risque d'ensablement" },
        ],
        secondsLeft: 21,
      },
    ],
    forecasts: [{ kind: "snake", day: 2, minute: 840, probability: 0.4 }],
  },
  etat_robots: {
    machines: [
      { id: "mule", label: "Mule QrX16", battery: 80, status: "ok", deployed: false, overheat: 0 },
      { id: "scout", label: "Éclaireur CH2019", battery: 55, status: "ok", deployed: true, overheat: 12 },
      { id: "drone1", label: "Drone 1", battery: 35, status: "degraded", deployed: true, overheat: 30 },
      { id: "drone2", label: "Drone 2", battery: 100, status: "ok", deployed: false, overheat: 0 },
    ],
  },
  projeter: {
    order: "Mettre le labo en veille",
    lines: ["METTRE LE LABO EN VEILLE :", "ENERGIE CE SOIR 4.1 KWH AU LIEU DE 2.7.", "PAS DE DELESTAGE.", "OBJECTIF INCHANGE."],
    without: { time: "19:59", energy: 2.7, low: { energy: 2.7, time: "19:59" }, shedding: null, objective: 70 },
    with: { time: "19:59", energy: 4.1, low: { energy: 4.1, time: "19:59" }, shedding: null, objective: 70 },
  },
  lire_vigilance: {
    day: 2,
    minute: 610,
    vigilanceScore: 72,
    vigilanceLevel: "alert",
    reactions: [{ seconds: 8.4, allowed: 30 }],
    idleSeconds: 40,
    hydration: 64,
    temperature: 37.8,
    cooled: true,
    miraInCharge: false,
    takeover: null,
  },
};

/** The only crisis open in the fixed mission. */
const OPEN_CRISIS = 3;

const PENDING = {
  status: "pending",
  message: "Ordre proposé à Stéphane : il le valide ou le refuse dans le jeu.",
};

/** What the fake game tab answers to a tool, as the real one would. */
export function answerTool(tool: string, args: unknown): ToolOutcome {
  if (tool in READS) {
    return { ok: true, data: READS[tool] };
  }
  if (tool === "basculer_veille") {
    return { ok: true, data: PENDING };
  }
  if (tool === "envoyer_ordre") {
    const { ordre, crise } = args as { ordre?: string; crise?: number };
    return ordre === "choisir" && crise !== OPEN_CRISIS
      ? { ok: false, error: `Aucune crise n°${crise} ouverte.` }
      : { ok: true, data: PENDING };
  }
  return { ok: false, error: `Outil inconnu : ${tool}` };
}
