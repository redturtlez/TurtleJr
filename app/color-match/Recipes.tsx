"use client";

import { useMemo } from "react";
import { toHex, type Rgb } from "@/lib/color-match/color";
import { closeness, findRecipes, helpfulAddition, type Part } from "@/lib/color-match/mix";
import type { Paint } from "@/lib/color-match/shelf";
import styles from "./color-match.module.css";

type Props = { shelf: Paint[] | null | undefined; target: Rgb | null; onAddPaints: () => void; onMixed: (parts: Part[]) => void };

export function Recipes({ shelf, target, onAddPaints, onMixed }: Props) {
  const recipes = useMemo(() => (shelf?.length && target ? findRecipes(shelf, target) : []), [shelf, target]);
  const best = recipes[0];
  const addition = useMemo(() => (shelf && target && best && !closeness(best.difference).reachable ? helpfulAddition(shelf, target, best.difference) : null), [shelf, target, best]);

  return (
    <section id="recipes" className={`${styles.panel} ${styles.anchor}`} aria-labelledby="recipes-heading" aria-live="polite">
      <h2 id="recipes-heading">Recipes</h2>
      {shelf === null && <p className={styles.error}>Your saved shelf could not be read, so recipes are unavailable.</p>}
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
                      <span className={styles.dot} style={{ background: toHex(shelf.find((paint) => paint.id === part.id)?.rgb ?? recipe.rgb) }} aria-hidden="true" />
                      <strong>{part.dabs} {part.dabs === 1 ? "dab" : "dabs"}</strong> {part.name}
                    </li>
                  ))}
                </ul>
                <button type="button" className={styles.mixed} onClick={() => onMixed(recipe.parts)}>I mixed this, check it</button>
              </li>
            ))}
          </ol>
          <p className={styles.note}>Predictions are estimates, since paint strength varies. Mix a small test dab, let it dry and compare. Use equal-sized dabs.</p>
        </>
      )}
    </section>
  );
}
