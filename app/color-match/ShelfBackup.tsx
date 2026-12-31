"use client";

import { Download, Upload } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { createBackup, MAX_BACKUP_BYTES, mergeBackup, parseBackup } from "@/lib/color-match/backup";
import type { Paint } from "@/lib/color-match/shelf";
import styles from "./color-match.module.css";

type Props = { shelf: Paint[]; onRestore: (next: Paint[]) => boolean };

export function ShelfBackup({ shelf, onRestore }: Props) {
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  function download() {
    const url = URL.createObjectURL(new Blob([createBackup(shelf)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `color-match-paints-${new Date().toLocaleDateString("en-CA")}.json`;
    link.click();
    // Give the browser a moment to start the download before releasing the file.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setMessage({ text: "Backup sent to your downloads. Keep a copy somewhere safe.", failed: false });
  }

  async function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fail = (text: string) => setMessage({ text, failed: true });
    if (file.size > MAX_BACKUP_BYTES) return fail("That file is too large to be a paint backup.");
    const paints = parseBackup(await file.text().catch(() => ""));
    if (!paints) return fail("That is not a readable Color Match backup.");
    const merged = mergeBackup(shelf, paints);
    if (!merged) return fail("Restoring would put more than 100 paints on the shelf. Remove some first.");
    if (merged.added && !onRestore(merged.shelf)) return fail("The restored paints could not be saved.");
    setMessage({ text: merged.added ? `Restored ${merged.added} ${merged.added === 1 ? "paint" : "paints"}.` : "Those paints are already on your shelf.", failed: false });
  }

  return (
    <div className={styles.backup}>
      <h3>Backup</h3>
      <div className={styles.pickers}>
        <button type="button" className={styles.picker} disabled={!shelf.length} onClick={download}><Download aria-hidden="true" />Back up</button>
        <label className={styles.picker}><Upload aria-hidden="true" />Restore<input type="file" accept="application/json,.json" onChange={restore} /></label>
      </div>
      {message && <p className={message.failed ? styles.error : styles.status} role={message.failed ? "alert" : "status"}>{message.text}</p>}
    </div>
  );
}
