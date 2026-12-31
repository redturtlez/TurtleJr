"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toHex, type Rgb } from "@/lib/color-match/color";
import { addToMix, adviseMix, describeDifference } from "@/lib/color-match/correct";
import { closeness, effectiveRgb, formatDabs, isBlack, type Part } from "@/lib/color-match/mix";
import type { CheckSession } from "@/lib/color-match/session";
import type { Paint } from "@/lib/color-match/shelf";
import { PhotoSampler, type Reading } from "./PhotoSampler";
import { jumpTo } from "./jumpTo";
import styles from "./color-match.module.css";

type Props = { shelf: Paint[]; session: CheckSession; onChange: (next: CheckSession | null) => void };

function Parts({ parts, shelf, verb = "" }: { parts: Part[]; shelf: Paint[]; verb?: string }) {
  return (
    <ul className={styles.parts}>
      {parts.map((part) => {
        const paint = shelf.find((item) => item.id === part.id);
        return (
          <li key={part.id}>
            <span className={styles.dot} style={paint ? { background: toHex(effectiveRgb(paint)) } : undefined} aria-hidden="true" />
            <strong>{verb}{formatDabs(part.dabs)}</strong> {paint?.name ?? part.name}
          </li>
        );
      })}
    </ul>
  );
}

function Compare({ left, right, labels }: { left: Rgb; right: Rgb; labels: [string, string] }) {
  return (
    <div className={styles.compare}>
      <figure><span style={{ background: toHex(left) }} /><figcaption>{labels[0]}</figcaption></figure>
      <figure><span style={{ background: toHex(right) }} /><figcaption>{labels[1]}</figcaption></figure>
    </div>
  );
}

export function CheckMix({ shelf, session, onChange }: Props) {
  const [round, setRound] = useState(0);
  const [readings, setReadings] = useState<(Reading | null)[]>([]);
  const top = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers return a promise from scrollIntoView, which an effect must not return.
  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, []);

  const card = session.digital ? null : readings[0];
  const dab = readings[session.digital ? 0 : 1];
  const target = card?.rgb ?? session.target;
  const advice = useMemo(() => (dab ? adviseMix(shelf, session.mixed, target, dab.rgb) : null), [shelf, session.mixed, target, dab]);
  const words = dab ? describeDifference(dab.rgb, target) : [];

  /** Records the new batch and clears the photo, ready for the next test dab. */
  function next(mixed: Part[]) {
    onChange({ ...session, target, mixed });
    setReadings([]);
    setRound((value) => value + 1);
    top.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className={styles.workspace} ref={top}>
      <section className={styles.panel} aria-labelledby="check-heading">
        <h2 id="check-heading">Check your mix</h2>
        <p className={styles.hint}>In your batch so far:</p>
        <Parts parts={session.mixed} shelf={shelf} />
        <ol className={styles.steps}>
          <li>Paint a test dab on a white-primed scrap and let it dry.</li>
          <li>{session.digital ? "Photograph it with some bare primer showing." : "Photograph it beside the card, with some bare primer showing."}</li>
          <li>{session.digital ? "Tap the primer, then your dab." : "Tap the primer, the card color, then your dab."}</li>
        </ol>
        <PhotoSampler key={round} needsWhite labels={session.digital ? ["Your dab"] : ["Card color", "Your dab"]} onReadings={setReadings} />
        {dab && <button type="button" className={styles.jump} onClick={() => jumpTo("advice")}>See what to do ↓</button>}
        <button type="button" className={styles.mixed} onClick={() => onChange(null)}>Stop checking, back to recipes</button>
      </section>

      <section id="advice" className={`${styles.panel} ${styles.anchor}`} aria-labelledby="advice-heading" aria-live="polite">
        <h2 id="advice-heading">What to do</h2>
        {!advice && <p className={styles.note}>Tap your dried test dab to get advice.</p>}
        {advice && dab && (
          <>
            <Compare left={target} right={dab.rgb} labels={["Target", "Your dab"]} />
            {advice.kind !== "match" && words.length > 0 && <p className={styles.verdict}>Your dab is {words.join(", ")}.</p>}
            {!session.digital && !card && <p className={styles.note}>Comparing with the earlier card reading. Tapping the card in this photo too is more accurate.</p>}

            {advice.kind === "match" && (
              <>
                <p className={styles.verdict}>That&apos;s a match. Paint away.</p>
                <button type="button" className={`${styles.mixed} ${styles.primary}`} onClick={() => onChange(null)}>Done</button>
              </>
            )}

            {advice.kind === "add" && (
              <>
                <p className={styles.verdict}>Add to your batch:</p>
                <Parts parts={advice.additions} shelf={shelf} verb="+" />
                {advice.additions.some(isBlack) && <p className={styles.warnings}>Black is very strong. Add it last and a little at a time, starting with less than shown.</p>}
                <Compare left={target} right={advice.rgb} labels={["Target", "Expected after"]} />
                <p className={styles.note}>Expected result: {closeness(advice.predicted).label.toLowerCase()}. Use dabs the same size as before.</p>
                <button type="button" className={`${styles.mixed} ${styles.primary}`} onClick={() => next(addToMix(session.mixed, advice.additions))}>I added it, check again</button>
              </>
            )}

            {advice.kind === "fresh" && (
              <>
                <p className={styles.verdict}>Start a fresh batch. Adding to this one can&apos;t get as close.</p>
                <Parts parts={advice.recipe.parts} shelf={shelf} />
                <Compare left={target} right={advice.recipe.rgb} labels={["Target", "Predicted"]} />
                <button type="button" className={`${styles.mixed} ${styles.primary}`} onClick={() => next(advice.recipe.parts)}>I mixed this, check it</button>
              </>
            )}

            {advice.kind === "stop" && <p className={styles.verdict}>{closeness(advice.difference).label}. Adding your paints won&apos;t bring it noticeably closer.</p>}
          </>
        )}
      </section>
    </div>
  );
}
