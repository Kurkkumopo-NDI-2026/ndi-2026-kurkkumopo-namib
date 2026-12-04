import { describe, expect, it, vi } from "vitest";
import { SNAPSHOT } from "../testing/snapshot.js";
import { MiraGateway } from "./gateway.js";
import type { Inference, InferenceResult } from "./inference.js";
import { Quota } from "./quota.js";
import { Sessions } from "./sessions.js";

const BODY = { question: "Il reste de l'eau ?", snapshot: SNAPSHOT };
const HOUR = 60 * 60 * 1000;

function gateway(result: InferenceResult | null, limits = { openings: 5, perSession: 5, perAddress: 5 }) {
  let draw = 0;
  const clock = () => 0;
  const inference = result === null ? null : vi.fn<Inference>().mockResolvedValue(result);
  const onFailure = vi.fn();
  const mira = new MiraGateway({
    sessions: new Sessions((size) => new Uint8Array(size).fill(draw++), clock),
    openings: new Quota(limits.openings, HOUR),
    perSession: new Quota(limits.perSession, HOUR),
    perAddress: new Quota(limits.perAddress, HOUR),
    inference,
    clock,
    onFailure,
  });
  return { mira, inference, onFailure };
}

const ANSWER: InferenceResult = { ok: true, completion: { text: "9 litres.", toolCall: null } };

describe("MiraGateway", () => {
  it("answers from the model, offering it the actions in the OpenAI format", async () => {
    const { mira, inference } = gateway(ANSWER);
    const token = mira.openSession("10.0.0.1")!;

    await expect(mira.ask(token, "10.0.0.1", BODY)).resolves.toEqual({ kind: "answer", text: "9 litres." });
    const request = inference!.mock.calls[0][0];
    expect(request.messages.at(-1)).toEqual({ role: "user", content: BODY.question });
    expect(request.tools.map((tool) => tool.function.name)).toEqual(["envoyer_ordre", "basculer_veille", "projeter"]);
  });

  it("offers no tool when the model concludes on a projection the game computed", async () => {
    const { mira, inference } = gateway(ANSWER);
    const token = mira.openSession("10.0.0.1")!;
    await mira.ask(token, "10.0.0.1", { ...BODY, projection: "ENERGIE CE SOIR 4.1 KWH AU LIEU DE 2.7." });
    const request = inference!.mock.calls[0][0];
    expect(request.tools).toEqual([]);
    expect(request.messages.at(-1)?.content).toContain("ENERGIE CE SOIR 4.1 KWH AU LIEU DE 2.7.");
  });

  it("falls back at once when no model is configured", async () => {
    const { mira } = gateway(null);
    await expect(mira.ask("any", "10.0.0.1", BODY)).resolves.toEqual({ kind: "fallback", reason: "disabled" });
  });

  it("refuses an unknown session", async () => {
    const { mira, inference } = gateway(ANSWER);
    await expect(mira.ask("forged", "10.0.0.1", BODY)).resolves.toEqual({ kind: "fallback", reason: "session" });
    expect(inference).not.toHaveBeenCalled();
  });

  it("refuses an invalid body", async () => {
    const { mira } = gateway(ANSWER);
    const token = mira.openSession("10.0.0.1")!;
    await expect(mira.ask(token, "10.0.0.1", { question: "" })).resolves.toEqual({
      kind: "fallback",
      reason: "invalid_request",
    });
  });

  it("limits the sessions an address opens", () => {
    const { mira } = gateway(ANSWER, { openings: 1, perSession: 5, perAddress: 5 });
    expect(mira.openSession("10.0.0.1")).not.toBeNull();
    expect(mira.openSession("10.0.0.1")).toBeNull();
    expect(mira.openSession("10.0.0.2")).not.toBeNull();
  });

  it("limits the questions per session", async () => {
    const { mira } = gateway(ANSWER, { openings: 5, perSession: 1, perAddress: 5 });
    const token = mira.openSession("10.0.0.1")!;
    await mira.ask(token, "10.0.0.1", BODY);
    await expect(mira.ask(token, "10.0.0.1", BODY)).resolves.toEqual({ kind: "fallback", reason: "quota" });
  });

  it("limits the questions per address, across sessions", async () => {
    const { mira } = gateway(ANSWER, { openings: 5, perSession: 5, perAddress: 1 });
    await mira.ask(mira.openSession("10.0.0.1")!, "10.0.0.1", BODY);
    const other = mira.openSession("10.0.0.1")!;
    await expect(mira.ask(other, "10.0.0.1", BODY)).resolves.toEqual({ kind: "fallback", reason: "quota" });
  });

  it("falls back on a failure of the model and tells the operator why", async () => {
    const { mira, onFailure } = gateway({ ok: false, failure: "timeout", detail: "aborted" });
    const token = mira.openSession("10.0.0.1")!;
    await expect(mira.ask(token, "10.0.0.1", BODY)).resolves.toEqual({ kind: "fallback", reason: "upstream" });
    expect(onFailure).toHaveBeenCalledWith("timeout: aborted");
  });
});
