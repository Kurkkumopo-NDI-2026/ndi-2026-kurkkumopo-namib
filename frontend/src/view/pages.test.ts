import { describe, expect, it } from "vitest";
import { openCrisis } from "../game/decisions";
import { DAY_SECONDS, type DeviceId, DEVICE_IDS, type MachineId, type MissionState, startMission } from "../game/state";
import { explorationLabel } from "../game/territory";
import { AMBER, BLUE, GREEN } from "../scene/palette";
import { LIVE_SCREENS, type ScreenLine, type ScreenPage } from "../scene/screens";
import {
  alertsPage,
  bar,
  checklistPage,
  clip,
  energyPage,
  LIVE_PAGES,
  machinesPage,
  metricsPage,
  PAGE_COLUMNS,
  PAGE_LINES,
  shout,
  wrap,
} from "./pages";

const fresh = startMission(2019);

function text(line: ScreenLine): string {
  return typeof line === "string" ? line : line.text;
}

/** The lines of a page, a toned one marked by the first letter of its tone. */
function read(page: ScreenPage): string[] {
  return page.lines.map((line) => (typeof line === "string" ? line : `${line.tone[0]}:${line.text}`));
}

function withMachine(state: MissionState, id: MachineId, change: Partial<MissionState["machines"][MachineId]>) {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], ...change } } };
}

function withStandby(state: MissionState, ids: readonly DeviceId[]): MissionState {
  const devices = Object.fromEntries(
    DEVICE_IDS.map((id) => [id, { ...state.devices[id], standby: ids.includes(id) }]),
  ) as MissionState["devices"];
  return { ...state, devices };
}

function withCamp(state: MissionState, change: Partial<MissionState["camp"]>): MissionState {
  return { ...state, camp: { ...state.camp, ...change } };
}

describe("text helpers", () => {
  it("shouts in plain capitals", () => {
    expect(shout("Éoliennes freinées à l'arrêt")).toBe("EOLIENNES FREINEES A L'ARRET");
  });

  it("keeps shouting right past the size of its cache", () => {
    for (let n = 0; n < 1100; n += 1) {
      expect(shout(`Étape ${n}`)).toBe(`ETAPE ${n}`);
    }
    expect(shout("Éoliennes freinées à l'arrêt")).toBe("EOLIENNES FREINEES A L'ARRET");
  });

  it("cuts a long line after its last whole word", () => {
    expect(clip("COURT", 10)).toBe("COURT");
    expect(clip("RIEN NE CASSE, MAIS", 15)).toBe("RIEN NE CASSE.");
    expect(clip("ABCDEFGHIJKL", 6)).toBe("ABCDE.");
  });

  it("wraps a text at spaces and cuts what does not fit", () => {
    expect(wrap("UN DEUX", 10, 2)).toEqual(["UN DEUX"]);
    expect(wrap("UN DEUX TROIS QUATRE", 10, 2)).toEqual(["UN DEUX", "TROIS."]);
    expect(wrap("ABCDEFGHIJKL MN", 6, 3)).toEqual(["ABCDEF", "GHIJKL", "MN"]);
  });

  it("draws a gauge, kept within its ends", () => {
    expect(bar(0.5, 4)).toBe("[##..]");
    expect(bar(2, 3)).toBe("[###]");
    expect(bar(-1, 2)).toBe("[..]");
  });
});

