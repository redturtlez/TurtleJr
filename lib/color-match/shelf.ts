/** What a saved paint is. Signed-in shelves live in the database; older ones may still be in the browser. */
import { z } from "zod";

export const SHELF_KEY = "turtlejr.color-match.shelf.v1";
export const MAX_PAINTS = 100;
export const MAX_NAME_LENGTH = 40;

const channel = z.number().int().min(0).max(255);
const rgb = z.tuple([channel, channel, channel]);

export const PAINT_KINDS = ["pigment", "black", "white"] as const;
export type PaintKind = (typeof PAINT_KINDS)[number];

/** Strength relative to an ordinary paint of that color, in percent. */
export const STRENGTHS = [
  { value: 50, label: "Weak" },
  { value: 100, label: "Normal" },
  { value: 200, label: "Strong" },
  { value: 400, label: "Very strong" },
] as const;

export const paintSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  /** White-corrected color, plus the readings it came from. */
  rgb,
  raw: rgb,
  white: rgb,
  /** Black and white paints use a standard color, because cameras read them poorly. */
  kind: z.enum(PAINT_KINDS).default("pigment"),
  strength: z.number().int().min(25).max(800).default(100),
});

const shelfSchema = z.array(paintSchema).max(MAX_PAINTS);

export type Paint = z.infer<typeof paintSchema>;

/** Returns null when saved data exists but cannot be read, so it is never silently overwritten. */
export function parseShelf(stored: string | null): Paint[] | null {
  if (stored === null) return [];
  try {
    const result = shelfSchema.safeParse(JSON.parse(stored));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** A first guess at a new paint's kind, from what it was called. */
export function guessKind(name: string): PaintKind {
  if (/\bblack\b/i.test(name)) return "black";
  return /\bwhite\b/i.test(name) ? "white" : "pigment";
}

export const paintInputSchema = paintSchema.omit({ id: true });
export type PaintInput = z.input<typeof paintInputSchema>;

/** Changes to a saved paint. No defaults, so an omitted field is left as it was. */
export const paintPatchSchema = z.object({
  name: paintSchema.shape.name.optional(),
  kind: z.enum(PAINT_KINDS).optional(),
  strength: z.number().int().min(25).max(800).optional(),
});
export type PaintPatch = z.infer<typeof paintPatchSchema>;
