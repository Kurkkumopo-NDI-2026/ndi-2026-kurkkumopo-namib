import type { FunctionTool } from "./tools.js";

/** A message of the OpenAI `chat/completions` surface: the rules, the player, and MIRA's earlier answers. */
export interface ChatMessage {
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
}

export interface CompletionRequest {
  readonly messages: readonly ChatMessage[];
  readonly tools: readonly FunctionTool[];
}

/** The first choice of the model: some text, a call to a tool, both or neither. */
export interface Completion {
  readonly text: string | null;
  readonly toolCall: { readonly name: string; readonly arguments: string } | null;
}

/** Why the model gave nothing usable: no answer in time, unreachable, refusal, or a reply of an unknown shape. */
export type InferenceFailure = "timeout" | "unavailable" | "rejected" | "malformed";

export type InferenceResult =
  | { readonly ok: true; readonly completion: Completion }
  | { readonly ok: false; readonly failure: InferenceFailure; readonly detail: string };

/** The port to the model. Never rejects: a failure is a result. */
export type Inference = (request: CompletionRequest) => Promise<InferenceResult>;
