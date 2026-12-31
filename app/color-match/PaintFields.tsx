"use client";

import { PAINT_KINDS, STRENGTHS, type PaintKind } from "@/lib/color-match/shelf";
import styles from "./color-match.module.css";

const KIND_LABELS: Record<PaintKind, string> = { pigment: "Color", black: "Black", white: "White" };

type Props = { name: string; kind: PaintKind; strength: number; onKind: (kind: PaintKind) => void; onStrength: (strength: number) => void };

/** The type and strength of one paint. `name` identifies it to screen readers. */
export function PaintFields({ name, kind, strength, onKind, onStrength }: Props) {
  return (
    <span className={styles.fields}>
      <select aria-label={`Type of ${name}`} value={kind} onChange={(event) => onKind(PAINT_KINDS.find((item) => item === event.target.value) ?? "pigment")}>
        {PAINT_KINDS.map((item) => <option key={item} value={item}>{KIND_LABELS[item]}</option>)}
      </select>
      <select aria-label={`Strength of ${name}`} value={strength} onChange={(event) => onStrength(Number(event.target.value))}>
        {STRENGTHS.map((item) => <option key={item.value} value={item.value}>{item.label} strength</option>)}
      </select>
    </span>
  );
}
