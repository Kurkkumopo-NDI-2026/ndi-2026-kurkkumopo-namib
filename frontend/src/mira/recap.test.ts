import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { DAY_END, type Decision, type MissionState, startMission } from "../game/state";
import { COLUMNS } from "./conversation";
import { dayRecap, MIRA_PROMPT, raidRecap } from "./recap";

const NBSP = " ";
/** Lines as read on the screen, the unbreakable spaces shown as spaces. */
const read = (lines: readonly string[]): string[] => lines.map((line) => line.replaceAll(NBSP, " "));
/** What MIRA said, the lines put back together into one text with single spaces. */
const said = (lines: readonly string[]): string =>
  read(lines)
    .join(" ")
    .split(" ")
    .filter((word) => word !== "")
    .join(" ");

const dawn = startMission(2019);
const decision = (by: Decision["by"], day = 1): Decision => ({
  crisis: 1,
  kind: "snake",
  title: "Serpent",
  day,
  minute: 600,
  option: 1,
  label: "Continuer le travail",
  cost: "",
  by,
});

/** The first day at dusk, a while after the dawn above. */
function duskOf(changes: Partial<MissionState> = {}): MissionState {
  return { ...dawn, minute: DAY_END, ...changes };
}

describe("dayRecap", () => {
  it("opens on the end of the day and the objective of the day, done or how far", () => {
    const lines = read(dayRecap(dawn, duskOf()));
    expect(lines.slice(0, 3)).toEqual([
      "MIRA> FIN DU JOUR 1.",
      "MIRA> CARTOGRAPHIER LA DUNE 7 AU DRONE :",
      "      FAIT A 0 %.",
    ]);
    const done = dawn.objectives.map((objective) => ({ ...objective, done: objective.day === 1, progress: 1 }));
    const reached = said(dayRecap(dawn, duskOf({ objectives: done })));
    expect(reached).toContain("MIRA> CARTOGRAPHIER LA DUNE 7 AU DRONE : ATTEINT.");
    expect(said(dayRecap(dawn, duskOf({ objectives: [] })))).not.toContain("CARTOGRAPHIER");
  });

  it("tells the stores at dusk and what they changed since dawn", () => {
    const dusk = duskOf({ resources: { energy: 3.24, water: 10.5, fuel: 10, parts: 2 } });
    const text = said(dayRecap(dawn, dusk));
    expect(text).toContain("ENERGIE 3.2 KWH (-4.8), EAU 10.5 L (-1.5).");
    expect(text).toContain("CARBURANT 10 L (=), PIECES 2 (-1).");
    const gained = said(dayRecap(dawn, duskOf({ resources: { ...dawn.resources, energy: 9 } })));
    expect(gained).toContain("ENERGIE 9 KWH (+1)");
  });

  it("tells the machines damaged, broken down or repaired, and the camp harmed", () => {
    const harmed = { ...dawn.machines.scout, status: "down" as const };
    const mule = { ...dawn.machines.mule, status: "degraded" as const };
    const camp = { ...dawn.camp, panelsSanded: true, turbinesBroken: true };
    const text = said(dayRecap(dawn, duskOf({ machines: { ...dawn.machines, scout: harmed, mule }, camp })));
    expect(text).toContain("MULE QRX16 : DEGRADE.");
    expect(text).toContain("ECLAIREUR CH2019 : EN PANNE.");
    expect(text).toContain("PANNEAUX ENSABLES.");
    expect(text).toContain("EOLIENNES CASSEES PAR LE VENT.");
    const repaired = said(dayRecap({ ...dawn, machines: { ...dawn.machines, scout: harmed } }, duskOf()));
    expect(repaired).toContain("ECLAIREUR CH2019 : REPARE.");
    expect(said(dayRecap(dawn, duskOf()))).toContain("MACHINES ET CAMP : RIEN DE CASSE.");
  });

  it("tells the crises of the day and who answered them, and how many times MIRA took over", () => {
    const decisions = [decision("explorer", 0), decision("explorer"), decision("mira"), decision("timeout")];
    const text = said(dayRecap(dawn, duskOf({ decisions })));
    expect(text).toContain("SERPENT : CONTINUER LE TRAVAIL, TON CHOIX.");
    expect(text).toContain("SERPENT : CONTINUER LE TRAVAIL, MON CHOIX A TA PLACE.");
    expect(text).toContain("SERPENT : CONTINUER LE TRAVAIL, FAUTE DE REPONSE.");
    expect(text.match(/TON CHOIX/g)).toHaveLength(1);
    expect(text).toContain("J'AI PRIS LA MAIN 1 FOIS.");
    const quiet = said(dayRecap(dawn, duskOf()));
    expect(quiet).toContain("AUCUNE CRISE AUJOURD'HUI.");
    expect(quiet).toContain("TU AS GARDE LA MAIN.");
  });

  it("tells Stéphane's state: temperature, hydration and vigilance", () => {
    const text = said(dayRecap(dawn, duskOf({ explorer: { hydration: 81.6, temperature: 38.04 } })));
    expect(text).toContain("TOI : 38 C, HYDRATATION 82 %.");
    expect(text).toContain("VIGILANCE : VIGILANT.");
  });

  it("tells what the night will cost, what MIRA will shed, what recharges and what stays out", () => {
    const text = said(dayRecap(dawn, duskOf({ resources: { ...dawn.resources, energy: 0.5 } })));
    expect(text).toContain("LA NUIT : ");
    expect(text).toContain("EAU -0.6 L");
    expect(text).toContain("JE COUPERAI : LABO");
    expect(text).toContain("DEHORS, 25 % DE BATTERIE EN MOINS : ECLAIREUR CH2019, DRONE 1.");
    const tired = { ...dawn.machines.mule, battery: 40 };
    const resources = { ...dawn.resources, energy: 12 };
    const climate = { ...dawn.devices.climate, standby: true };
    const devices = { ...dawn.devices, climate };
    const docked = said(dayRecap(dawn, duskOf({ resources, devices, machines: { ...dawn.machines, mule: tired } })));
    expect(docked).toContain("RECHARGES : MULE QRX16.");
  });

  it("tells a night that takes nothing, and nothing shed nor recharged nor left out", () => {
    const allIn = ["scout", "drone1"].reduce<MissionState>(
      (state, machine) => applyCommand(state, { type: "deploy", machine: machine as "scout", deployed: false }),
      duskOf({ resources: { energy: 12, water: 0, fuel: 0, parts: 3 } }),
    );
    const asleep = Object.entries(allIn.devices).map(([id, device]) => [id, { ...device, standby: true }]);
    const idle = Object.fromEntries(asleep);
    const text = said(dayRecap(dawn, { ...allIn, devices: idle as MissionState["devices"] }));
    expect(text).toContain("LA NUIT : RIEN NE SE CONSOMME.");
    expect(text).not.toContain("JE COUPERAI");
    expect(text).not.toContain("RECHARGES");
    expect(text).not.toContain("DEHORS");
  });

  it("tells tomorrow's objective and only the forecasts already announced", () => {
    const text = said(dayRecap(dawn, duskOf()));
    expect(text).toContain("DEMAIN : NETTOYER LES PANNEAUX SOLAIRES.");
    expect(text).toContain("PAS DE PREVISION POUR DEMAIN");
    const upcoming = [{ kind: "sandstorm" as const, day: 2, minute: 700, probability: 0.6 }];
    expect(said(dayRecap(dawn, duskOf({ upcoming })))).not.toContain("TEMPETE");
    const announced = said(dayRecap(dawn, duskOf({ forecasts: upcoming })));
    expect(announced).toContain("TEMPETE ANNONCEE DEMAIN A 11:40.");
    expect(announced).not.toContain("PAS DE PREVISION");
    expect(said(dayRecap(dawn, duskOf({ objectives: [] })))).toContain("DEMAIN, JOUR 2.");
  });

  it("types every sentence after MIRA's prompt, uppercase without accents, within the width of the tube", () => {
    const lines = dayRecap(dawn, duskOf({ decisions: [decision("mira")] }));
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(COLUMNS);
      expect(line.startsWith(MIRA_PROMPT) || line.startsWith(" ".repeat(MIRA_PROMPT.length))).toBe(true);
      expect(line).toBe(line.toUpperCase());
      expect(line).toMatch(/^[\x20-\x7e ]*$/);
    }
  });
});

