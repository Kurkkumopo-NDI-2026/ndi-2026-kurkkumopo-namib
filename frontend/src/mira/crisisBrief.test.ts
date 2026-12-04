import { describe, expect, it } from "vitest";
import { decide, openCrisis, runCountdown } from "../game/decisions";
import { type MissionState, startMission } from "../game/state";
import { noteReaction } from "../game/vigilance";
import { briefLines, outcomeLines, ROW_CHARS } from "./crisisBrief";
import { minitelText } from "./reply";

const MORNING: MissionState = { ...startMission(2019), minute: 6 * 60 };
const phoneLow: MissionState = openCrisis(
  { ...MORNING, kit: { ...MORNING.kit, day: 1, faulty: "phone", level: 21 } },
  "kit",
);
const COSTS = ["-0.5 KWH", "+0.0 KWH"];

describe("briefLines", () => {
  it("writes the crisis, each option with what it costs under it, then what to type, the advice and the time left", () => {
    expect(briefLines(phoneLow.crises[0], COSTS, 0)).toEqual([
      "!! TELEPHONE SAT : BATTERIE A 21 %",
      "1 : REPARER AVANT LE DEPART",
      "-> DEPART 30 MIN PLUS TARD, -0.5 KWH",
      "2 : PARTIR TEL QUEL",
      "-> TRAVAIL 25 % PLUS LENT",
      "TAPE 1 OU 2 - CONSEIL 1 - 30 S",
    ]);
  });

  it("keeps each line on one row of the tube: the head of a long option, without its cost when it does not fit", () => {
    const storm = openCrisis(MORNING, "sandstorm");
    const lines = briefLines(storm.crises[0], ["-1.2 KWH, COUPE 17:50", "-0.8 KWH", "+0.0 KWH, RISQUE MULE"], 2);
    expect(lines).toEqual([
      "!! TEMPETE DE SABLE SUR LE CAMP",
      "1 : TOUT METTRE A L'ABRI",
      "-> TRAVAIL ARRETE, -1.2 KWH",
      "2 : PROTEGER LE CAMP",
      "-> ROBOTS EN RISQUE, -0.8 KWH",
      "3 : CONTINUER ET PRENDRE LE RISQUE",
      "-> ROBOTS ET CAMP EN RISQUE",
      "TAPE 1, 2 OU 3 - CONSEIL 3 - 30 S",
    ]);
    expect(lines.every((line) => line.length <= ROW_CHARS)).toBe(true);
  });

  it("says what a snake costs by option, and leaves out an energy too long for the row", () => {
    const snake = openCrisis(MORNING, "snake");
    const lines = briefLines(snake.crises[0], ["+0.0 KWH", "-12.5 KWH", "-0.0 KWH"], 0);
    expect(lines.slice(1, 7)).toEqual([
      "1 : RAPPELER LA MULE ET L'ECLAIREUR",
      "-> ROBOTS AU CAMP 60 MIN",
      "2 : FAIRE SUIVRE LE SERPENT PAR UN.",
      "-> 30 % DE BATTERIE D'UN DRONE",
      "3 : CONTINUER LE TRAVAIL",
      "-> 35 % DE RISQUE PAR ROBOT",
    ]);
    expect(lines.every((line) => line.length <= ROW_CHARS)).toBe(true);
  });

  it("cuts a title too long for a row after its last whole word", () => {
    const crisis = { ...phoneLow.crises[0], title: "Un titre bien trop long pour une seule ligne du tube" };
    expect(briefLines(crisis, COSTS, 1)[0]).toBe("!! UN TITRE BIEN TROP LONG POUR UNE.");
  });
});

describe("outcomeLines", () => {
  it("tells what was taken and by whom, and what it costs by tonight", () => {
    const [chosen] = decide(phoneLow, 1, 0).decisions;
    expect(outcomeLines(chosen, "-0.5 KWH")).toEqual(["CHOIX 1 : REPARER AVANT LE DEPART.", "CE SOIR : -0.5 KWH."]);
    expect(outcomeLines(chosen, "+0.0 KWH, COUPE 17:15").at(-1)).toBe("CE SOIR : COUPE 17:15.");
    expect(outcomeLines(chosen, "+0.0 KWH").at(-1)).toBe(minitelText(`${chosen.cost}.`));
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
