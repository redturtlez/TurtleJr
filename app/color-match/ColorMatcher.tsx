"use client";

import { useEffect, useState } from "react";
import { SHELF_KEY, type Paint } from "@/lib/color-match/shelf";
import { AddPaint } from "./AddPaint";
import { MatchColor } from "./MatchColor";
import { PaintShelf } from "./PaintShelf";
import { useShelf } from "./useShelf";
import styles from "./color-match.module.css";

type Tab = "match" | "paints";

export function ColorMatcher({ userId, initialShelf, problem }: { userId: string; initialShelf: Paint[] | null; problem: string }) {
  const { shelf, saveError, add, rename, remove, restore } = useShelf(initialShelf);
  const [tab, setTab] = useState<Tab>("match");

  // Shelves live only in the account now. Clear any left in this browser from before sign-in was added.
  useEffect(() => {
    try { window.localStorage.removeItem(SHELF_KEY); } catch { /* Storage is blocked, so nothing is kept there. */ }
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Color Match</p>
        <h1>Mix the color you see</h1>
        <p>Tap a color and get a dab recipe from the paints you own. Your paint shelf is saved to your account; photos stay on your device.</p>
      </header>
      <div className={styles.tabs} role="group" aria-label="Section">
        <button type="button" aria-pressed={tab === "match"} onClick={() => setTab("match")}>Match a color</button>
        <button type="button" aria-pressed={tab === "paints"} onClick={() => setTab("paints")}>My paints{shelf?.length ? ` (${shelf.length})` : ""}</button>
      </div>
      {(problem || saveError) && <p className={`${styles.error} ${styles.banner}`} role="alert">{problem || saveError}</p>}
      {/* Both stay mounted so switching tabs keeps the photo you loaded. */}
      <div hidden={tab !== "match"}>
        <MatchColor userId={userId} shelf={shelf} onAddPaints={() => setTab("paints")} />
      </div>
      <div hidden={tab !== "paints"}>
        <div className={styles.workspace}>
          <AddPaint canSave={!!shelf} onSave={add} />
          <PaintShelf shelf={shelf} onRename={rename} onRemove={remove} onRestore={restore} />
        </div>
      </div>
    </div>
  );
}
