/** Paint shelf backup files. Restoring only ever adds paints; it never removes or overwrites one. */
import { MAX_PAINTS, parseShelf, type Paint } from "./shelf.ts";

export const MAX_BACKUP_BYTES = 200 * 1024;
const FORMAT = "turtlejr-color-match";

export function createBackup(shelf: Paint[]): string {
  return JSON.stringify({ format: FORMAT, version: 1, paints: shelf }, null, 2);
}

/** Null when the text is not a readable backup. */
export function parseBackup(text: string): Paint[] | null {
  try {
    const data: unknown = JSON.parse(text);
    if (typeof data !== "object" || data === null || !("format" in data) || data.format !== FORMAT) return null;
    if (!("version" in data) || data.version !== 1 || !("paints" in data)) return null;
    return parseShelf(JSON.stringify(data.paints));
  } catch {
    return null;
  }
}

/** Adds the paints that are not already on the shelf. Null when they would not all fit. */
export function mergeBackup(shelf: Paint[], incoming: Paint[]): { shelf: Paint[]; added: number } | null {
  const merged = [...shelf];
  for (const paint of incoming) {
    const same = (other: Paint): boolean => other.name === paint.name && other.rgb.join() === paint.rgb.join();
    if (merged.some(same)) continue;
    // An id can collide when the same paint was renamed after the backup; keep both.
    let id = paint.id;
    while (merged.some((other) => other.id === id)) id = `${id}-restored`;
    merged.push({ ...paint, id });
  }
  return merged.length > MAX_PAINTS ? null : { shelf: merged, added: merged.length - shelf.length };
}