describe("dayRecap of the territory", () => {
  const found = (site: "wreck" | "arch", day: number) => ({ site, day, minute: 600 });
  const exploring = (exploration: Partial<MissionState["exploration"]>) =>
    duskOf({ exploration: { ...dawn.exploration, ...exploration } });

  it("tells the sites found today and how much of the territory is known", () => {
    const text = said(dayRecap(dawn, exploring({ found: [found("arch", 1)] })));
    expect(text).toContain("AUJOURD'HUI, 1 SITE DECOUVERT : ARCHE DE PIERRE.");
    expect(text).toContain("SITES SUR 10.");
    expect(said(dayRecap(dawn, duskOf()))).toContain("AUCUN SITE DECOUVERT AUJOURD'HUI.");
  });

  it("tells the part the mule brought back today, and the mule still out at dusk", () => {
    const expedition = { site: "wreck" as const, path: [], length: 900, travelled: 300 };
    const text = said(dayRecap(dawn, exploring({ found: [found("wreck", 1)], hauled: ["wreck"], expedition })));
    expect(text).toContain("LA MULE A RAMENE UNE PIECE : EPAVE DU BALLON-SONDE.");
    expect(text).toContain("LA MULE ROULE VERS EPAVE DU BALLON-SONDE : ELLE RENTRE CETTE NUIT.");
    const home = said(dayRecap(dawn, exploring({ found: [found("wreck", 1)] })));
    expect(home).not.toContain("LA MULE");
  });
});

