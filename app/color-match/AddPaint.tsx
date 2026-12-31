"use client";

import { useState } from "react";
import { MAX_NAME_LENGTH, type PaintInput } from "@/lib/color-match/shelf";
import { PhotoSampler, type Reading } from "./PhotoSampler";
import styles from "./color-match.module.css";

export function AddPaint({ canSave, onSave }: { canSave: boolean; onSave: (paint: PaintInput) => Promise<boolean> }) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (!reading || !trimmed) return;
    setBusy(true);
    setSaved("");
    const ok = await onSave({ ...reading, name: trimmed });
    setBusy(false);
    if (!ok) return;
    setSaved(`Saved ${trimmed}.`);
    setName("");
    setReading(null);
  }

  return (
    <section className={styles.panel} aria-labelledby="add-paint-heading">
      <h2 id="add-paint-heading">Add paints</h2>
      <ol className={styles.steps}>
        <li>Paint a matte dab of each color on a scrap primed with your white, and let it dry.</li>
        <li>Photograph the dabs with some bare primer showing, in even light and without flash.</li>
        <li>Tap the bare primer and confirm it, then tap a dab and confirm.</li>
        <li>Put &quot;black&quot; or &quot;white&quot; in the name of those paints. They then use a true black or white, whatever your lighting did.</li>
      </ol>
      <PhotoSampler needsWhite labels={["Paint dab"]} onReadings={([next]) => { setReading(next ?? null); setSaved(""); }} />
      {reading && (
        <form className={styles.saveRow} onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label htmlFor="paint-name">Paint name</label>
          <input id="paint-name" value={name} maxLength={MAX_NAME_LENGTH} placeholder="e.g. Ultramarine blue" autoComplete="off" onChange={(event) => setName(event.target.value)} />
          <button type="submit" className={styles.primary} disabled={!canSave || busy || !name.trim()}>{busy ? "Saving…" : "Save to shelf"}</button>
        </form>
      )}
      <p className={styles.status} role="status">{saved}</p>
    </section>
  );
}
