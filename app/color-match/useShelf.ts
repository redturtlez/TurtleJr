"use client";

import { useState } from "react";
import type { Paint, PaintInput, PaintPatch } from "@/lib/color-match/shelf";
import { addPaintAction, removePaintAction, restorePaintsAction, updatePaintAction, type ShelfResult } from "./paintActions";

/** The signed-in user's shelf. `shelf` is null when the database could not provide it. */
export function useShelf(initial: Paint[] | null) {
  const [shelf, setShelf] = useState(initial);
  const [saveError, setSaveError] = useState("");

  /** Resolves to the new shelf, or null when the change was not saved. */
  async function apply(action: () => Promise<ShelfResult>): Promise<Paint[] | null> {
    let result: ShelfResult;
    try {
      result = await action();
    } catch {
      result = { ok: false, message: "Could not reach the server. Check your connection and try again." };
    }
    if (!result.ok) {
      setSaveError(result.message);
      return null;
    }
    setSaveError("");
    setShelf(result.shelf);
    return result.shelf;
  }

  return {
    shelf,
    saveError,
    add: async (paint: PaintInput) => !!(await apply(() => addPaintAction(paint))),
    change: (id: string, patch: PaintPatch) => void apply(() => updatePaintAction(id, patch)),
    remove: (id: string) => void apply(() => removePaintAction(id)),
    restore: (paints: Paint[]) => apply(() => restorePaintsAction(paints)),
  };
}
