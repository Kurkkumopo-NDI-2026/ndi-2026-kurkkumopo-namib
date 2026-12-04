import { describe, expect, it } from "vitest";
import { SNAPSHOT } from "../testing/snapshot.js";
import { ANSWER_CHARS, MIRA_TOOLS, miraMessages, miraReply, miraRequest } from "./mira.js";

describe("miraRequest", () => {
  it("takes a question and a snapshot, dropping unknown fields", () => {
    const parsed = miraRequest.parse({ question: "  Il reste de l'eau ? ", snapshot: { ...SNAPSHOT, seed: 42 } });

    expect(parsed).toEqual({ question: "Il reste de l'eau ?", snapshot: SNAPSHOT });
  });

  it.each([
    ["an empty question", { question: "   ", snapshot: SNAPSHOT }],
    ["a question over 120 characters", { question: "a".repeat(121), snapshot: SNAPSHOT }],
    ["no snapshot", { question: "Eau ?" }],
    ["an unknown machine", { question: "Eau ?", snapshot: { ...SNAPSHOT, machines: [{ ...SNAPSHOT.machines[0], id: "rover" }] } }],
    ["three crises", { question: "Eau ?", snapshot: { ...SNAPSHOT, crises: [...SNAPSHOT.crises, ...SNAPSHOT.crises, ...SNAPSHOT.crises] } }],
  ])("refuses %s", (_, body) => {
    expect(miraRequest.safeParse(body).success).toBe(false);
  });
});

describe("miraRequest, richer", () => {
  const RICH = {
    ...SNAPSHOT,
    time: "10:10",
    weather: { air: 39, ground: 58, wind: 22, sunlight: 0.82 },
    forecasts: [{ kind: "sandstorm", time: "15:00", probability: 0.7 }],
    power: { solar: 1800, wind: 550, generator: 0, consumption: 2350, net: 0, capacity: 12, shed: [] },
    droneReturnBattery: 20,
    projection: {
      time: "19:59",
      energy: 3.4,
      low: { energy: 3.1, time: "18:40" },
      shedding: null,
      objective: 40,
      risk: { machines: [], panels: false },
      forecast: { kind: "sandstorm", time: "15:00", probability: 0.7, energy: 0, risk: { machines: ["scout"], panels: true } },
    },
  };
  const HISTORY = [{ question: "Et l'énergie ?", answer: "3.4 kWh ce soir." }];

  it("takes the weather, the power, the projection, the last exchanges and a projection to conclude on", () => {
    const body = { question: "Et si je le fais maintenant ?", snapshot: RICH, history: HISTORY, projection: " P " };
    expect(miraRequest.parse(body)).toEqual({ ...body, projection: "P" });
  });

  it.each([
    ["four exchanges", { history: [...HISTORY, ...HISTORY, ...HISTORY, ...HISTORY] }],
    ["an answer over 280 characters", { history: [{ question: "?", answer: "a".repeat(281) }] }],
    ["a projection over 600 characters", { projection: "p".repeat(601) }],
    ["a forecast of an unknown kind", { snapshot: { ...RICH, forecasts: [{ kind: "rain", time: "15:00", probability: 1 }] } }],
    ["a power out of bounds", { snapshot: { ...RICH, power: { ...RICH.power, solar: 50000 } } }],
  ])("refuses %s", (_, change) => {
    expect(miraRequest.safeParse({ question: "Eau ?", snapshot: RICH, ...change }).success).toBe(false);
  });
});

