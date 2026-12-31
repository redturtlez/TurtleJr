"use client";

import { useState } from "react";
import { parseSession, SESSION_KEY } from "@/lib/color-match/session";
import type { Paint } from "@/lib/color-match/shelf";
import { PhotoSampler, type Reading } from "./PhotoSampler";
import { CheckMix } from "./CheckMix";
import { Recipes } from "./Recipes";
import { jumpTo } from "./jumpTo";
import { useStored } from "./useStored";
import styles from "./color-match.module.css";

type Source = "photo" | "digital";

export function MatchColor({ userId, shelf, onAddPaints }: { userId: string; shelf: Paint[] | null; onAddPaints: () => void }) {
  const [source, setSource] = useState<Source>("photo");
  const [target, setTarget] = useState<Reading | null>(null);

  const { value: session, saveError, update } = useStored(`${SESSION_KEY}.${userId}`, parseSession);

  function changeSource(next: Source) {
    setSource(next);
    setTarget(null);
  }

  const checking = session && shelf?.length ? session : null;

  return (
    <>
    {saveError && <p className={styles.error} role="alert">{saveError}</p>}
    {checking && shelf && <CheckMix shelf={shelf} session={checking} onChange={(next) => update(() => next)} />}
    {/* Hidden, not removed, so the target photo is still there on return. */}
    <div className={styles.workspace} hidden={!!checking}>
      <section className={styles.panel} aria-labelledby="target-heading">
        <h2 id="target-heading">Pick the color to match</h2>
        <div className={styles.modes} role="group" aria-label="Where the color comes from">
          <button type="button" aria-pressed={source === "photo"} onClick={() => changeSource("photo")}>Photo of the card</button>
          <button type="button" aria-pressed={source === "digital"} onClick={() => changeSource("digital")}>Scan or digital image</button>
        </div>
        <p className={styles.hint}>{source === "photo" ? "Include some bare white primer (on the card or a scrap beside it). Tap the primer right next to the color, so both are in the same light, then tap the color." : "Choose the image and tap the color you want."}</p>
        <PhotoSampler key={source} needsWhite={source === "photo"} labels={["Color to match"]} onReadings={([next]) => setTarget(next ?? null)} />
        {target && <button type="button" className={styles.jump} onClick={() => jumpTo("recipes")}>See recipes ↓</button>}
      </section>
      <Recipes shelf={shelf} target={target?.rgb ?? null} onAddPaints={onAddPaints} onMixed={(mixed) => { if (target) update(() => ({ target: target.rgb, digital: source === "digital", mixed })); }} />
    </div>
    </>
  );
}
