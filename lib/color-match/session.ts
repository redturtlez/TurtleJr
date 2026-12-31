/** The mix being checked, saved so it survives the phone closing the page while paint dries. */
import { z } from "zod";

export const SESSION_KEY = "turtlejr.color-match.check.v1";

const channel = z.number().int().min(0).max(255);

const sessionSchema = z.object({
  target: z.tuple([channel, channel, channel]),
  /** Digital targets are not on the card, so they are not re-read from the check photo. */
  digital: z.boolean(),
  mixed: z.array(z.object({ id: z.string(), name: z.string(), dabs: z.number().positive().multipleOf(0.125) })).min(1),
});

export type CheckSession = z.infer<typeof sessionSchema>;

export function parseSession(stored: string | null): CheckSession | null {
  if (stored === null) return null;
  try {
    const result = sessionSchema.safeParse(JSON.parse(stored));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
