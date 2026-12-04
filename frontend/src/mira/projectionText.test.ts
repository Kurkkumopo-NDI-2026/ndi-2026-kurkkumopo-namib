import { describe, expect, it } from "vitest";
import { openCrisis } from "../game/decisions";
import { type Comparison, DUSK, type Outlook, type Projection } from "../game/projection";
import { type MissionState, startMission } from "../game/state";
import { comparisonLines, effectLines, optionCosts, outlookLines } from "./projectionText";

const MACHINE = { battery: 100, status: "ok", deployed: false } as const;
const CALM: Outlook = {
  minute: DUSK,
  energy: 2.7,
  low: { energy: 2.7, minute: DUSK },
  shedding: null,
  night: [],
  water: 10,
  fuel: 10,
  machines: { mule: MACHINE, scout: { ...MACHINE, deployed: true }, drone1: { ...MACHINE, deployed: true }, drone2: MACHINE },
  objective: 0.4,
  temperature: 37,
  hydration: 100,
  lost: null,
  risk: { machines: [], panels: false },
};
const STATE: MissionState = { ...startMission(2019), minute: 10 * 60, plannedDay: 1 };
const AT_10 = { ...STATE, objectives: STATE.objectives.map((objective) => ({ ...objective, progress: 0.25 })) };

const projection = (calm: Outlook, forecast: Projection["forecast"] = null): Projection => ({ calm, forecast });
const comparison = (without: Outlook, withOrder: Outlook): Comparison => ({
  without: projection(without),
  with: projection(withOrder),
});

describe("outlookLines", () => {
  it("tells the energy tonight, the shedding and the objective of the day", () => {
    expect(outlookLines(AT_10, projection(CALM))).toEqual([
      "ENERGIE CE SOIR 2.7 KWH.",
      "PAS DE DELESTAGE.",
      "OBJECTIF DU JOUR 25 -> 40 %.",
    ]);
  });

  it("tells the low point, the devices shed, the night and an earlier end", () => {
    const outlook: Outlook = {
      ...CALM,
      minute: 18 * 60,
      low: { energy: 0.4, minute: 15 * 60 + 10 },
      shedding: { minute: 15 * 60, devices: ["lab", "droneCharger"] },
      night: ["lab", "climate"],
      objective: null,
    };
    expect(outlookLines(AT_10, projection(outlook))).toEqual([
      "ENERGIE A 18:00 2.7 KWH, MINI 0.4 A 15:10.",
      "DELESTAGE A 15:00 : LABO, RECHARGE DRONES.",
      "LA NUIT, JE COUPERAIS : LABO, CLIM.",
    ]);
    expect(outlookLines({ ...AT_10, objectives: [] }, projection(CALM))).toHaveLength(2);
  });

  it("warns about Stéphane and the machines", () => {
    const outlook: Outlook = {
      ...CALM,
      temperature: 39.2,
      hydration: 31,
      machines: { ...CALM.machines, scout: { battery: 40, status: "down", deployed: true }, drone1: MACHINE },
    };
    const lines = outlookLines(AT_10, projection(outlook));
    expect(lines).toContain("TON CORPS MONTE A 39.2 C.");
    expect(lines).toContain("HYDRATATION JUSQU'A 31 %.");
    expect(lines).toContain("ECLAIREUR EN PANNE.");
    expect(lines).toContain("DRONE 1 RENTRE A 100 %.");
    expect(outlookLines(AT_10, projection({ ...CALM, lost: "heat" }))).toContain("COUP DE CHALEUR AVANT LE SOIR !");
  });

  it("adds what an announced event would do, and what it risks", () => {
    const stormy = { ...CALM, energy: 0.6, risk: { machines: ["scout" as const], panels: true } };
    const forecast = { kind: "sandstorm" as const, minute: 15 * 60, probability: 0.7, outlook: stormy };
    expect(outlookLines(AT_10, projection(CALM, forecast)).at(-1)).toBe(
      "SI TEMPETE A 15:00 (70 %) : 0.6 KWH, RISQUE : ECLAIREUR, PANNEAUX.",
    );
    const quiet = { ...forecast, outlook: CALM };
    expect(outlookLines(AT_10, projection(CALM, quiet)).at(-1)).toBe("SI TEMPETE A 15:00 (70 %) : 2.7 KWH.");
  });
});

