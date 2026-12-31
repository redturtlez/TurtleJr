"use client";

import { useState } from "react";
import { toHex } from "@/lib/color-match/color";
import { MAX_NAME_LENGTH, type Paint } from "@/lib/color-match/shelf";
import { ShelfBackup } from "./ShelfBackup";
import styles from "./color-match.module.css";

type Props = {
  shelf: Paint[] | null | undefined;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  onRestore: (next: Paint[]) => boolean;
};

export function PaintShelf({ shelf, onRename, onRemove, onRestore }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <section className={styles.panel} aria-labelledby="shelf-heading">
      <h2 id="shelf-heading">Your paint shelf{shelf?.length ? ` (${shelf.length})` : ""}</h2>
      {shelf === undefined && <p className={styles.note}>Loading…</p>}
      {shelf === null && <p className={styles.error} role="alert">Your saved shelf could not be read. It has been left untouched, and saving is turned off.</p>}
      {shelf?.length === 0 && <p className={styles.note}>No paints yet. Add your first one from a photo.</p>}
      <ul className={styles.shelf}>
        {shelf?.map((paint) => (
          <li key={paint.id}>
            <span className={styles.swatch} style={{ background: toHex(paint.rgb) }} aria-hidden="true" />
            <div>
              <input
                key={paint.name}
                defaultValue={paint.name}
                maxLength={MAX_NAME_LENGTH}
                aria-label={`Name of ${paint.name}`}
                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                onBlur={(event) => {
                  if (event.target.value.trim()) onRename(paint.id, event.target.value);
                  else event.target.value = paint.name;
                }}
              />
              <small>{toHex(paint.rgb)}</small>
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
      <p className={styles.note}>Paints are saved only in this browser, which can clear them. Back up after adding paints.</p>
    </section>
  );
}
