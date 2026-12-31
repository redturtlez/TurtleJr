"use client";

import { useMemo } from "react";
import { toHex, type Rgb } from "@/lib/color-match/color";
import { closeness, effectiveRgb, findRecipes, formatDabs, helpfulAddition, isBlack, type Part } from "@/lib/color-match/mix";
import type { Paint } from "@/lib/color-match/shelf";
import styles from "./color-match.module.css";

type Props = { shelf: Paint[] | null; target: Rgb | null; onAddPaints: () => void; onMixed: (parts: Part[]) => void };

function dotColor(shelf: Paint[], id: string, fallback: Rgb): string {
  const paint = shelf.find((item) => item.id === id);
  return toHex(paint ? effectiveRgb(paint) : fallback);
}

export function Recipes({ shelf, target, onAddPaints, onMixed }: Props) {
  const recipes = useMemo(() => (shelf?.length && target ? findRecipes(shelf, target) : []), [shelf, target]);
  const best = recipes[0];
  const addition = useMemo(() => (shelf && target && best && !closeness(best.difference).reachable ? helpfulAddition(shelf, target, best.difference) : null), [shelf, target, best]);

  return (
    <section id="recipes" className={`${styles.panel} ${styles.anchor}`} aria-labelledby="recipes-heading" aria-live="polite">
      <h2 id="recipes-heading">Recipes</h2>
      {shelf === null && <p className={styles.error}>Your shelf is unavailable, so there are no recipes yet.</p>}
      {shelf?.length === 0 && (
        <>
          <p className={styles.note}>Add the paints you own first.</p>
          <button type="button" className={styles.addPaints} onClick={onAddPaints}>Add paints</button>
        </>
      )}
      {!!shelf?.length && !target && <p className={styles.note}>Tap a color to see how to mix it from your {shelf.length === 1 ? "paint" : `${shelf.length} paints`}.</p>}

      {best && target && shelf && (
        <>
          {!closeness(best.difference).reachable && <p className={styles.warnings}>Your paints can&apos;t reach this color. These are the closest. {addition ? `Adding ${addition} to your shelf would get much closer.` : "Adding a paint closer to this color would help."}</p>}
          <ol className={styles.recipes}>
            {recipes.map((recipe, index) => (
              <li key={recipe.parts.map((part) => part.id).join()}>
                <div className={styles.compare}>
                  <figure><span style={{ background: toHex(target) }} /><figcaption>Target</figcaption></figure>
                  <figure><span style={{ background: toHex(recipe.rgb) }} /><figcaption>Predicted</figcaption></figure>
                </div>
                <p className={styles.verdict}>{index === 0 ? "Best: " : "Option: "}{closeness(recipe.difference).label}</p>
                <ul>
                  {recipe.parts.map((part) => (
                    <li key={part.id}>
                      <span className={styles.dot} style={{ background: dotColor(shelf, part.id, recipe.rgb) }} aria-hidden="true" />
                      <strong>{formatDabs(part.dabs)}</strong> {part.name}
                    </li>
                  ))}
                </ul>
                {recipe.parts.some(isBlack) && <p className={styles.note}>Black is very strong. Add it last and a little at a time, starting with less than shown.</p>}
                <button type="button" className={styles.mixed} onClick={() => onMixed(recipe.parts)}>I mixed this, check it</button>
              </li>
            ))}
          </ol>
          <p className={styles.note}>Predictions are estimates, since paint strength varies. Mix a small test dab, let it dry and compare. Use equal-sized dabs. A touch is what you can lift on a toothpick tip, about a quarter of a dab.</p>
        </>
      )}
    </section>
  );
}
