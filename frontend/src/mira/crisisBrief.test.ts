import { describe, expect, it } from "vitest";
import { decide, openCrisis, runCountdown } from "../game/decisions";
import { type MissionState, startMission } from "../game/state";
import { noteReaction } from "../game/vigilance";
import { briefLines, outcomeLines } from "./crisisBrief";

const MORNING: MissionState = { ...startMission(2019), minute: 6 * 60 };
const phoneLow: MissionState = openCrisis(
  { ...MORNING, kit: { ...MORNING.kit, day: 1, faulty: "phone", level: 21 } },
  "kit",
);
const COSTS = ["-0.5 KWH", "+0.0 KWH"];

describe("briefLines", () => {
  it("states the problem and why it matters, each option with its cost, the advice and where to answer", () => {
    expect(briefLines(phoneLow, phoneLow.crises[0], COSTS, 0)).toEqual([
      "ALERTE : TELEPHONE SAT : BATTERIE A 21 %.",
      "SANS LUI, PLUS DE LIEN AVEC LE QG EN SORTIE.",
      "1 : REPARER AVANT LE DEPART. CE SOIR : -0.5 KWH.",
      "2 : PARTIR TEL QUEL. CE SOIR : +0.0 KWH.",
      "JE CONSEILLE 1.",
      "SANS REPONSE DANS 30 S, CE SERA 2 : PARTIR TEL QUEL.",
      "TAPE LE CHIFFRE ICI, OU SUR L'ECRAN ALERTES.",
    ]);
  });

  it("says that she chooses herself when Stéphane is no longer alert", () => {
    const tired = noteReaction(phoneLow, 30, 30);
    expect(briefLines(tired, tired.crises[0], COSTS, 0)).toContain("SANS REPONSE DANS 30 S, JE CHOISIS A TA PLACE.");
  });

  it("tells why each kind of crisis matters", () => {
    const stakes = (state: MissionState) => briefLines(state, state.crises[0], COSTS.concat("0"), 0)[1];
    expect(stakes(openCrisis(MORNING, "sandstorm"))).toBe(
      "LE SABLE CASSE CE QUI RESTE DEHORS : ROBOTS, PANNEAUX, EOLIENNES.",
    );
    expect(stakes(openCrisis(MORNING, "snake"))).toBe("UN ROBOT DEHORS PEUT ETRE MORDU ET ENDOMMAGE.");
    expect(stakes(openCrisis(MORNING, "kit"))).toBe("LE PAQUETAGE DE LA SORTIE EST INCOMPLET.");
    const items = ["water", "radio", "beacon", "connectors"] as const;
    const kits = items.map((faulty) => openCrisis({ ...MORNING, kit: { ...MORNING.kit, faulty, level: 30 } }, "kit"));
    expect(new Set(kits.map(stakes)).size).toBe(items.length);
  });
});

describe("outcomeLines", () => {
  it("tells what was taken and by whom, and what it costs by tonight", () => {
    const [chosen] = decide(phoneLow, 1, 0).decisions;
    expect(outcomeLines(chosen, "-0.5 KWH")).toEqual(["CHOIX 1 : REPARER AVANT LE DEPART.", "CE SOIR : -0.5 KWH."]);
    const [timedOut] = runCountdown(phoneLow, 30).decisions;
    expect(outcomeLines(timedOut, undefined)).toEqual([
      "TU N'AS PAS REPONDU : TELEPHONE SAT : BATTERIE A 21 %.",
      "SANS REPONSE, C'EST 2 : PARTIR TEL QUEL.",
      "LE TRAVAIL DU JOUR AVANCE 25 % MOINS VITE.",
    ]);
    const [taken] = runCountdown(noteReaction(phoneLow, 30, 30), 30).decisions;
    expect(outcomeLines(taken, "-0.5 KWH")).toEqual([
      "TU N'AS PAS REPONDU : TELEPHONE SAT : BATTERIE A 21 %.",
      "J'AI CHOISI 1, LE PLUS SUR : REPARER AVANT LE DEPART.",
      "CE SOIR : -0.5 KWH.",
    ]);
  });
});
