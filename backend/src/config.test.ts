import { describe, expect, it } from "vitest";
import { readConfig } from "./config.js";

describe("readConfig", () => {
  it("leaves MIRA scripted and the origins closed by default", () => {
    expect(readConfig({})).toEqual({
      allowedOrigins: [],
      trustProxy: false,
      inference: null,
      questionsPerSession: 30,
      questionsPerAddress: 120,
      sessionsPerAddress: 20,
      dbPath: ":memory:",
      runsPerAddress: 30,
      clientErrorsPerAddress: 60,
    });
  });

  it("reads the model, the origins and the limits", () => {
    const config = readConfig({
      INFERENCE_URL: " http://inference.test/v1 ",
      INFERENCE_MODEL: "small-model",
      INFERENCE_API_KEY: " test-key ",
      INFERENCE_MAX_TOKENS: "80",
      INFERENCE_TIMEOUT_SECONDS: "5",
      ALLOWED_ORIGINS: "http://localhost:5173, ,https://game.test",
      TRUST_PROXY: "true",
      MIRA_QUESTIONS_PER_SESSION: "3",
      MIRA_QUESTIONS_PER_ADDRESS: "6",
      MIRA_SESSIONS_PER_ADDRESS: "2",
      DB_PATH: " /data/namib.db ",
      RUNS_PER_ADDRESS: "4",
      CLIENT_ERRORS_PER_ADDRESS: "7",
    });

    expect(config).toEqual({
      allowedOrigins: ["http://localhost:5173", "https://game.test"],
      trustProxy: true,
      inference: { url: "http://inference.test/v1", model: "small-model", apiKey: "test-key", maxTokens: 80, timeoutMs: 5000 },
      questionsPerSession: 3,
      questionsPerAddress: 6,
      sessionsPerAddress: 2,
      dbPath: "/data/namib.db",
      runsPerAddress: 4,
      clientErrorsPerAddress: 7,
    });
  });

  it("keeps the defaults for invalid numbers", () => {
    const config = readConfig({ INFERENCE_URL: "http://inference.test/v1", INFERENCE_MAX_TOKENS: "-1", MIRA_QUESTIONS_PER_SESSION: "1.5" });

    expect(config.inference).toMatchObject({ model: "", apiKey: "", maxTokens: 120, timeoutMs: 15000 });
    expect(config.questionsPerSession).toBe(30);
  });
});
