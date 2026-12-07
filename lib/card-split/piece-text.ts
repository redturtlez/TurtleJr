/** Per-card text changes for the "Every card" look. A blank field keeps the card's own text. */
export type PieceText = Record<string, string>;

/** Only the filled-in changes to fields this card type has, in the fields' order. */
export function activeText(text: PieceText | undefined, keys: readonly string[]): PieceText {
  const active: PieceText = {};
  for (const key of keys) {
    const value = text?.[key];
    if (value?.trim()) active[key] = value;
  }
  return active;
}

/** Equal for pieces that look the same, so each distinct card frame is drawn only once. "{}" means unchanged. */
export const textKey = (text: PieceText | undefined, keys: readonly string[]): string => JSON.stringify(activeText(text, keys));
