import { describe, expect, it } from "vitest";
import { CANYON_SITES } from "../game/cartography";
import { applyCommand } from "../game/commands";
import { openCrisis } from "../game/decisions";
import type { Outlook } from "../game/projection";
import { DAY_SECONDS, type DeviceId, type MachineId, type Machine, type MissionState, startMission } from "../game/state";
import { crisisReason, recommendedOption, type Suggestion, suggest } from "./suggestions";

const START = startMission(2019);

/** The mission at a minute of a day, nothing else changed. */
function at(day: number, minute: number, state: MissionState = START): MissionState {
  return { ...state, day, minute, plannedDay: day };
}

function withMachine(state: MissionState, id: MachineId, change: Partial<Machine>): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], ...change } } };
}

function standby(state: MissionState, ...ids: DeviceId[]): MissionState {
  const devices = { ...state.devices };
  for (const id of ids) {
    devices[id] = { ...devices[id], standby: true };
  }
  return { ...state, devices };
}

function withEnergy(state: MissionState, energy: number): MissionState {
  return { ...state, resources: { ...state.resources, energy } };
}

/** A quiet camp: full batteries, the devices nobody misses on standby, every machine docked but the survey drone. */
const QUIET = withEnergy(standby(START, "lab", "monitors"), 12);

const ids = (suggestions: readonly Suggestion[]): string[] => suggestions.map(({ id }) => id);
const find = (state: MissionState, id: string): Suggestion | undefined => suggest(state).find((item) => item.id === id);

describe("suggest", () => {
  it("says nothing once the mission is over", () => {
    expect(suggest({ ...START, outcome: "won" })).toEqual([]);
  });

  it("gives one calm line only once the work of the day is done: what runs, and when to look again", () => {
    const done = { ...QUIET, objectives: QUIET.objectives.map((objective) => ({ ...objective, done: true })) };
    expect(suggest(done)).toEqual([
      {
        id: "calm-1-1",
        priority: "useful",
        text: "Objectif du jour atteint, rien d'urgent : l'éclaireur, le drone 1 dehors.",
        command: null,
        hint: "Je surveille. Jette un œil vers 07:00.",
        effect: [],
        crisis: null,
      },
    ]);
    const docked = withMachine(withMachine(done, "scout", { deployed: false }), "drone1", { deployed: false });
    const forecast = { kind: "sandstorm" as const, day: 1, minute: 10 * 60, probability: 0.5 };
    expect(suggest({ ...at(1, 8 * 60, docked), forecasts: [forecast] })[0]).toMatchObject({
      id: "calm-1-2",
      text: "Objectif du jour atteint, rien d'urgent : toutes les machines au camp.",
    });
    expect(suggest({ ...at(1, 8 * 60 + 30, docked), forecasts: [forecast] }).at(-1)?.hint).toBe(
      "Je surveille. Jette un œil vers 10:00.",
    );
    expect(suggest(at(1, 18 * 60 + 30, docked))[0].hint).toBe("Rien de prévu avant ce soir.");
    expect(suggest(at(1, 13 * 60 + 13, docked))[0].hint).toBe("Je surveille. Jette un œil vers 16:00.");
  });

  it("says an order called for twice once, as the most pressing", () => {
    const dark = { ...withEnergy(standby(at(1, 14 * 60), "lab", "monitors"), 0), shed: [] };
    const found = suggest(dark).filter(({ command }) => command?.type === "generator");
    expect(found.map(({ id }) => id)).toEqual(["cool-generator"]);
  });

  it("puts the vital suggestions first", () => {
    const crisis = openCrisis(START, "sandstorm");
    const found = suggest(crisis);
    expect(found[0].priority).toBe("vital");
    expect(found.length).toBeGreaterThan(1);
  });
});