describe("checklistPage", () => {
  it("shows the day, the objectives, the exploration and what the one of the day needs", () => {
    const page = checklistPage(fresh);
    expect(page).toMatchObject({ title: "CHECK-LIST  OBJECTIFS DU RAID", ink: GREEN, keys: "" });
    expect(read(page)).toEqual([
      "JOUR 1 / 4 · TIENS JUSQU'AU SOIR",
      "PAQUETAGE : CONTROLE AU LEVER DU JOUR",
      "[ ] J1 CARTOGRAPHIER LE CANYON",
      "[ ] J2 NETTOYER LES PANNEAUX SOLAIRES",
      "[ ] J3 RAPPORTER LES RELEVES DE LA MULE",
      "[ ] J4 ENVOYER LE RAPPORT AU QG",
      explorationLabel(fresh),
      "",
      "OBJECTIF DU JOUR  0 %  [..............]",
      "ETAPE 2 / 4 : PHOTOGRAPHIER LE CANYON 0 / 3",
      "DRONE : VA A LA BALISE ORANGE, TOUCHE P",
    ]);
  });

  it("asks to launch a drone when none flies for the map of the canyon", () => {
    expect(read(checklistPage(withMachine(fresh, "drone1", { deployed: false }))).slice(-2)).toEqual([
      "ETAPE 1 / 4 : LANCER UN DRONE",
      "AU PUPITRE : CLIQUE LE LEVIER D'UN DRONE",
    ]);
  });

  it("warns when nothing moves the objective of the day", () => {
    const day2 = { ...fresh, day: 2 };
    expect(read(checklistPage(day2)).slice(-3)).toEqual([
      "OBJECTIF DU JOUR  0 %  [..............]",
      "IL FAUT : MULE QRX16 DEHORS",
      "w:A L'ARRET",
    ]);
    expect(read(checklistPage({ ...fresh, day: 4 })).at(-2)).toBe("IL FAUT : ANTENNE EN MARCHE");
  });

  it("ticks off the objectives done, and rounds the progress down", () => {
    const objectives = fresh.objectives.map((objective, index) =>
      index === 0 ? { ...objective, done: true, progress: 1 } : { ...objective, progress: 0.996 },
    );
    expect(read(checklistPage({ ...fresh, objectives })).slice(2, 4)).toEqual([
      "[X] J1 CARTOGRAPHIER LE CANYON",
      "[ ] J2 NETTOYER LES PANNEAUX SOLAIRES",
    ]);
    expect(read(checklistPage({ ...fresh, objectives })).at(-1)).toBe("OBJECTIF DU JOUR ATTEINT");
    expect(read(checklistPage({ ...fresh, day: 2, objectives })).at(-3)).toContain("99 %");
  });

  it("shows only the progress of an objective it has no rule for, and nothing past the raid", () => {
    const unknown = { id: "fogNets", label: "Filets à brouillard", day: 1, done: false, progress: 0.5 };
    expect(read(checklistPage({ ...fresh, objectives: [unknown] })).at(-1)).toBe(
      "OBJECTIF DU JOUR  50 %  [#######.......]",
    );
    expect(read(checklistPage({ ...fresh, day: 5 })).at(-1)).toBe("");
  });
});

describe("metricsPage", () => {
  it("shows Stéphane, the stores and the energy stored", () => {
    const page = metricsPage(fresh);
    expect(page).toMatchObject({ title: "COCKPIT  STEPHANE ET RESERVES", ink: GREEN });
    expect(read(page)).toEqual([
      "STEPHANE",
      "  HYDRATATION         100 %",
      "  TEMP. CORPORELLE    37.0 C",
      "  COCKPIT             CLIMATISE",
      "  VIGILANCE           100 % VIGILANT",
      "RESERVES",
      "  EAU                 12.0 L",
      "  CARBURANT           10.0 L",
      "  PIECES DE RECHANGE  3",
      "  ENERGIE             8.0 / 12.0 KWH",
      "  [####################..........] 67 %",
    ]);
  });

  it("warns of thirst and of a warm cockpit, and shows a fever or empty batteries in red", () => {
    const weak = { ...withStandby(fresh, ["climate"]), explorer: { hydration: 42.4, temperature: 39.25 } };
    const flat = { ...weak, resources: { ...weak.resources, energy: 0 } };
    expect(read(metricsPage(flat)).slice(1, 4)).toEqual([
      "w:  HYDRATATION         42 %",
      "d:  TEMP. CORPORELLE    39.3 C",
      "w:  COCKPIT             NON CLIMATISE",
    ]);
    expect(read(metricsPage(flat)).slice(-2)).toEqual([
      "d:  ENERGIE             0.0 / 12.0 KWH",
      "  [..............................] 0 %",
    ]);
  });
});

