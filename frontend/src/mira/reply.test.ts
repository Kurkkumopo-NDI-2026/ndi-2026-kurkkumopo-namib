import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { minitelText, type MiraContext, reply } from "./reply";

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
    expect(answer("bonjour mira")).toContain("METEO");
    expect(answer("aide")).toBe(answer("Salut !"));
  });

  it("gives the water, body temperature and energy of the cockpit", () => {
    const text = answer("quel est mon état ?");
    expect(text).toContain("318 L");
    expect(text).toContain("37.9 C");
    expect(text).toContain("74 %");
  });

  it("reads the weather at the mission clock", () => {
    expect(answer("météo")).toContain("05:00 AIR 21 C, SOL 22 C.");
    expect(answer("meteo")).toContain("MARCHE AVANT LA CHALEUR");
    expect(answer("meteo", { mission: { ...MISSION, minute: 14 * 60 }, topic: null })).toContain("14:00 AIR 47 C, SOL 70 C.");
    expect(answer("meteo", { mission: { ...MISSION, minute: 14 * 60 }, topic: null })).toContain("RESTE A L'OMBRE");
  });

  it("tells what is left to pack", () => {
    expect(answer("check-list")).toContain("BALISE PILE 34 %");
  });

  it("reports the snake and the heat-stroke risk", () => {
    const text = answer("des alertes ?");
    expect(text).toContain("CH2019 : SERPENT");
    expect(text).toContain("COUP DE CHALEUR");
  });

  it("gives news of the mule, the scout and the drone", () => {
    const text = answer("et les robots");
    expect(text).toContain("QRX16");
    expect(text).toContain("CH2019");
    expect(text).toContain("DRONE");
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

  it("explains the last advice on why", () => {
    expect(answer("pourquoi ?", { mission: MISSION, topic: "checklist" })).toContain("SANS BALISE");
    expect(reply("pourquoi", { mission: MISSION, topic: "status" }).topic).toBe("status");
  });

  it("has nothing to explain before any advice", () => {
    expect(answer("pourquoi")).toContain("RIEN CONSEILLE");
  });

  it("explains every kind of advice", () => {
    const topics = ["status", "weather", "checklist", "alerts", "robots"] as const;
    const reasons = topics.map((topic) => answer("pourquoi", { mission: MISSION, topic }));
    expect(new Set(reasons).size).toBe(topics.length);
  });
});
