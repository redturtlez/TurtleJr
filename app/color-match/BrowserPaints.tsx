"use client";

import { useState } from "react";
import { mergeBackup } from "@/lib/color-match/backup";
import { parseShelf, SHELF_KEY, type Paint } from "@/lib/color-match/shelf";
import { useStored } from "./useStored";
import styles from "./color-match.module.css";

/** Offers to copy paints saved in this browser, before shelves moved to accounts, into the account. */
export function BrowserPaints({ shelf, onRestore }: { shelf: Paint[]; onRestore: (paints: Paint[]) => Promise<Paint[] | null> }) {
  const { value: local } = useStored(SHELF_KEY, parseShelf);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  const missing = local?.length ? (mergeBackup(shelf, local)?.added ?? local.length) : 0;
  if (!local || !missing || dismissed) return null;

  async function copy(paints: Paint[]) {
    setBusy(true);
    await onRestore(paints);
    setBusy(false);
  }

  return (
    <div className={`${styles.panel} ${styles.banner}`}>
      <p className={styles.hint}>This browser has {missing} {missing === 1 ? "paint" : "paints"} that {missing === 1 ? "is" : "are"} not in your account.</p>
      <div className={styles.pickers}>
        <button type="button" className={styles.picker} disabled={busy} onClick={() => void copy(local)}>{busy ? "Adding…" : "Add to my account"}</button>
        <button type="button" className={styles.picker} onClick={() => setDismissed(true)}>Not now</button>
      </div>
    </div>
  );
}
