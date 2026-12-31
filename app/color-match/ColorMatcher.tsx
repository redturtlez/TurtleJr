"use client";

import { useState } from "react";
import { addPaint, removePaint, renamePaint } from "@/lib/color-match/shelf";
import { AddPaint } from "./AddPaint";
import { MatchColor } from "./MatchColor";
import { PaintShelf } from "./PaintShelf";
import { useShelf } from "./useShelf";
import styles from "./color-match.module.css";

type Tab = "match" | "paints";

export function ColorMatcher() {
  const { shelf, saveError, update } = useShelf();
  const [tab, setTab] = useState<Tab>("match");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Color Match</p>
        <h1>Mix the color you see</h1>
        <p>Tap a color and get a dab recipe from the paints you own. Photos stay on your device.</p>
      </header>
      <div className={styles.tabs} role="group" aria-label="Section">
        <button type="button" aria-pressed={tab === "match"} onClick={() => setTab("match")}>Match a color</button>
        <button type="button" aria-pressed={tab === "paints"} onClick={() => setTab("paints")}>My paints{shelf?.length ? ` (${shelf.length})` : ""}</button>
      </div>
      {saveError && <p className={styles.error} role="alert">{saveError}</p>}
      {/* Both stay mounted so switching tabs keeps the photo you loaded. */}
      <div hidden={tab !== "match"}>
        <MatchColor shelf={shelf} onAddPaints={() => setTab("paints")} />
      </div>
      <div hidden={tab !== "paints"}>
        <div className={styles.workspace}>
          <AddPaint canSave={Array.isArray(shelf)} onSave={(paint) => update((current) => addPaint(current, { ...paint, id: newId() }))} />
          <PaintShelf shelf={shelf} onRename={(id, name) => update((current) => renamePaint(current, id, name))} onRemove={(id) => update((current) => removePaint(current, id))} onRestore={(next) => update(() => next)} />
        </div>
      </div>
    </div>
  );
}

// crypto.randomUUID is missing on plain-HTTP network addresses, such as a phone visiting a dev server.
function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
