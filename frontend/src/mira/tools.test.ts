import { describe, expect, it } from "vitest";
import { compare } from "../game/projection";
import { type Crisis, type MissionState, startMission } from "../game/state";
import { vitalReport } from "../game/vigilance";
import {
  alertsReport,
  linkRefusal,
  missionReport,
  orderLabel,
  orderRefusal,
  PROJECT_TOOL,
  robotsReport,
  runHeadquartersTool,
  runTool,
  type ToolCommand,
} from "./tools";
import { comparisonLines } from "./projectionText";
import { projectionSummary } from "./snapshot";

const DAWN = startMission(2019);
const STORM: Crisis = {
  id: 3,
  kind: "sandstorm",
  title: "Tempête de sable",
  options: [
    { label: "Replier les panneaux", cost: "Pas de solaire" },
    { label: "Attendre", cost: "Panneaux ensablés" },
  ],
  secondsLeft: 20.2,
};
const STORMY: MissionState = {
  ...DAWN,
  day: 2,
  minute: 610.6,
  crises: [STORM],
  forecasts: [{ kind: "snake", day: 2, minute: 700.4, probability: 0.333 }],
};

function machine(state: MissionState, id: "mule" | "drone1", change: object): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], ...change } } };
}

const refusal = (command: ToolCommand, state = DAWN) => orderRefusal(command, state);

describe("the read tools", () => {
  it("report the mission with the clock and the objective of the day", () => {
    const report = missionReport({ ...STORMY, resources: { energy: 5.24, water: 9, fuel: 7, parts: 2 } });
    expect(report).toMatchObject({
      day: 2,
      minute: 610,
      time: "10:10",
      outcome: "running",
      resources: { energy: 5.2, water: 9, fuel: 7, parts: 2 },
      explorer: { hydration: 100, temperature: 37 },
      standby: [],
      objective: { label: "Nettoyer les panneaux solaires", progress: 0 },
    });
    expect(report.camp).toBe(STORMY.camp);
    expect(missionReport({ ...DAWN, day: 9 }).objective).toBeNull();
  });

  it("list the open crises and what is announced", () => {
    expect(alertsReport(STORMY)).toEqual({
      crises: [{ ...STORM, secondsLeft: 21 }],
      forecasts: [{ kind: "snake", day: 2, minute: 700, probability: 0.33 }],
    });
  });

  it("give every machine with its French name", () => {
    const machines = robotsReport(machine(DAWN, "drone1", { battery: 54.6, overheat: 12.4 })).machines;
    expect(machines.map(({ id }) => id)).toEqual(["mule", "scout", "drone1", "drone2"]);
    expect(machines[2]).toEqual({ id: "drone1", label: "Drone 1", battery: 55, status: "ok", deployed: true, overheat: 12 });
  });

  it("run by name, without arguments", () => {
    expect(runTool("lire_vigilance", {}, DAWN)).toEqual({ kind: "data", data: vitalReport(DAWN) });
    expect(runTool("etat_robots", {}, DAWN)).toEqual({ kind: "data", data: robotsReport(DAWN) });
    expect(runTool("lister_alertes", { x: 1 }, DAWN)).toEqual({
      kind: "error",
      error: "lister_alertes ne prend aucun argument.",
    });
  });
});

