/** The saved paint shelf: validation and pure updates. Persistence lives in the UI hook. */
import { z } from "zod";

export const SHELF_KEY = "turtlejr.color-match.shelf.v1";
export const MAX_PAINTS = 100;
export const MAX_NAME_LENGTH = 40;

const channel = z.number().int().min(0).max(255);
const rgb = z.tuple([channel, channel, channel]);

const paintSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  /** White-corrected color, plus the readings it came from. */
  rgb,
  raw: rgb,
  white: rgb,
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

export function addPaint(shelf: Paint[], paint: Paint): Paint[] {
  return shelfSchema.parse([...shelf, paint]);
}

export function renamePaint(shelf: Paint[], id: string, name: string): Paint[] {
  const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
  return trimmed ? shelf.map((paint) => (paint.id === id ? { ...paint, name: trimmed } : paint)) : shelf;
}

export function removePaint(shelf: Paint[], id: string): Paint[] {
  return shelf.filter((paint) => paint.id !== id);
}