describe("comparisonLines", () => {
  it("tells what an order changes by tonight", () => {
    const better = { ...CALM, energy: 4.1, objective: 0.4 };
    const shed = { ...CALM, shedding: { minute: 15 * 60 + 10, devices: ["lab" as const] } };
    expect(comparisonLines("METTRE LE LABO EN VEILLE", comparison(shed, better))).toEqual([
      "METTRE LE LABO EN VEILLE :",
      "ENERGIE CE SOIR 4.1 KWH AU LIEU DE 2.7.",
      "PLUS DE DELESTAGE (SINON LABO A 15:10).",
      "OBJECTIF INCHANGE.",
    ]);
  });

  it("tells an energy that does not change, a shedding that comes or moves, and the objective", () => {
    const shedLate = { ...CALM, shedding: { minute: 17 * 60, devices: ["lab" as const] }, objective: 0.5 };
    const shedEarly = { ...CALM, shedding: { minute: 15 * 60, devices: ["lab" as const] } };
    expect(comparisonLines("X", comparison(CALM, shedLate))).toEqual([
      "X :",
      "ENERGIE CE SOIR INCHANGEE : 2.7 KWH.",
      "DELESTAGE A 17:00 : LABO.",
      "OBJECTIF 50 % AU LIEU DE 40 %.",
    ]);
    expect(comparisonLines("X", comparison(shedEarly, shedLate))[2]).toBe("DELESTAGE A 17:00 AU LIEU DE 15:00 : LABO.");
    expect(comparisonLines("X", comparison(CALM, CALM))[2]).toBe("PAS DE DELESTAGE.");
    expect(comparisonLines("X", comparison(CALM, { ...CALM, objective: null }))).toHaveLength(3);
  });

  it("tells the machines, the risks and Stéphane when they change", () => {
    const risky: Outlook = {
      ...CALM,
      risk: { machines: ["mule"], panels: false },
      machines: { ...CALM.machines, scout: { battery: 0, status: "down", deployed: true } },
      lost: "water",
    };
    const lines = comparisonLines("X", comparison(CALM, risky));
    expect(lines[1]).toBe("PLUS D'EAU NI D'HYDRATATION : TU NE TIENS PAS !");
    expect(lines).toContain("ECLAIREUR EN PANNE (SINON DEHORS A 100 %).");
    expect(lines).toContain("RISQUE : MULE.");
    const back = comparisonLines("X", comparison(risky, CALM));
    expect(back).toContain("TU TIENS JUSQU'AU SOIR.");
    expect(back).toContain("PLUS AUCUN RISQUE.");
    expect(back).toContain("ECLAIREUR DEHORS A 100 % (SINON EN PANNE).");
    const out = { ...CALM, machines: { ...CALM.machines, mule: { ...MACHINE, deployed: true } } };
    expect(comparisonLines("X", comparison(CALM, out))).toContain("MULE DEHORS A 100 % (SINON AU CAMP A 100 %).");
  });

  it("adds the announced event when the order changes it", () => {
    const forecast = { kind: "sandstorm" as const, minute: 15 * 60, probability: 0.7, outlook: CALM };
    const safer = { ...forecast, outlook: { ...CALM, energy: 3.5 } };
    const risky = { ...forecast, outlook: { ...CALM, energy: 1, risk: { machines: [], panels: true } } };
    const lines = (one: typeof forecast, other: typeof forecast) =>
      comparisonLines("X", { without: projection(CALM, one), with: projection(CALM, other) });
    expect(lines(forecast, safer).at(-1)).toBe("SI TEMPETE : 3.5 KWH AU LIEU DE 2.7, SANS RISQUE.");
    expect(lines(forecast, risky).at(-1)).toBe("SI TEMPETE : 1.0 KWH AU LIEU DE 2.7, RISQUE : PANNEAUX.");
    expect(lines(forecast, forecast)).toHaveLength(4);
    const once = comparisonLines("X", { without: projection(CALM), with: projection(CALM, forecast) });
    expect(once).toHaveLength(4);
  });
});