describe("runTool", () => {
  it("refuses an unknown tool and arguments that are not an object", () => {
    expect(runTool("ouvrir_porte", {}, DAWN)).toEqual({ kind: "error", error: "Outil inconnu." });
    expect(runTool("toString", {}, DAWN)).toEqual({ kind: "error", error: "Outil inconnu." });
    expect(runTool(42, {}, DAWN)).toEqual({ kind: "error", error: "Outil inconnu." });
    for (const args of [null, [], "x"]) {
      expect(runTool("etat_robots", args, DAWN)).toEqual({ kind: "error", error: "Les arguments doivent être un objet." });
    }
  });

  it("turns an order into a command with its label, never carrying it out", () => {
    expect(runTool("envoyer_ordre", { ordre: "rappeler", machine: "drone1" }, DAWN)).toEqual({
      kind: "order",
      order: { command: { type: "deploy", machine: "drone1", deployed: false }, label: "Rappeler le drone 1" },
    });
    expect(runTool("basculer_veille", { appareil: "lab", veille: true }, DAWN)).toEqual({
      kind: "order",
      order: { command: { type: "standby", device: "lab", standby: true }, label: "Mettre le labo en veille" },
    });
    expect(runTool("envoyer_ordre", { ordre: "choisir", crise: 3, option: 0 }, STORMY)).toEqual({
      kind: "order",
      order: { command: { type: "choose", crisis: 3, option: 0 }, label: "Crise n° 3 : Replier les panneaux" },
    });
  });

  it("maps every order of envoyer_ordre", () => {
    const commandOf = (args: object, state = DAWN) => {
      const run = runTool("envoyer_ordre", args, state);
      return run.kind === "order" ? run.order.command : run;
    };
    const folded = { ...DAWN, camp: { ...DAWN.camp, panelsFolded: true, turbinesBraked: true, generatorOn: true } };
    expect(commandOf({ ordre: "replier_panneaux" })).toEqual({ type: "foldPanels", folded: true });
    expect(commandOf({ ordre: "deplier_panneaux" }, folded)).toEqual({ type: "foldPanels", folded: false });
    expect(commandOf({ ordre: "freiner_eoliennes" })).toEqual({ type: "brakeTurbines", braked: true });
    expect(commandOf({ ordre: "liberer_eoliennes" }, folded)).toEqual({ type: "brakeTurbines", braked: false });
    expect(commandOf({ ordre: "demarrer_groupe" })).toEqual({ type: "generator", on: true });
    expect(commandOf({ ordre: "arreter_groupe" }, folded)).toEqual({ type: "generator", on: false });
    expect(commandOf({ ordre: "deployer", machine: "mule" })).toEqual({ type: "deploy", machine: "mule", deployed: true });
    const broken = machine(DAWN, "mule", { status: "degraded" });
    expect(commandOf({ ordre: "reparer", machine: "mule" }, broken)).toEqual({ type: "repair", machine: "mule" });
  });

  it("refuses arguments of the wrong shape with the reason", () => {
    const errorOf = (tool: string, args: object) => runTool(tool, args, STORMY);
    expect(errorOf("envoyer_ordre", { ordre: "replier_panneaux", machine: "mule" })).toEqual({
      kind: "error",
      error: "L'ordre replier_panneaux ne prend aucun autre champ.",
    });
    const noMachine = "L'ordre rappeler demande une machine : mule, scout, drone1, drone2.";
    expect(errorOf("envoyer_ordre", { ordre: "rappeler" })).toEqual({ kind: "error", error: noMachine });
    expect(errorOf("envoyer_ordre", { ordre: "rappeler", machine: "chameau" })).toEqual({ kind: "error", error: noMachine });
    const badChoice = "L'ordre choisir demande une crise (dès 1) et une option (0 à 2).";
    for (const args of [{ crise: 3 }, { crise: 0, option: 0 }, { crise: 3, option: 3 }, { crise: 3, option: 0.5 }]) {
      expect(errorOf("envoyer_ordre", { ordre: "choisir", ...args })).toEqual({ kind: "error", error: badChoice });
    }
    expect(errorOf("envoyer_ordre", { ordre: "danser" })).toEqual({ kind: "error", error: "Ordre inconnu." });
    expect(errorOf("envoyer_ordre", { ordre: "constructor" })).toEqual({ kind: "error", error: "Ordre inconnu." });
    const badSwitch = "Il faut un appareil parmi climate, antenna, monitors, droneCharger, robotCharger, lab et veille à true ou false.";
    for (const args of [{ appareil: "four", veille: true }, { appareil: "lab", veille: "oui" }, { appareil: "lab" }]) {
      expect(errorOf("basculer_veille", args)).toEqual({ kind: "error", error: badSwitch });
    }
  });

  it("refuses an order the camp cannot carry out now", () => {
    expect(runTool("basculer_veille", { appareil: "lab", veille: false }, DAWN)).toEqual({
      kind: "error",
      error: "Le labo est déjà en marche.",
    });
  });
});

