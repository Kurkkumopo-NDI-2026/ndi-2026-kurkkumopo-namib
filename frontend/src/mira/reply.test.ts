import { describe, expect, it } from "vitest";
import { HEAT_LIMIT } from "../game/machines";
import { openCrisis } from "../game/decisions";
import { startMission } from "../game/state";
import { crisisAnswer, isFreeQuestion, type MiraContext, minitelText, nowLines, reply } from "./reply";

const MISSION = startMission(2019);
const DAWN: MiraContext = { mission: MISSION, topic: null };

function answer(input: string, context: MiraContext = DAWN): string {
  return reply(input, context).lines.join(" ");
}

describe("minitelText", () => {
  it("writes in uppercase without accents", () => {
    expect(minitelText("Météo à l'été")).toBe("METEO A L'ETE");
  });
});

describe("reply", () => {
  it("lists what can be asked on a greeting or a call for help", () => {
    expect(answer("bonjour mira")).toContain("TAPE UN MOT, PUIS ENTREE : AIDE : MON CONSEIL DU MOMENT.");
    expect(answer("help")).toBe(answer("Salut !"));
  });

  it("answers what to do now with MIRA's most pressing suggestion, without a question of its own", () => {
    // O and N answer the proposal shown only: a second yes or no here could be taken for an answer to it.
    expect(reply("aide", DAWN).lines).toEqual([expect.stringMatching(/^MAINTENANT : BATTERIES VIDES A \d\d:\d\d/)]);
    expect(reply("je fais quoi faire ?", DAWN).lines[0]).toMatch(/^MAINTENANT : /);
    expect(reply("aide", { ...DAWN, mission: { ...DAWN.mission, outcome: "won" } }).lines).toEqual([]);
  });

  it("words a step without an order or a hint on its own", () => {
    const step = {
      id: "x",
      priority: "useful",
      text: "Attends.",
      command: null,
      hint: "",
      effect: [],
      crisis: null,
    } as const;
    expect(nowLines([step])).toEqual(["MAINTENANT : ATTENDS."]);
    expect(nowLines([{ ...step, hint: "Ouvre la carte." }])).toEqual(["MAINTENANT : ATTENDS.", "OUVRE LA CARTE."]);
  });

  it("answers each subject from the mission, ending with one advice", () => {
    const subjects = ["etat", "meteo", "objectifs", "alertes", "robots", "energie", "nuit"];
    for (const subject of subjects) {
      const { lines } = reply(subject, DAWN);
      expect(lines.at(-1)).toMatch(/^CONSEIL : /);
      expect(lines.every((line) => line === minitelText(line))).toBe(true);
    }
    expect(answer("quel est mon état ?")).toContain("EAU 12.0 L, HYDRATATION 100 %.");
    expect(answer("météo")).toContain("05:00 AIR 21 C, SOL 22 C.");
    expect(answer("meteo", { mission: { ...MISSION, minute: 14 * 60 }, topic: null })).toContain("14:00 AIR 47 C");
    expect(answer("check-list")).toContain("CARTOGRAPHIER LE CANYON.");
    expect(answer("la batterie du camp")).toContain("SOLAIRE 0 W, EOLIEN 225 W.");
    expect(answer("et cette nuit ?")).toContain("TU BOIS 0.6 L, RESTE 11.4 L.");
    expect(answer("des alertes ?")).toContain("RIEN A SIGNALER.");
    expect(answer("et les robots")).toContain("ECLAIREUR CH2019 : 100 %, DEHORS, OK.");
  });

  it("tolerates one typo in a long word", () => {
    expect(answer("meteu")).toBe(answer("meteo"));
    expect(answer("alrte")).toBe(answer("alerte"));
  });

  it("does not guess short words", () => {
    expect(answer("eaux")).toContain("PAS COMPRIS");
  });

  it("says it did not understand and gives examples", () => {
    const result = reply("blabla", { mission: MISSION, topic: "robots" });
    expect(result.lines.join(" ")).toContain("PAS COMPRIS");
    expect(result.lines.join(" ")).toContain("ESSAIE");
    expect(result.topic).toBe("robots");
  });

  it("remembers the subject of the last advice, and keeps it on a greeting", () => {
    expect(reply("meteo", DAWN).topic).toBe("weather");
    expect(reply("bonjour", { mission: MISSION, topic: "alerts" }).topic).toBe("alerts");
  });

  it("explains the last advice on why, with the rule behind it", () => {
    const hot = { ...MISSION, minute: 14 * 60 };
    expect(answer("pourquoi ?", { mission: hot, topic: "weather" })).toContain(`AU-DELA DE ${HEAT_LIMIT} C`);
    expect(reply("pourquoi", { mission: MISSION, topic: "status" }).topic).toBe("status");
  });

  it("projects the day on PROJECTION or BILAN, keeping the subject of the last advice", () => {
    const morning: MiraContext = { mission: { ...MISSION, minute: 10 * 60, plannedDay: 1 }, topic: "weather" };
    const result = reply("projection", morning);
    expect(result.lines[0]).toMatch(/^ENERGIE CE SOIR \d+\.\d KWH/);
    expect(result.topic).toBe("weather");
    expect(answer("bilan ?", morning)).toBe(result.lines.join(" "));
  });

  it("compares an order on SI, before any keyword it names", () => {
    const morning: MiraContext = { mission: { ...MISSION, minute: 10 * 60, plannedDay: 1 }, topic: null };
    const lines = reply("si rappel drone", morning).lines;
    expect(lines[0]).toBe("RAPPELER LE DRONE 1 :");
    expect(lines.every((line) => line === minitelText(line))).toBe(true);
  });

  it("has nothing to explain before any advice", () => {
    expect(answer("pourquoi")).toContain("RIEN CONSEILLE");
  });

  it("explains every kind of advice", () => {
    const topics = ["status", "weather", "checklist", "alerts", "robots", "energy", "night"] as const;
    for (const topic of topics) {
      const why = reply("pourquoi", { mission: MISSION, topic }).lines;
      expect(why.length).toBeGreaterThan(0);
      expect(why.every((line) => line === minitelText(line))).toBe(true);
    }
  });
});

describe("isFreeQuestion", () => {
  it("is true for what names no known subject, false for a keyword", () => {
    expect(isFreeQuestion("Que faire maintenant ?")).toBe(true);
    expect(isFreeQuestion("etat")).toBe(false);
    expect(isFreeQuestion("Pourquoi ?")).toBe(false);
    expect(isFreeQuestion("si labo veille")).toBe(false);
    expect(isFreeQuestion("si tu veux")).toBe(true);
  });
});

describe("an answer to a crisis typed on the Minitel", () => {
  const storm = openCrisis(MISSION, "sandstorm");

  it("is the number of an option of the first open crisis, alone", () => {
    expect(crisisAnswer(" 2 ", storm)).toEqual({ crisis: 1, option: 1 });
    expect(crisisAnswer("4", storm)).toBeNull();
    expect(crisisAnswer("0", storm)).toBeNull();
    expect(crisisAnswer("2 robots", storm)).toBeNull();
    expect(crisisAnswer("2", MISSION)).toBeNull();
  });

  it("is acknowledged by MIRA, and never handed over as a free question", () => {
    expect(reply("3", { mission: storm, topic: null }).lines).toEqual(["ENTENDU."]);
    expect(isFreeQuestion("3")).toBe(false);
    expect(reply("4", { mission: storm, topic: null }).lines).toEqual(["AUCUNE CRISE N'ATTEND CE CHIFFRE."]);
  });
});
