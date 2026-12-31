"use client";

import { parseShelf, SHELF_KEY, type Paint } from "@/lib/color-match/shelf";
import { useStored } from "./useStored";

/**
 * The paint shelf saved in this browser. `shelf` is undefined until the page has
 * loaded, and null when saved data exists but cannot be read.
 */
export function useShelf() {
  const { value, saveError, update } = useStored(SHELF_KEY, parseShelf);
  // Unreadable saved data is left alone rather than overwritten.
  const change = (edit: (current: Paint[]) => Paint[]): boolean => value !== null && update((current) => {
    if (!current) throw new Error("Saved shelf cannot be read");
    return edit(current);
  });
  return { shelf: value, saveError, update: change };
}
