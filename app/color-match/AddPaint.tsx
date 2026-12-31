"use client";

import { useState } from "react";
import { MAX_NAME_LENGTH } from "@/lib/color-match/shelf";
import { PhotoSampler, type Reading } from "./PhotoSampler";
import styles from "./color-match.module.css";

export function AddPaint({ canSave, onSave }: { canSave: boolean; onSave: (paint: Reading & { name: string }) => boolean }) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState("");

  function save() {
    if (!reading || !name.trim() || !onSave({ ...reading, name: name.trim() })) return;
    setSaved(`Saved ${name.trim()}. Tap the next dab.`);
    setName("");
    setReading(null);
  }

  return (
    <section className={styles.panel} aria-labelledby="add-paint-heading">
      <h2 id="add-paint-heading">Add paints from a photo</h2>
      <ol className={styles.steps}>
        <li>Paint a matte dab of each color on a scrap primed with your white, and let it dry.</li>
        <li>Photograph the dabs with some bare primer showing, in even light and without flash.</li>
        <li>Tap the bare primer first, then each dab.</li>
      </ol>
      <PhotoSampler needsWhite labels={["Paint dab"]} onReadings={([next]) => { setReading(next ?? null); setSaved(""); }} />
      {reading && (
        <form className={styles.saveRow} onSubmit={(event) => { event.preventDefault(); save(); }}>
          <label htmlFor="paint-name">Paint name</label>
          <input id="paint-name" value={name} maxLength={MAX_NAME_LENGTH} placeholder="e.g. Ultramarine blue" autoComplete="off" onChange={(event) => setName(event.target.value)} />
          <button type="submit" className={styles.primary} disabled={!canSave || !name.trim()}>Save to shelf</button>
        </form>
      )}
      <p className={styles.status} role="status">{saved}</p>
    </section>
  );
}