describe("raidRecap", () => {
  const end: MissionState = { ...duskOf(), day: 4, outcome: "won" };

  it("tells the four days held and every objective, done or not", () => {
    const done = dawn.objectives.map((objective) => ({ ...objective, done: objective.day !== 3 }));
    const lines = read(raidRecap({ ...end, objectives: done }, 0));
    expect(lines[0]).toBe("MIRA> 4 JOURS TENUS. OBJECTIFS ATTEINTS : 3");
    expect(said(lines)).toContain("[X] J1 CARTOGRAPHIER LA DUNE 7 AU DRONE");
    expect(said(lines)).toContain("[ ] J3 RAPPORTER LES RELEVES DE LA MULE");
  });

  it("tells what is left of the stores against the start, and the machines harmed", () => {
    const scout = { ...dawn.machines.scout, status: "down" as const };
    const resources = { energy: 2.04, water: 1.5, fuel: 4, parts: 0 };
    const text = said(raidRecap({ ...end, resources, machines: { ...dawn.machines, scout } }, 0));
    expect(text).toContain("IL RESTE ENERGIE 2 KWH SUR 8, EAU 1.5 L SUR 12.");
    expect(text).toContain("CARBURANT 4 L SUR 10, PIECES 0 SUR 3.");
    expect(text).toContain("MACHINES : ECLAIREUR CH2019 EN PANNE.");
    expect(said(raidRecap(end, 0))).toContain("TOUTES LES MACHINES RENTRENT EN ETAT.");
  });

  it("tells how many days were played again and how many times MIRA took over", () => {
    const text = said(raidRecap({ ...end, takeovers: 2 }, 2));
    expect(text).toContain("JOURS RECOMMENCES : 2.");
    expect(text).toContain("J'AI PRIS LA MAIN 2 FOIS.");
    const clean = said(raidRecap(end, 0));
    expect(clean).toContain("AUCUN JOUR RECOMMENCE.");
    expect(clean).toContain("TU AS GARDE LA MAIN.");
    expect(clean).toContain("SITES DECOUVERTS : 0 SUR 10.");
    expect(raidRecap(end, 0).at(-1)).toBe("      TRANSMISSION.");
    expect(raidRecap(end, 0).every((line) => line.length <= COLUMNS)).toBe(true);
  });
});
