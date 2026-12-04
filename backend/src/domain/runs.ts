import { z } from "zod";

export const runSchema = z.strictObject({
  outcome: z.enum(["won", "lost"]),
  score: z.number().int().min(0).max(10_000),
  day: z.number().int().min(1).max(10),
  objectivesDone: z.number().int().min(0).max(50),
  objectivesTotal: z.number().int().min(0).max(50),
  lossReason: z.enum(["water", "heat"]).nullable(),
});

export type Run = z.infer<typeof runSchema>;

export interface StoredRun extends Run {
  readonly id: number;
  readonly finishedAt: string;
}