describe("an open crisis", () => {
  const storm = openCrisis(withMachine(at(1, 15 * 60), "mule", { deployed: true }), "sandstorm");

  it("advises the option with the best outcome by dusk, the machines and the panels safe", () => {
    expect(recommendedOption(storm, storm.crises[0])).toBe(0);
    const advice = find(storm, "crisis-1")!;
    expect(advice).toMatchObject({
      priority: "vital",
      command: { type: "choose", crisis: 1, option: 0 },
      crisis: 1,
    });
    expect(advice.text).toMatch(/^Tempête de sable sur le camp : choisis 1, « Tout mettre à l'abri/);
    expect(advice.text).toMatch(/Sans réponse, risque pour .*les panneaux\.$/);
    expect(advice.effect[0]).toMatch(/^ENERGIE CE SOIR/);
  });

  it("says when its advice is what happens without an answer anyway", () => {
    const tired = { ...storm, vigilance: { ...storm.vigilance, idleSeconds: 1.2 * DAY_SECONDS } };
    expect(find(tired, "crisis-1")!.text).toMatch(/C'est aussi ce qui arrive sans réponse\.$/);
  });

  it("prefers a later option when it does more of the work of the day at no other cost", () => {
    const day = withMachine(withMachine(at(3, 9 * 60), "mule", { deployed: true }), "scout", { deployed: true });
    const snake = openCrisis(day, "snake");
    expect(recommendedOption(snake, snake.crises[0])).toBe(1);
  });
});

describe("crisisReason", () => {
  const calm: Outlook = {
    minute: 1199,
    energy: 5,
    low: { energy: 4, minute: 900 },
    shedding: null,
    night: [],
    water: 10,
    fuel: 10,
    machines: {
      mule: { battery: 80, status: "ok", deployed: false },
      scout: { battery: 80, status: "ok", deployed: false },
      drone1: { battery: 80, status: "ok", deployed: false },
      drone2: { battery: 80, status: "ok", deployed: false },
    },
    objective: 0.5,
    temperature: 37,
    hydration: 100,
    lost: null,
    risk: { machines: [], panels: false },
  };

  it("names what the option taken without an answer costs more, Stéphane first", () => {
    expect(crisisReason(calm, calm)).toBe("À coût égal ce soir, c'est le plus sûr.");
    expect(crisisReason(calm, { ...calm, lost: "heat" })).toBe("Sans réponse, tu ne tiens pas jusqu'au soir.");
    expect(crisisReason(calm, { ...calm, temperature: 38.7 })).toBe("Sans réponse, ton corps monte à 38,7 °C.");
    const down = { ...calm.machines, mule: { ...calm.machines.mule, status: "down" as const } };
    expect(crisisReason(calm, { ...calm, machines: down, risk: { machines: ["scout"], panels: true } })).toBe(
      "Sans réponse, risque pour la mule, l'éclaireur, les panneaux.",
    );
    const shedding = { minute: 1060, devices: ["lab" as const] };
    expect(crisisReason(calm, { ...calm, shedding })).toBe("Sans réponse, délestage à 17:40.");
    expect(crisisReason(calm, { ...calm, energy: 3.5 })).toBe("Sans réponse, 3,5 kWh ce soir au lieu de 5,0.");
    expect(crisisReason(calm, { ...calm, objective: 0.2 })).toBe("Sans réponse, objectif 20 % au lieu de 50 %.");
    expect(crisisReason({ ...calm, objective: null }, { ...calm, objective: -0.2 })).toBe(
      "Sans réponse, objectif -20 % au lieu de 0 %.",
    );
    expect(crisisReason({ ...calm, objective: 0.2 }, { ...calm, objective: null })).toBe(
      "Sans réponse, objectif 0 % au lieu de 20 %.",
    );
  });
});

describe("the heat of the cockpit", () => {
  const noon = at(1, 13 * 60, QUIET);

  it("has the air conditioning switched back on, vital once the body is hot", () => {
    const off = applyCommand(noon, { type: "standby", device: "climate", standby: true });
    expect(find(off, "cool-climate")).toMatchObject({
      priority: "urgent",
      command: { type: "standby", device: "climate", standby: false },
      text: "Cockpit à 46 °C sans clim : ton corps est à 37,0 °C. Rallume la clim.",
    });
    const hot = { ...off, explorer: { ...off.explorer, temperature: 38.6 } };
    expect(find(hot, "cool-climate")?.priority).toBe("vital");
    expect(find(at(1, 7 * 60, off), "cool-climate")).toBeUndefined();
  });

  it("starts the generator when the batteries can no longer carry it, if there is fuel to burn", () => {
    const shed = { ...withEnergy(standby(noon, "climate"), 0), shed: ["climate" as const] };
    expect(find(shed, "cool-generator")).toMatchObject({ command: { type: "generator", on: true } });
    expect(find({ ...shed, camp: { ...shed.camp, generatorOn: true } }, "cool-generator")).toBeUndefined();
    expect(find({ ...shed, resources: { ...shed.resources, fuel: 0 } }, "cool-generator")).toBeUndefined();
  });
});

describe("the energy", () => {
  it("finds the cheapest order that avoids the shedding projected before dusk", () => {
    const advice = find(START, "energy-economy")!;
    expect(advice).toMatchObject({ priority: "useful", command: { type: "economy", on: true } });
    expect(advice.text).toMatch(
      /^Batteries vides à 17:\d\d, je devrai délester : passe le camp en mode économie pour l'éviter\.$/,
    );
    expect(advice.effect[0]).toMatch(/DELESTAGE EVITE/);
  });

  it("puts it off when nothing avoids it, urgent once close", () => {
    const evening = withEnergy(at(1, 17 * 60), 0.3);
    const advice = suggest(evening).find(({ id }) => id.startsWith("energy-"))!;
    expect(advice.priority).toBe("urgent");
    expect(advice.text).toMatch(/pour le repousser à \d\d:\d\d\.$/);
  });

  it("offers the economy mode once only, and says when nothing helps", () => {
    const bare = withEnergy(standby(at(1, 17 * 60), "lab", "monitors", "robotCharger"), 0);
    const empty = { ...bare, resources: { ...bare.resources, fuel: 0 }, modes: { ...bare.modes, economy: true } };
    expect(find(empty, "energy-economy")).toBeUndefined();
    expect(find(empty, "energy-none")).toMatchObject({
      command: null,
      text: expect.stringMatching(/^Délestage prévu à \d\d:\d\d : aucun ordre ne l'évite\. Je couperai .* d'abord\.$/),
    });
  });

  it("is vital when the shedding would cost Stéphane his life", () => {
    const dark = { ...at(1, 16 * 60), camp: { ...START.camp, panelsFolded: true, turbinesBraked: true } };
    const hot = {
      ...dark,
      resources: { ...START.resources, energy: 0.4, fuel: 0 },
      explorer: { ...START.explorer, temperature: 39.8 },
    };
    expect(suggest(hot).find(({ id }) => id.startsWith("energy-"))?.priority).toBe("vital");
  });

  it("has the generator stopped once the day holds without it", () => {
    const running = { ...QUIET, camp: { ...QUIET.camp, generatorOn: true } };
    expect(find(running, "generator-off")).toMatchObject({ command: { type: "generator", on: false } });
    expect(find({ ...START, camp: { ...START.camp, generatorOn: true } }, "generator-off")).toBeUndefined();
    const dark = withEnergy({ ...running, shed: ["climate"] }, 0);
    expect(find(dark, "generator-off")).toBeUndefined();
  });
});

describe("the machines", () => {
  it("calls a robot back before its battery runs out, or before the heat damages it", () => {
    const low = withMachine(QUIET, "mule", { deployed: true, battery: 12 });
    expect(find(low, "recall-mule")).toMatchObject({
      priority: "urgent",
      text: "La mule n'a plus que 12 % : rappelle-la avant la panne.",
      command: { type: "deploy", machine: "mule", deployed: false },
    });
    const hot = withMachine(at(1, 11 * 60, QUIET), "scout", { deployed: true, overheat: 25 });
    expect(find(hot, "recall-scout")?.text).toBe(
      "43 °C dehors : l'éclaireur surchauffe (25 min sur 60). Rappelle-le au camp.",
    );
    expect(find(withMachine(hot, "scout", { overheat: 5 }), "recall-scout")).toBeUndefined();
  });

  it("calls back a machine broken down out there, then repairs it at the camp while there are parts", () => {
    const out = withMachine(QUIET, "mule", { deployed: true, status: "down" });
    expect(find(out, "recall-mule")?.text).toBe("La mule est en panne dehors : rappelle-la pour la réparer.");
    const docked = withMachine(QUIET, "mule", { status: "down" });
    expect(find(docked, "repair-mule")).toMatchObject({
      priority: "urgent",
      text: "La mule est en panne au camp : répare-la, il reste 3 pièce(s).",
      command: { type: "repair", machine: "mule" },
    });
    const worn = withMachine(QUIET, "scout", { status: "degraded", deployed: false });
    expect(find(worn, "repair-scout")).toMatchObject({
      priority: "useful",
      text: expect.stringMatching(/^L'éclaireur est abîmé/),
    });
    expect(find({ ...worn, resources: { ...worn.resources, parts: 0 } }, "repair-scout")).toBeUndefined();
  });

  it("has the storm shelter lifted once no storm blows nor is announced", () => {
    const folded = { ...QUIET, camp: { ...QUIET.camp, panelsFolded: true, turbinesBraked: true } };
    expect(find(folded, "unshelter")?.command).toEqual({ type: "shelter", on: false });
    const braked = { ...QUIET, camp: { ...QUIET.camp, turbinesBraked: true } };
    expect(find(braked, "unshelter")?.command).toEqual({ type: "shelter", on: false });
    expect(find(QUIET, "unshelter")).toBeUndefined();
    const announced = { ...folded, forecasts: [{ kind: "sandstorm" as const, day: 1, minute: 900, probability: 0.6 }] };
    expect(find(announced, "unshelter")).toBeUndefined();
    expect(find({ ...folded, storm: { day: 1, until: 600 } }, "unshelter")).toBeUndefined();
  });
});

describe("the objective of the day", () => {
  const grounded = withMachine(QUIET, "drone1", { deployed: false, battery: 60 });
  const progress = (state: MissionState, share: number): MissionState => ({
    ...state,
    objectives: state.objectives.map((objective) => ({ ...objective, progress: share })),
  });

  /** The photos of the canyon all taken, the QG at some share of its analysis. */
  const photographed = (state: MissionState, analysis: number): MissionState => ({
    ...state,
    survey: { ...state.survey, shots: [0, 1, 2], analysis },
  });
  /** The map of the canyon in from the QG, with the sites of the canyon known. */
  const charted = (state: MissionState): MissionState => {
    const found = CANYON_SITES.map((site) => ({ site, day: state.day, minute: state.minute }));
    return { ...photographed(state, 1), exploration: { ...state.exploration, found } };
  };

  it("has the fullest drone launched when none photographs the canyon, with the gesture to follow", () => {
    expect(find(grounded, "objective-drone2")).toMatchObject({
      priority: "urgent",
      command: { type: "deploy", machine: "drone2", deployed: true },
      text: "Carte du canyon : 0 photo(s) sur 3. Lance le drone 2 au pupitre, puis ouvre la vue drone.",
    });
    expect(find(withMachine(progress(grounded, 0.3), "drone2", { battery: 40 }), "objective-drone1")?.priority).toBe(
      "useful",
    );
  });

  it("follows the drone that photographs: by MIRA, or by hand", () => {
    const flying = { ...QUIET, survey: { ...QUIET.survey, shots: [0] } };
    expect(find(flying, "step-survey-hand")).toMatchObject({
      text: "Le drone 1 photographie le canyon : 1 photo(s) sur 3. Prochaine vue : source.",
      hint: "Vue drone : vole à la balise orange, Z avance, la souris tourne, P prend la photo. Lâche le manche, je reprends.",
    });
    const mira = {
      ...flying,
      survey: { ...flying.survey, drone: "drone1" as const, autopilot: { mode: "mira" as const } },
    };
    expect(find(mira, "step-survey-mira")?.hint).toMatch(/^Je le pilote et je prends les photos\./);
  });

  it("has the antenna switched back on for the photos to reach the QG, then tells when the map comes", () => {
    const waiting = standby(photographed(QUIET, 0.5), "antenna");
    expect(find(waiting, "objective-antenna")).toMatchObject({
      priority: "urgent",
      command: { type: "standby", device: "antenna", standby: false },
      text: "Les photos du canyon attendent : elles partent au QG par l'antenne. Rallume-la.",
    });
    expect(find(photographed(QUIET, 0.5), "step-survey-analysis")).toMatchObject({
      text: "Le QG analyse les photos du canyon : 50 %, carte reçue vers 05:30.",
      hint: "Rien à faire : garde l'antenne allumée.",
    });
    const late = photographed(at(1, 19 * 60 + 30, QUIET), 0);
    expect(find(late, "step-survey-analysis")?.text).toBe(
      "Le QG analyse les photos du canyon : 0 %, carte reçue vers 19:59.",
    );
  });

  it("asks where to send the mule once the map is in: the sites of the canyon it can reach, the nearest first", () => {
    const asked = suggest(charted(QUIET)).find(({ id }) => id.startsWith("objective-rover-"));
    expect(asked).toMatchObject({
      priority: "urgent",
      command: { type: "expedition", site: "belvedere" },
      text: "Carte du canyon reçue : où envoyer la mule ?",
    });
    expect(asked?.choices?.map(({ label }) => label)).toEqual([
      "Belvédère : 24 min",
      "Embouchure : 57 min",
      "Source : 76 min, +6 L eau",
    ]);
    expect(asked?.choices?.[2].command).toEqual({ type: "expedition", site: "seep" });
  });

  it("marks the trips the heat harms and puts them last, with what the mule brings back", () => {
    const asked = suggest(charted(at(1, 13 * 60, QUIET))).find(({ id }) => id.startsWith("objective-rover-"));
    expect(asked?.text).toBe("Carte du canyon reçue : où envoyer la mule ? Chaud : elle rentre abîmée.");
    expect(asked?.choices?.map(({ label }) => label)).toEqual([
      "Belvédère : 24 min",
      "Embouchure : 57 min",
      "Source : 76 min, +6 L eau, chaud",
    ]);
    expect(asked?.command).toEqual(asked?.choices?.[0].command);
  });

  it("tells the mule out on its way to the canyon, then nothing to do", () => {
    const ready = charted(QUIET);
    const out = applyCommand(ready, { type: "expedition", site: CANYON_SITES[0] });
    expect(find(out, "step-survey-rover-out")).toMatchObject({
      text: "La mule roule vers le canyon avec la carte du QG.",
      hint: "Rien à faire : elle rentre seule.",
    });
  });

  it("tells why the mule cannot leave", () => {
    const broken = withMachine(charted(QUIET), "mule", { status: "down" });
    expect(find(broken, "step-survey-rover-wait")?.text).toBe(
      "Carte du canyon reçue, mais la mule ne peut pas partir : mule en panne.",
    );
    const unknown = { ...photographed(QUIET, 1), exploration: { ...QUIET.exploration, found: [] } };
    expect(find(unknown, "step-survey-rover-wait")?.text).toBe(
      "Carte du canyon reçue, mais la mule ne peut pas partir : aucun site connu.",
    );
  });

  it("waits for the drones: the storm, the charge, the charger, the repairs", () => {
    expect(find({ ...grounded, storm: { day: 1, until: 600 } }, "step-survey-storm")?.text).toBe(
      "Tempête : les drones restent au sol jusqu'à 10:00.",
    );
    const empty = withMachine(withMachine(grounded, "drone1", { battery: 30 }), "drone2", { battery: 20 });
    expect(find(empty, "step-survey-charging")).toMatchObject({
      text: "Les drones rechargent : le drone 1 à 30 %.",
      hint: "Je te dirai de le relancer, vers 05:20.",
    });
    expect(find(standby(empty, "droneCharger"), "objective-droneCharger")?.command).toEqual({
      type: "standby",
      device: "droneCharger",
      standby: false,
    });
    const broken = withMachine(withMachine(grounded, "drone1", { status: "down" }), "drone2", { status: "down" });
    expect(find(broken, "step-survey-down")).toBeDefined();
  });

  it("has the mule sent out while it is cool enough for it to work before the heat", () => {
    const morning = at(2, 5 * 60, QUIET);
    expect(find(morning, "objective-mule")).toMatchObject({
      priority: "urgent",
      command: { type: "deploy", machine: "mule", deployed: true },
      text: "Objectif du jour à 0 % : nettoyer les panneaux solaires. Sors la mule tant qu'il fait frais, je te dirai quand la rentrer.",
    });
    expect(find(at(2, 9 * 60, QUIET), "step-mule-heat")?.text).toBe(
      "Trop chaud pour la mule jusqu'à 17:45 : elle s'abîmerait.",
    );
    expect(find(at(2, 18 * 60, QUIET), "objective-mule")).toBeDefined();
    expect(find(withMachine(morning, "mule", { battery: 20 }), "step-mule-charging")).toMatchObject({
      text: "La mule recharge : 20 %.",
      hint: "Je te dirai de la sortir vers 05:40.",
    });
    expect(find({ ...morning, snake: { day: 2, until: 400, recalled: [] } }, "step-mule-snake")).toBeDefined();
    expect(find({ ...morning, storm: { day: 2, until: 400 } }, "step-mule-storm")).toBeDefined();
    expect(find(withMachine(morning, "mule", { status: "down" }), "step-mule-down")).toBeDefined();
  });

  it("tells how far the mule's work is and when it ends, at the pace the kit allows", () => {
    const working = withMachine(progress(at(2, 6 * 60, QUIET), 0.5), "mule", { deployed: true });
    expect(find(working, "step-mule-working")?.text).toBe("La mule travaille : 50 %, fini vers 06:45.");
    const fixing = {
      ...working,
      kit: { ...working.kit, day: 2, faulty: "radio" as const, fixed: true, leavesAt: 400 },
    };
    expect(find(fixing, "step-mule-working")?.text).toBe("La mule travaille : 50 %, fini vers 07:25.");
  });

  it("has the antenna switched back on to send the report, then tells when it is sent", () => {
    const off = standby(at(4, 6 * 60, QUIET), "antenna");
    expect(find(off, "objective-antenna")?.command).toEqual({ type: "standby", device: "antenna", standby: false });
    expect(find(at(4, 6 * 60, QUIET), "step-report-sending")?.text).toBe(
      "Le rapport part par l'antenne : 0 %, fini vers 07:00.",
    );
  });

  it("says nothing of an objective done or of a day without one", () => {
    const done = { ...grounded, objectives: grounded.objectives.map((objective) => ({ ...objective, done: true })) };
    expect(ids(suggest(done)).some((id) => id.startsWith("objective-"))).toBe(false);
    expect(ids(suggest({ ...grounded, objectives: [] })).some((id) => id.startsWith("objective-"))).toBe(false);
  });
});

describe("an announced storm", () => {
  it("is told about an hour before it may come, with what to do meanwhile", () => {
    const forecast = { kind: "sandstorm" as const, day: 1, minute: 15 * 60, probability: 0.7 };
    const soon = { ...at(1, 14 * 60 + 10, QUIET), forecasts: [forecast] };
    expect(find(soon, "forecast-1-900")).toMatchObject({
      priority: "useful",
      command: null,
      text: "Tempête de sable prévue vers 15:00 (70 %). Garde les panneaux ouverts d'ici là.",
      hint: "À l'alerte, je te dirai quoi mettre à l'abri.",
    });
    expect(find({ ...soon, minute: 13 * 60 }, "forecast-1-900")).toBeUndefined();
  });
});