describe("orderRefusal", () => {
  it("refuses everything once the mission is over", () => {
    expect(refusal({ type: "foldPanels", folded: true }, { ...DAWN, outcome: "lost" })).toBe("La mission est terminée.");
  });

  it("refuses to switch a device or a control to where it already is", () => {
    const asleep = { ...DAWN, devices: { ...DAWN.devices, antenna: { ...DAWN.devices.antenna, standby: true } } };
    expect(refusal({ type: "standby", device: "antenna", standby: true }, asleep)).toBe("L'antenne est déjà en veille.");
    expect(refusal({ type: "standby", device: "antenna", standby: false }, asleep)).toBeNull();
    expect(refusal({ type: "foldPanels", folded: false })).toBe("Les panneaux sont déjà dans cette position.");
    expect(refusal({ type: "foldPanels", folded: true })).toBeNull();
    expect(refusal({ type: "brakeTurbines", braked: false })).toBe("Les éoliennes sont déjà dans cette position.");
    expect(refusal({ type: "brakeTurbines", braked: true })).toBeNull();
  });

  it("refuses a lever of the switchboard already where it is asked", () => {
    expect(refusal({ type: "economy", on: false })).toBe("Le mode économie est déjà arrêté.");
    const saving = { ...DAWN, modes: { ...DAWN.modes, economy: true } };
    expect(refusal({ type: "economy", on: true }, saving)).toBe("Le mode économie est déjà en marche.");
    expect(refusal({ type: "economy", on: true })).toBeNull();
    expect(refusal({ type: "shelter", on: false })).toBe("Le camp est déjà dans cette position.");
    expect(refusal({ type: "shelter", on: true })).toBeNull();
    const folded = { ...DAWN, camp: { ...DAWN.camp, panelsFolded: true } };
    expect(refusal({ type: "shelter", on: false }, folded)).toBeNull();
  });

  it("starts the generator only with fuel, and only once", () => {
    const running = { ...DAWN, camp: { ...DAWN.camp, generatorOn: true } };
    expect(refusal({ type: "generator", on: true }, running)).toBe("Le groupe tourne déjà.");
    expect(refusal({ type: "generator", on: false })).toBe("Le groupe est déjà arrêté.");
    expect(refusal({ type: "generator", on: false }, running)).toBeNull();
    const dry = { ...DAWN, resources: { ...DAWN.resources, fuel: 0 } };
    expect(refusal({ type: "generator", on: true }, dry)).toBe("Plus de carburant pour le groupe.");
  });

  it("sends out a machine that works and is in, and calls back one that is out", () => {
    expect(refusal({ type: "deploy", machine: "drone1", deployed: true })).toBe("Le drone 1 est déjà dehors.");
    expect(refusal({ type: "deploy", machine: "mule", deployed: false })).toBe("La mule est déjà au camp.");
    const down = machine(DAWN, "mule", { status: "down" });
    expect(refusal({ type: "deploy", machine: "mule", deployed: true }, down)).toBe("La mule est en panne.");
    expect(refusal({ type: "deploy", machine: "drone1", deployed: false }, machine(DAWN, "drone1", { status: "down" }))).toBeNull();
  });

  it("repairs a damaged machine in the camp, with a spare part", () => {
    expect(refusal({ type: "repair", machine: "mule" })).toBe("La mule n'a rien à réparer.");
    const out = machine(DAWN, "drone1", { status: "down" });
    expect(refusal({ type: "repair", machine: "drone1" }, out)).toBe("Le drone 1 doit être au camp pour être réparé.");
    const broken = machine(DAWN, "mule", { status: "down" });
    expect(refusal({ type: "repair", machine: "mule" }, broken)).toBeNull();
    const noParts = { ...broken, resources: { ...broken.resources, parts: 0 } };
    expect(refusal({ type: "repair", machine: "mule" }, noParts)).toBe("Plus aucune pièce de rechange.");
  });

  it("chooses only an option of an open crisis", () => {
    expect(refusal({ type: "choose", crisis: 4, option: 0 }, STORMY)).toBe("Aucune crise n° 4 n'est ouverte.");
    expect(refusal({ type: "choose", crisis: 3, option: 2 }, STORMY)).toBe("La crise n° 3 n'a pas d'option 2.");
    expect(refusal({ type: "choose", crisis: 3, option: 1 }, STORMY)).toBeNull();
  });

  it("sends the mule only on a trip it can make", () => {
    const trip = { type: "expedition", site: "belvedere" } as const;
    expect(refusal(trip)).toBe("La mule ne peut pas partir : site non decouvert.");
    const found = [{ site: "belvedere" as const, day: 1, minute: 300 }];
    const charted = {
      ...DAWN,
      survey: { ...DAWN.survey, shots: [0, 1, 2], analysis: 1 },
      exploration: { ...DAWN.exploration, found },
    };
    expect(refusal(trip, charted)).toBeNull();
  });
});