describe("kit and snake on the pages", () => {
  const kit = { ...fresh.kit, day: 1, faulty: "connectors" as const, level: 34 };
  const bitten = { ...fresh, kit, snake: { day: 1, until: 9 * 60, recalled: [] } };

  it("flags a faulty item on the check-list, cut to the width of the tube", () => {
    expect(read(checklistPage(bitten))[1]).toBe("w:PAQUETAGE : CONNECTIQUE : CABLE DE CHARGE.");
  });

  it("warns of the snake and of the faulty item on the alerts", () => {
    expect(read(alertsPage(bitten))).toEqual([
      "w:SERPENT PRES DU CAMP JUSQU'A 09:00",
      "w:PAQUETAGE : CONNECTIQUE : CABLE DE CHARGE.",
    ]);
  });
});

describe("vigilance on the pages", () => {
  const missed = { seconds: 30, allowed: 30 };

  it("shows a tired explorer in amber and an unresponsive one in red", () => {
    const tired = { ...fresh, vigilance: { ...fresh.vigilance, reactions: [missed] } };
    expect(read(metricsPage(tired))[4]).toBe("w:  VIGILANCE           50 % FATIGUE");
    const gone = { ...tired, vigilance: { ...tired.vigilance, idleSeconds: 1.2 * DAY_SECONDS } };
    expect(read(metricsPage(gone))[4]).toBe("d:  VIGILANCE           10 % SANS REACTION");
  });

  it("tells on the alerts what was decided today, the last first, and what MIRA chose in his place", () => {
    const kit = {
      crisis: 1,
      kind: "kit" as const,
      title: "TELEPHONE SAT : BATTERIE A 21 %",
      day: 1,
      minute: 360,
      option: 0,
      label: "REPARER AVANT LE DEPART",
      cost: "0,5 kWh",
      by: "mira" as const,
    };
    const storm = { ...kit, crisis: 2, title: "Tempête", minute: 600, label: "Tout à l'abri", by: "explorer" as const };
    const late = {
      ...kit,
      crisis: 3,
      title: "Serpent",
      minute: 700,
      option: 2,
      label: "Continuer",
      by: "timeout" as const,
    };
    const old = { ...kit, crisis: 0, day: 0 };
    expect(read(alertsPage({ ...fresh, decisions: [old, kit, storm] }))).toEqual([
      "10:00 TEMPETE",
      "  TU AS CHOISI 1 : TOUT A L'ABRI",
      "w:06:00 TELEPHONE SAT : BATTERIE A 21 %",
      "  MIRA A CHOISI 1 : REPARER AVANT LE DEPART",
      "  TU NE REPONDAIS PLUS : LA PLUS SURE.",
      "  = 0,5 KWH",
    ]);
    const crowded = { ...withCamp(fresh, { turbinesBroken: true }), decisions: Array.from({ length: 4 }, () => late) };
    expect(read(alertsPage(crowded))).toHaveLength(9);
    expect(read(alertsPage(crowded))[1]).toBe("  SANS REPONSE, OPTION 3 : CONTINUER");
  });
});

