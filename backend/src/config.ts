import type { UpstreamConfig } from "./adapters/inference.js";

/** Settings of the backend, all from environment variables. */
export interface Config {
  /** Origins of the game allowed to call MIRA and to open the link. Empty: same origin only. */
  readonly allowedOrigins: readonly string[];
  /** Read the address of the player from `X-Forwarded-For`, set by the reverse proxy in front. */
  readonly trustProxy: boolean;
  /** The model behind MIRA, or null when INFERENCE_URL is unset: MIRA then stays scripted. */
  readonly inference: UpstreamConfig | null;
  /** Questions to MIRA per session, then per address, in an hour. */
  readonly questionsPerSession: number;
  readonly questionsPerAddress: number;
  /** Sessions an address may open in an hour. */
  readonly sessionsPerAddress: number;
  readonly dbPath: string;
  readonly runsPerAddress: number;
  readonly clientErrorsPerAddress: number;
}

type Env = Readonly<Record<string, string | undefined>>;

function text(env: Env, name: string): string {
  return env[name]?.trim() ?? "";
}

/** A whole number above zero, or the default when unset or invalid. */
function count(env: Env, name: string, fallback: number): number {
  const value = Number(text(env, name));
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function readConfig(env: Env): Config {
  const url = text(env, "INFERENCE_URL");
  return {
    allowedOrigins: text(env, "ALLOWED_ORIGINS")
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ""),
    trustProxy: text(env, "TRUST_PROXY") === "true",
    inference:
      url === ""
        ? null
        : {
            url,
            model: text(env, "INFERENCE_MODEL"),
            apiKey: text(env, "INFERENCE_API_KEY"),
            maxTokens: count(env, "INFERENCE_MAX_TOKENS", 120),
            timeoutMs: count(env, "INFERENCE_TIMEOUT_SECONDS", 15) * 1000,
          },
    questionsPerSession: count(env, "MIRA_QUESTIONS_PER_SESSION", 30),
    questionsPerAddress: count(env, "MIRA_QUESTIONS_PER_ADDRESS", 120),
    sessionsPerAddress: count(env, "MIRA_SESSIONS_PER_ADDRESS", 20),
    dbPath: text(env, "DB_PATH") || ":memory:",
    runsPerAddress: count(env, "RUNS_PER_ADDRESS", 30),
    clientErrorsPerAddress: count(env, "CLIENT_ERRORS_PER_ADDRESS", 60),
  };
}
