"use client";

import { useState } from "react";
import { toHex } from "@/lib/color-match/color";
import { effectiveRgb } from "@/lib/color-match/mix";
import { MAX_NAME_LENGTH, type Paint, type PaintPatch } from "@/lib/color-match/shelf";
import { PaintFields } from "./PaintFields";
import { ShelfBackup } from "./ShelfBackup";
import styles from "./color-match.module.css";

type Props = {
  shelf: Paint[] | null;
  onChange: (id: string, patch: PaintPatch) => void;
  onRemove: (id: string) => void;
  onRestore: (paints: Paint[]) => Promise<Paint[] | null>;
};

export function PaintShelf({ shelf, onChange, onRemove, onRestore }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <section className={styles.panel} aria-labelledby="shelf-heading">
      <h2 id="shelf-heading">Your paint shelf{shelf?.length ? ` (${shelf.length})` : ""}</h2>
      {shelf === null && <p className={styles.error} role="alert">Your shelf is unavailable right now, so saving is turned off.</p>}
      {shelf?.length === 0 && <p className={styles.note}>No paints yet. Add your first one from a photo.</p>}
      <ul className={styles.shelf}>
        {shelf?.map((paint) => (
          <li key={paint.id}>
            <span className={styles.swatch} style={{ background: toHex(effectiveRgb(paint)) }} aria-hidden="true" />
            <div>
              <input
                key={paint.name}
                defaultValue={paint.name}
                maxLength={MAX_NAME_LENGTH}
                aria-label={`Name of ${paint.name}`}
                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                onBlur={(event) => {
                  if (event.target.value.trim()) { if (event.target.value.trim() !== paint.name) onChange(paint.id, { name: event.target.value.trim() }); }
                  else event.target.value = paint.name;
                }}
              />
              <PaintFields name={paint.name} kind={paint.kind} strength={paint.strength} onKind={(kind) => onChange(paint.id, { kind })} onStrength={(strength) => onChange(paint.id, { strength })} />
            </div>
            {confirming === paint.id ? (
              <span className={styles.confirm}>
                <button type="button" className={styles.danger} onClick={() => { onRemove(paint.id); setConfirming(null); }}>Remove</button>
                <button type="button" onClick={() => setConfirming(null)}>Keep</button>
              </span>
            ) : (
              <button type="button" aria-label={`Remove ${paint.name}`} onClick={() => setConfirming(paint.id)}>×</button>
            )}
          </li>
        ))}
      </ul>
      {shelf && <ShelfBackup shelf={shelf} onRestore={onRestore} />}
      <p className={styles.note}>Saved to your account, so it is the same on your phone and computer. Reload to see changes made on another device.</p>
    </section>
  );
}
