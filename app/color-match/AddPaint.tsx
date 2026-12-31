"use client";

import { useState } from "react";
import type { Rgb } from "@/lib/color-match/color";
import { effectiveRgb } from "@/lib/color-match/mix";
import { guessKind, MAX_NAME_LENGTH, type PaintInput, type PaintKind } from "@/lib/color-match/shelf";
import { PaintFields } from "./PaintFields";
import { PhotoSampler, type Reading } from "./PhotoSampler";
import styles from "./color-match.module.css";

export function AddPaint({ canSave, onSave }: { canSave: boolean; onSave: (paint: PaintInput) => Promise<boolean> }) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [name, setName] = useState("");
  /** Null until chosen, so the type can follow the name. */
  const [chosenKind, setChosenKind] = useState<PaintKind | null>(null);
  const [strength, setStrength] = useState(100);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const kind = chosenKind ?? guessKind(name);

  async function store(paint: PaintInput): Promise<boolean> {
    setBusy(true);
    setSaved("");
    const ok = await onSave(paint);
    setBusy(false);
    if (ok) setSaved(`Saved ${paint.name}.`);
    return ok;
  }

  async function save() {
    if (!reading || !name.trim()) return;
    if (!(await store({ ...reading, name: name.trim(), kind, strength }))) return;
    setName("");
    setChosenKind(null);
    setStrength(100);
    setReading(null);
  }

  function addStandard(standard: "black" | "white") {
    const rgb: Rgb = effectiveRgb({ rgb: [0, 0, 0], kind: standard });
    void store({ name: standard === "black" ? "Black" : "White", kind: standard, strength: 100, rgb, raw: rgb, white: [237, 237, 237] });
  }

  return (
    <section className={styles.panel} aria-labelledby="add-paint-heading">
      <h2 id="add-paint-heading">Add paints</h2>
      <p className={styles.hint}>Black and white need no photo. Cameras read black as gray, so a standard color is used for it.</p>
      <div className={styles.pickers}>
        <button type="button" className={styles.picker} disabled={!canSave || busy} onClick={() => addStandard("black")}>Add black</button>
        <button type="button" className={styles.picker} disabled={!canSave || busy} onClick={() => addStandard("white")}>Add white</button>
      </div>
      <p className={styles.status} role="status">{saved}</p>
      <ol className={styles.steps}>
        <li>Paint a matte dab of each other color on a scrap primed with your white, and let it dry.</li>
        <li>Photograph the dabs with some bare primer showing, in even light and without flash.</li>
        <li>Tap the bare primer first, then a dab.</li>
      </ol>
      <PhotoSampler needsWhite labels={["Paint dab"]} onReadings={([next]) => { setReading(next ?? null); setSaved(""); }} />
      {reading && (
        <form className={styles.saveRow} onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label htmlFor="paint-name">Paint name</label>
          <input id="paint-name" value={name} maxLength={MAX_NAME_LENGTH} placeholder="e.g. Ultramarine blue" autoComplete="off" onChange={(event) => setName(event.target.value)} />
          <button type="submit" className={styles.primary} disabled={!canSave || busy || !name.trim()}>{busy ? "Saving…" : "Save to shelf"}</button>
          <PaintFields name="the new paint" kind={kind} strength={strength} onKind={setChosenKind} onStrength={setStrength} />
        </form>
      )}
    </section>
  );
}
