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

describe("miraMessages", () => {
  it("sends the rules, then the state of the camp, then the question as the player's", () => {
    const messages = miraMessages({ question: "Eau ?", snapshot: miraRequest.parse({ question: "Eau ?", snapshot: SNAPSHOT }).snapshot });

    expect(messages.map((message) => message.role)).toEqual(["system", "system", "user"]);
    expect(messages[0].content).toContain("Tu es MIRA");
    expect(messages[1].content).toBe(`État du camp (JSON) : ${JSON.stringify(SNAPSHOT)}`);
    expect(messages[2].content).toBe("Eau ?");
  });
});

describe("MIRA_TOOLS", () => {
  it("are the actions only", () => {
    expect(MIRA_TOOLS.map((tool) => tool.name)).toEqual(["envoyer_ordre", "basculer_veille"]);
  });
});

describe("miraReply", () => {
  it("passes on a short answer on one line", () => {
    expect(miraReply({ text: "  Il reste\n9 litres.  ", toolCall: null })).toEqual({ kind: "answer", text: "Il reste 9 litres." });
  });

  it("cuts an answer too long", () => {
    const reply = miraReply({ text: "a".repeat(ANSWER_CHARS + 10), toolCall: null });
    expect(reply).toEqual({ kind: "answer", text: "a".repeat(ANSWER_CHARS) });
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
