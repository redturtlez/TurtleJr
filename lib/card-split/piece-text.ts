/** Per-card changes for the "Every card" look. A blank field keeps the card's own text. */
export type PieceText = Record<string, string>;
/** A field's value when it is hidden on one card: a zero-width space, which draws nothing but is not "blank". */
export const HIDDEN_TEXT = "\u200B";
/** Set when a card keeps only its border, with the picture filling the rest. */
export const BARE_KEY = "bare";

/** Only the filled-in changes to fields this card type has, in the fields' order. */
export function activeText(text: PieceText | undefined, keys: readonly string[]): PieceText {
  // A border-only card has no text, so anything typed for it makes no difference.
  if (text?.[BARE_KEY]) return { [BARE_KEY]: "1" };
  const active: PieceText = {};
  for (const key of keys) {
    const value = text?.[key];
    if (value?.trim()) active[key] = value;
  }
  return active;
}

/** Equal for pieces that look the same, so each distinct card frame is drawn only once. "{}" means unchanged. */
export const textKey = (text: PieceText | undefined, keys: readonly string[]): string => JSON.stringify(activeText(text, keys));