describe("alertsPage", () => {
  it("has nothing to report at the start", () => {
    const page = alertsPage(fresh);
    expect(page).toMatchObject({ title: "ALERTES", ink: GREEN, keys: "" });
    expect(read(page)).toEqual(["RIEN A SIGNALER"]);
  });

  it("names the site discovered last while it is news", () => {
    const found = {
      ...fresh,
      exploration: { ...fresh.exploration, found: [{ site: "seep" as const, day: 1, minute: fresh.minute }] },
    };
    expect(read(alertsPage(found))).toEqual(["DECOUVERTE : SOURCE DU CANYON"]);
  });

  it("turns into the open crisis, with its countdown and its options by number", () => {
    const crisis = openCrisis(fresh, "sandstorm");
    const ticking = { ...crisis, crises: [{ ...crisis.crises[0], secondsLeft: 12.2 }] };
    const page = alertsPage(ticking);
    expect(page).toMatchObject({
      title: "CRISE  TEMPETE DE SABLE SUR LE CAMP",
      ink: AMBER,
      keys: "TOUCHE 1, 2 OU 3 POUR CHOISIR  > CE SOIR",
    });
    // Each label keeps two lines and its projected cost by tonight one: the cost in words takes what is left.
    expect(read(page)).toEqual([
      "d:DECISION DANS 13 S, CONSEIL MIRA : 1",
      "1 TOUT METTRE A L'ABRI : RAPPELER LES",
      "  ROBOTS, REPLIER LES PANNEAUX, FREINER LES.",
      "  > CONSEIL MIRA : -0.1 KWH, COUPE 17:20",
      "2 PROTEGER LE CAMP : REPLIER LES PANNEAUX,",
      "  FREINER LES EOLIENNES",
      "  > -0.1 KWH, COUPE 17:20",
      "3 CONTINUER ET PRENDRE LE RISQUE",
      "  > +1.2 KWH, COUPE 08:45, RISQUE PANNEAUX",
      "  = ROBOTS EXPOSES, PANNEAUX ENSABLES.",
    ]);
  });

  it("marks the option MIRA advises, the one with the best outcome by tonight", () => {
    const out = withMachine(
      withMachine({ ...fresh, day: 3, minute: 9 * 60, plannedDay: 3 }, "mule", { deployed: true }),
      "scout",
      {
        deployed: true,
      },
    );
    const lines = read(alertsPage(openCrisis(out, "snake")));
    expect(lines[0]).toBe("d:DECISION DANS 30 S, CONSEIL MIRA : 2");
    expect(lines.filter((line) => line.includes("CONSEIL MIRA :"))).toHaveLength(2);
    expect(lines.find((line) => line.startsWith("  > CONSEIL MIRA"))).toBe(
      lines[lines.indexOf("2 FAIRE SUIVRE LE SERPENT PAR UN DRONE") + 1],
    );
  });

  it("gives two options more room, and tells of a second crisis waiting", () => {
    const opened = openCrisis(openCrisis(fresh, "sandstorm"), "sandstorm");
    const [first, second] = opened.crises;
    const page = alertsPage({ ...opened, crises: [{ ...first, options: first.options.slice(1) }, second] });
    expect(page.keys).toBe("TOUCHE 1 OU 2 POUR CHOISIR  > CE SOIR");
    expect(read(page)).toEqual([
      "d:DECISION DANS 30 S, CONSEIL MIRA : 1",
      "1 PROTEGER LE CAMP : REPLIER LES PANNEAUX,",
      "  FREINER LES EOLIENNES",
      "  > CONSEIL MIRA : -1.2 KWH, COUPE 17:20",
      "  = LES ROBOTS CONTINUENT DEHORS ET.",
      "2 CONTINUER ET PRENDRE LE RISQUE",
      "  > -1.2 KWH, COUPE 17:20",
      "  = ROBOTS EXPOSES, PANNEAUX ENSABLES,",
      "    EOLIENNES CASSEES PAR LES RAFALES",
      "d:UNE AUTRE CRISE ATTEND",
    ]);
  });

  it("lists the forecasts, the storm and the standing warnings, the worst in red", () => {
    const forecast = { kind: "sandstorm" as const, day: 2, minute: 684, probability: 0.7 };
    let state = withStandby({ ...fresh, shed: ["lab", "droneCharger", "robotCharger", "monitors"] }, []);
    state = withMachine(withMachine(state, "mule", { status: "degraded" }), "scout", { status: "down" });
    state = withCamp(state, { turbinesBroken: true, panelsSanded: true, panelsFolded: true, turbinesBraked: true });
    const storm = { ...state, forecasts: [forecast], storm: { day: 2, until: 774.6 } };
    expect(read(alertsPage(storm))).toEqual([
      "w:PREVU 11:24 TEMPETE DE SABLE  FIABLE 70 %",
      "d:TEMPETE EN COURS JUSQU'A 12:54",
      "w:MIRA A COUPE : LABO, RECHARGE DRONES,",
      "w:RECHARGE ROBOTS, MUR D'ECRANS",
      "w:MULE QRX16 : DEGRADE",
      "d:ECLAIREUR CH2019 : EN PANNE",
      "d:EOLIENNES CASSEES",
      "w:PANNEAUX ENSABLES",
    ]);
  });

  it("warns of panels folded and turbines braked with no storm about", () => {
    const sheltered = withCamp(fresh, { panelsFolded: true, turbinesBraked: true });
    expect(read(alertsPage(sheltered))).toEqual([
      "w:PANNEAUX REPLIES SANS TEMPETE",
      "w:EOLIENNES FREINEES SANS TEMPETE",
    ]);
  });
});

