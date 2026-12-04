import { z } from "zod";

export const clientErrorSchema = z.strictObject({
  kind: z.enum(["error", "unhandledrejection"]),
  message: z.string().min(1).max(500),
  page: z.string().max(200),
  source: z.string().max(300).optional(),
  line: z.number().int().min(0).optional(),
  column: z.number().int().min(0).optional(),
  stack: z.string().max(2000).optional(),
});

export type ClientError = z.infer<typeof clientErrorSchema>;