describe("miraMessages", () => {
  it("puts the last exchanges before the question, and the projection after it", () => {
    const request = miraRequest.parse({
      question: "Et maintenant ?",
      snapshot: SNAPSHOT,
      history: [{ question: "Je coupe le labo ?", answer: "Oui, +1.4 kWh ce soir." }],
      projection: "ENERGIE CE SOIR 4.1 KWH.",
    });
    const messages = miraMessages(request);
    expect(messages.map((message) => message.role)).toEqual(["system", "system", "user", "assistant", "user", "system"]);
    expect(messages[2].content).toBe("Je coupe le labo ?");
    expect(messages[3].content).toBe("Oui, +1.4 kWh ce soir.");
    expect(messages[5].content).toContain("ENERGIE CE SOIR 4.1 KWH.");
    expect(messages[5].content).toContain("sans appeler d'outil");
  });

  it("asks for numbers from the projection, a projection before a costly order, and tu", () => {
    const rules = miraMessages({ question: "?", snapshot: miraRequest.parse({ question: "?", snapshot: SNAPSHOT }).snapshot })[0];
    expect(rules.content).toContain("Tutoie-le");
    expect(rules.content).toContain("appelle projeter");
    expect(rules.content).toContain("projection de l'état");
  });

  it("keeps MIRA in her role: the manual of the post for the gestures, and no word about a game or her limits", () => {
    const rules = miraMessages({ question: "?", snapshot: miraRequest.parse({ question: "?", snapshot: SNAPSHOT }).snapshot })[0];
    expect(rules.content).toContain("ne sors jamais de ce rôle");
    expect(rules.content).toContain("Mode d'emploi du poste");
    expect(rules.content).toContain("balise orange");
    expect(rules.content).toContain("Ne dis jamais que tu ne traites que certains sujets");
  });

  it("sends the rules, then the state of the camp, then the question as the player's", () => {
    const messages = miraMessages({ question: "Eau ?", snapshot: miraRequest.parse({ question: "Eau ?", snapshot: SNAPSHOT }).snapshot });

    expect(messages.map((message) => message.role)).toEqual(["system", "system", "user"]);
    expect(messages[0].content).toContain("Tu es MIRA");
    expect(messages[1].content).toBe(`État du camp (JSON) : ${JSON.stringify(SNAPSHOT)}`);
    expect(messages[2].content).toBe("Eau ?");
  });
});

describe("MIRA_TOOLS", () => {
  it("are the actions and the projection", () => {
    expect(MIRA_TOOLS.map((tool) => tool.name)).toEqual(["envoyer_ordre", "basculer_veille", "projeter"]);
  });
});

describe("miraReply", () => {
  it("passes on a short answer on one line", () => {
    expect(miraReply({ text: "  Il reste\n9 litres.  ", toolCall: null })).toEqual({ kind: "answer", text: "Il reste 9 litres." });
  });

  it("drops a last sentence the model left unfinished, when a whole one comes before it", () => {
    const cut = miraReply({ text: "Soir : 0,6 kWh. Délestage à 17h40 ! Veux-tu qu'on mette un", toolCall: null });
    expect(cut).toEqual({ kind: "answer", text: "Soir : 0,6 kWh. Délestage à 17h40 !" });
    expect(miraReply({ text: "Tu vas bien ? Oui et", toolCall: null })).toEqual({ kind: "answer", text: "Tu vas bien ?" });
  });

  it("cuts an answer too long", () => {
    const reply = miraReply({ text: "a".repeat(ANSWER_CHARS + 10), toolCall: null });
    expect(reply).toEqual({ kind: "answer", text: "a".repeat(ANSWER_CHARS) });
  });

  it("passes on a call to projeter, checked against its tool", () => {
    const reply = miraReply({ text: null, toolCall: { name: "projeter", arguments: '{"appareil":"lab","veille":true}' } });
    expect(reply).toEqual({ kind: "tool", tool: "projeter", args: { appareil: "lab", veille: true } });
  });

  it("passes on a valid order, checked against its tool", () => {
    const reply = miraReply({ text: "Je replie.", toolCall: { name: "envoyer_ordre", arguments: '{"ordre":"replier_panneaux"}' } });
    expect(reply).toEqual({ kind: "tool", tool: "envoyer_ordre", args: { ordre: "replier_panneaux" } });
  });

  it.each([
    ["no text and no call", { text: null, toolCall: null }],
    ["blank text", { text: "  ", toolCall: null }],
    ["a read tool", { text: null, toolCall: { name: "lire_vigilance", arguments: "{}" } }],
    ["an unknown tool", { text: null, toolCall: { name: "ouvrir_le_sas", arguments: "{}" } }],
    ["arguments not JSON", { text: null, toolCall: { name: "basculer_veille", arguments: "{" } }],
    ["invalid arguments", { text: null, toolCall: { name: "basculer_veille", arguments: '{"appareil":"frigo","veille":true}' } }],
  ])("falls back on %s", (_, completion) => {
    expect(miraReply(completion)).toEqual({ kind: "fallback", reason: "invalid_reply" });
  });
});