describe("machinesPage", () => {
  it("shows the battery, place and condition of every machine", () => {
    const state = withMachine(withMachine(fresh, "mule", { status: "degraded", battery: 41.6 }), "drone1", {
      status: "down",
    });
    const page = machinesPage(state);
    expect(page).toMatchObject({ title: "MACHINES", ink: BLUE });
    expect(read(page)).toEqual([
      "MACHINE          BATT.  POSITION  ETAT",
      "",
      "w:MULE QRX16        42 %  AU CAMP   DEGRADE",
      "ECLAIREUR CH2019 100 %  DEHORS    OK",
      "d:DRONE 1          100 %  DEHORS    EN PANNE",
      "DRONE 2          100 %  AU CAMP   OK",
      "",
      "PIECES DE RECHANGE    3",
    ]);
  });
});

describe("energyPage", () => {
  it("shows production by source, consumption, the balance and what the night would cut", () => {
    const page = energyPage(fresh);
    expect(page).toMatchObject({ title: "ENERGIE  BILAN DU CAMP", ink: BLUE });
    expect(read(page)).toEqual([
      "SOLAIRE                   0 W",
      "EOLIEN                  225 W",
      "GROUPE                    0 W",
      "PRODUCTION              225 W",
      "CONSOMMATION           2600 W",
      "w:BILAN                 -2375 W",
      "w:PROJECTION CE SOIR 0.7 KWH BAS 0.0 A 18:45",
      "EN VEILLE : AUCUN",
      "w:CETTE NUIT, MIRA COUPERAIT : LABO, RECHARGE",
      "w:DRONES, RECHARGE ROBOTS, MUR D'ECRANS",
    ]);
  });

  it("lists the devices on standby, and a night carried by the batteries", () => {
    const noon = withStandby({ ...fresh, minute: 13 * 60 }, ["lab", "droneCharger", "robotCharger", "monitors"]);
    const full = { ...noon, resources: { ...noon.resources, energy: 12 }, camp: { ...noon.camp, generatorOn: true } };
    expect(read(energyPage(full))).toEqual([
      "SOLAIRE                2200 W",
      "EOLIEN                  700 W",
      "GROUPE                 1000 W",
      "PRODUCTION             3900 W",
      "CONSOMMATION           1050 W",
      "BILAN                 +2850 W",
      "PROJECTION CE SOIR 12.0 KWH",
      "EN VEILLE : MUR D'ECRANS, RECHARGE DRONES,",
      "RECHARGE ROBOTS, LABO",
      "CETTE NUIT : ASSEZ D'ENERGIE",
    ]);
  });
});

describe("LIVE_PAGES", () => {
  it("has a page for every live monitor", () => {
    expect(Object.keys(LIVE_PAGES).sort()).toEqual([...LIVE_SCREENS].sort());
  });

  it("keeps every page within the tube, whatever the mission", () => {
    const crowded = withCamp(
      withStandby({ ...fresh, shed: ["lab", "droneCharger", "robotCharger", "monitors", "antenna"] }, [...DEVICE_IDS]),
      { turbinesBroken: true, panelsSanded: true, panelsFolded: true, turbinesBraked: true },
    );
    const missions = [fresh, openCrisis(openCrisis(fresh, "sandstorm"), "sandstorm"), crowded];
    for (const mission of missions) {
      for (const pageOf of Object.values(LIVE_PAGES)) {
        const page = pageOf(mission);
        expect(page.lines.length).toBeLessThanOrEqual(PAGE_LINES);
        for (const line of [page.title, page.keys, ...page.lines.map(text)]) {
          expect(line.length).toBeLessThanOrEqual(PAGE_COLUMNS);
          expect(line).toBe(shout(line));
        }
      }
    }
  });
});
