import { describe, expect, it } from "vitest";
import { TOOLS } from "../domain/tools.js";
import { answerTool } from "./mission.js";

describe("answerTool", () => {
  it("answers every read tool from the fixed mission", () => {
    for (const tool of TOOLS.filter((candidate) => candidate.kind === "read")) {
      expect(answerTool(tool.name, {})).toMatchObject({ ok: true, data: expect.any(Object) });
    }
  });

  it("proposes the orders to Stéphane", () => {
    expect(answerTool("basculer_veille", { appareil: "lab", veille: false })).toMatchObject({ ok: true, data: { status: "pending" } });
    expect(answerTool("envoyer_ordre", { ordre: "replier_panneaux" })).toMatchObject({ ok: true, data: { status: "pending" } });
    expect(answerTool("envoyer_ordre", { ordre: "choisir", crise: 3, option: 0 })).toMatchObject({ ok: true });
  });

  it("refuses a choice on a crisis that is not open", () => {
    expect(answerTool("envoyer_ordre", { ordre: "choisir", crise: 9, option: 0 })).toEqual({
      ok: false,
      error: "Aucune crise n°9 ouverte.",
    });
  });

  it("refuses an unknown tool", () => {
    expect(answerTool("ouvrir_le_sas", {})).toEqual({ ok: false, error: "Outil inconnu : ouvrir_le_sas" });
  });
});