describe("effectLines", () => {
  it("gives the change of energy and the shedding in one line", () => {
    expect(effectLines(comparison(CALM, { ...CALM, energy: 4.1 }))).toEqual([
      "ENERGIE CE SOIR +1.4 KWH · PAS DE DELESTAGE",
    ]);
    const shed = { ...CALM, shedding: { minute: 15 * 60 + 10, devices: ["lab" as const] } };
    expect(effectLines(comparison(shed, CALM))[0]).toBe("ENERGIE CE SOIR +0.0 KWH · DELESTAGE EVITE");
    expect(effectLines(comparison(CALM, { ...shed, energy: 2.66 }))[0]).toBe(
      "ENERGIE CE SOIR +0.0 KWH · DELESTAGE A 15:10",
    );
    const later = { ...CALM, shedding: { minute: 17 * 60, devices: ["lab" as const] } };
    expect(effectLines(comparison(shed, later))[0]).toBe("ENERGIE CE SOIR +0.0 KWH · DELESTAGE A 17:00 (SINON 15:10)");
  });

  it("adds what else changes on a second line", () => {
    const worse: Outlook = {
      ...CALM,
      energy: 1.2,
      objective: 0.28,
      risk: { machines: ["mule"], panels: true },
      machines: { ...CALM.machines, scout: { battery: 0, status: "down", deployed: true } },
      lost: "heat",
    };
    expect(effectLines(comparison(CALM, worse))).toEqual([
      "ENERGIE CE SOIR -1.5 KWH · PAS DE DELESTAGE",
      "OBJECTIF -12 % · PANNE : ECLAIREUR · RISQUE : MULE, PANNEAUX · STEPHANE EN DANGER",
    ]);
    expect(effectLines(comparison({ ...CALM, objective: null }, worse))[1]).not.toContain("OBJECTIF");
    expect(effectLines(comparison(worse, worse))[1]).toBe("RISQUE : MULE, PANNEAUX");
  });
});

describe("optionCosts", () => {
  it("costs each option of a crisis against the day without it", () => {
    const storm = openCrisis({ ...STATE, minute: 8 * 60 }, "sandstorm");
    const costs = optionCosts(storm, storm.crises[0]);
    expect(costs).toHaveLength(3);
    // The scout breaks down in the heat of the afternoon whatever is chosen: only the panels are left to chance.
    expect(costs[2]).toContain("RISQUE PANNEAUX");
    expect(costs[0]).not.toContain("RISQUE");
    for (const cost of costs) {
      expect(cost).toMatch(/^[+-]\d+\.\d KWH/);
    }
  });

  it("tells no shedding when the batteries hold", () => {
    const powered = { ...STATE, minute: 6 * 60, camp: { ...STATE.camp, generatorOn: true } };
    const kit = openCrisis({ ...powered, kit: { ...STATE.kit, day: 1, faulty: "radio", level: 20 } }, "kit");
    expect(optionCosts(kit, kit.crises[0])[0]).not.toContain("COUPE");
  });

  it("tells when an option brings the shedding", () => {
    const drained = { ...STATE, minute: 17 * 60, resources: { ...STATE.resources, energy: 1 } };
    const kit = openCrisis({ ...drained, kit: { ...drained.kit, day: 1, faulty: "radio", level: 20 } }, "kit");
    expect(optionCosts(kit, kit.crises[0])[0]).toMatch(/COUPE \d\d:\d\d/);
  });
});