describe("orderLabel", () => {
  it("names every order in plain French", () => {
    const labels = (
      [
        { type: "standby", device: "climate", standby: false },
        { type: "foldPanels", folded: false },
        { type: "brakeTurbines", braked: true },
        { type: "brakeTurbines", braked: false },
        { type: "generator", on: true },
        { type: "generator", on: false },
        { type: "deploy", machine: "scout", deployed: true },
        { type: "repair", machine: "drone2" },
        { type: "choose", crisis: 7, option: 1 },
        { type: "economy", on: true },
        { type: "economy", on: false },
        { type: "shelter", on: true },
        { type: "shelter", on: false },
        { type: "expedition", site: "belvedere" },
      ] as const
    ).map((command) => orderLabel(command, DAWN));
    expect(labels).toEqual([
      "Rallumer la climatisation",
      "Déplier les panneaux",
      "Freiner les éoliennes",
      "Libérer les éoliennes",
      "Démarrer le groupe électrogène",
      "Arrêter le groupe électrogène",
      "Déployer l'éclaireur",
      "Réparer le drone 2",
      "Crise n° 7 : option 1",
      "Passer le camp en mode économie",
      "Quitter le mode économie",
      "Mettre le camp à l'abri : panneaux repliés, éoliennes freinées",
      "Remettre panneaux et éoliennes au travail",
      "Envoyer la mule : Belvédère du canyon",
    ]);
  });
});

describe("the satellite link of the QG", () => {
  const asleep = { ...DAWN, devices: { ...DAWN.devices, antenna: { ...DAWN.devices.antenna, standby: true } } };
  const stormy = { ...DAWN, storm: { day: 1, until: 600 } };

  it("is cut while the antenna sleeps or a storm blows", () => {
    expect(linkRefusal(DAWN)).toBeNull();
    expect(linkRefusal(asleep)).toBe("Liaison satellite coupée : antenne en veille.");
    expect(linkRefusal(stormy)).toBe("Liaison satellite coupée : tempête de sable.");
  });

  it("carries the tools of the QG only while it works", () => {
    expect(runHeadquartersTool("etat_robots", {}, DAWN)).toEqual(runTool("etat_robots", {}, DAWN));
    expect(runHeadquartersTool("etat_robots", {}, asleep)).toEqual({
      kind: "error",
      error: "Liaison satellite coupée : antenne en veille.",
    });
  });
});

describe("projeter", () => {
  const morning: MissionState = { ...DAWN, minute: 10 * 60, plannedDay: 1 };

  it("projects an order without and with it, with MIRA's lines, never proposing it", () => {
    const run = runTool(PROJECT_TOOL, { appareil: "lab", veille: true }, morning);
    const comparison = compare(morning, { type: "standby", device: "lab", standby: true });
    expect(run).toEqual({
      kind: "data",
      data: {
        order: "Mettre le labo en veille",
        lines: comparisonLines("METTRE LE LABO EN VEILLE", comparison),
        without: projectionSummary(comparison.without),
        with: projectionSummary(comparison.with),
      },
    });
    expect(runTool(PROJECT_TOOL, { ordre: "demarrer_groupe" }, morning).kind).toBe("data");
  });

  it("refuses an order of the wrong shape or that the camp cannot carry out", () => {
    expect(runTool(PROJECT_TOOL, { ordre: "voler" }, morning)).toEqual({ kind: "error", error: "Ordre inconnu." });
    expect(runTool(PROJECT_TOOL, { appareil: "lab", veille: false }, morning)).toEqual({
      kind: "error",
      error: "Le labo est déjà en marche.",
    });
  });

  it("serves the QG too, while the link works", () => {
    expect(runHeadquartersTool(PROJECT_TOOL, { ordre: "demarrer_groupe" }, morning).kind).toBe("data");
  });
});
