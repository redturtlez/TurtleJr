"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Camera, ImageUp, Minus, Plus } from "lucide-react";
import { useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from "react";
import { correctForWhite, paintWarnings, samplePatch, toHex, whiteWarnings, type PatchSample, type Rgb } from "@/lib/color-match/color";
import styles from "./color-match.module.css";

/** Kept large so tiny details on a card survive for zooming. */
const MAX_EDGE = 3200;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_ZOOM = 16;
const LOUPE_SIZE = 96;
/** Radius of a new pick on screen, so zooming in reads a smaller area of the photo. */
const PICK_RADIUS_CSS = 7;
const DRAG_THRESHOLD = 8;
const NO_CORRECTION: Rgb = [255, 255, 255];

type Point = { x: number; y: number };
type Pick = { point: Point; radius: number; sample: PatchSample };
/** Zoom factor and the photo's offset, as a fraction of the visible box. */
type View = { zoom: number; x: number; y: number };
type Gesture = { start: Point; view: View; distance: number; moved: boolean };

const FULL_VIEW: View = { zoom: 1, x: 0, y: 0 };

/** A tapped color: `rgb` is on the same scale as the paint shelf, `raw` and `white` are as photographed. */
export type Reading = { rgb: Rgb; raw: Rgb; white: Rgb };

type Props = {
  /** False for digital images and scans, whose colors need no lighting correction. */
  needsWhite: boolean;
  /** The colors to read from the photo, in order. */
  labels: string[];
  /** One entry per label. */
  onReadings: (readings: (Reading | null)[]) => void;
};

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** Zooms so that the part of the photo at `from` (box fraction) ends up at `to`. */
function zoomView(view: View, zoom: number, from: Point, to: Point = from): View {
  const next = clamp(zoom, 1, MAX_ZOOM);
  return {
    zoom: next,
    x: clamp(to.x - ((from.x - view.x) / view.zoom) * next, 1 - next, 0),
    y: clamp(to.y - ((from.y - view.y) / view.zoom) * next, 1 - next, 0),
  };
}

export function PhotoSampler({ needsWhite, labels, onReadings }: Props) {
  // Slot 0 is the white primer; slot n is labels[n - 1].
  const first = needsWhite ? 0 : 1;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const loadId = useRef(0);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<View>(FULL_VIEW);
  const [mode, setMode] = useState(first);
  const [focus, setFocus] = useState<number | null>(null);
  const [picks, setPicks] = useState<(Pick | null)[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const slotName = (slot: number): string => (slot === 0 ? "White primer" : (labels[slot - 1] ?? "Color"));
  const referenceFrom = (list: (Pick | null)[]): Rgb | null => {
    if (!needsWhite) return NO_CORRECTION;
    const white = list[0]?.sample;
    return white && !whiteWarnings(white).some((warning) => warning.blocking) ? white.rgb : null;
  };
  const readingsFrom = (list: (Pick | null)[]): (Reading | null)[] => {
    const reference = referenceFrom(list);
    return labels.map((_, index) => {
      const sample = list[index + 1]?.sample;
      return sample && reference ? { rgb: correctForWhite(sample.rgb, reference), raw: sample.rgb, white: reference } : null;
    });
  };

  async function loadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError("That image is over 30 MB. Choose a smaller one."); return; }
    const id = ++loadId.current;
    setError("");
    setStatus("Opening photo…");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current;
      if (id !== loadId.current || !canvas) { bitmap.close(); return; }
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Canvas unavailable");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      loupeRef.current?.getContext("2d")?.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
      setSize({ width: canvas.width, height: canvas.height });
      setView(FULL_VIEW);
      setMode(first);
      setFocus(null);
      setPicks([]);
      onReadings(labels.map(() => null));
      setStatus(`Photo ready. Zoom in if needed, then tap the ${slotName(first).toLowerCase()}.`);
    } catch {
      setStatus("");
      setError("Could not open that image. Try a JPEG or PNG.");
    }
  }

  function drawLoupe(point: Point, radius: number) {
    const canvas = canvasRef.current;
    const loupe = loupeRef.current?.getContext("2d");
    if (!canvas || !loupe) return;
    loupe.imageSmoothingEnabled = false;
    loupe.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    loupe.drawImage(canvas, point.x - radius * 2, point.y - radius * 2, radius * 4, radius * 4, 0, 0, LOUPE_SIZE, LOUPE_SIZE);
    loupe.strokeStyle = "#fff";
    loupe.lineWidth = 1.5;
    loupe.beginPath();
    loupe.arc(LOUPE_SIZE / 2, LOUPE_SIZE / 2, LOUPE_SIZE / 4, 0, Math.PI * 2);
    loupe.stroke();
  }

  /** Reads the color at `point` into a slot and returns the updated picks. */
  function pickAt(slot: number, point: Point, radius: number): (Pick | null)[] | null {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return null;
    const at = { x: clamp(point.x, 0, canvas.width - 1), y: clamp(point.y, 0, canvas.height - 1) };
    const left = Math.max(0, Math.floor(at.x - radius));
    const top = Math.max(0, Math.floor(at.y - radius));
    const region = context.getImageData(left, top, Math.min(canvas.width - left, Math.ceil(radius) * 2 + 2), Math.min(canvas.height - top, Math.ceil(radius) * 2 + 2));
    const sample = samplePatch(region.data, region.width, region.height, at.x - left, at.y - top, radius);
    if (!sample) { setError("Nothing to read there. Tap inside the photo."); return null; }
    setError("");
    const next = Array.from({ length: labels.length + 1 }, (_, index) => (index === slot ? { point: at, radius, sample } : (picks[index] ?? null)));
    setPicks(next);
    setFocus(slot);
    drawLoupe(at, radius);
    onReadings(readingsFrom(next));
    return next;
  }

  /** A tap at a position inside the box, as fractions of its size. */
  function tap(at: Point) {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const imagePerCss = canvas.width / (box.clientWidth * view.zoom);
    const next = pickAt(mode, { x: ((at.x - view.x) / view.zoom) * canvas.width, y: ((at.y - view.y) / view.zoom) * canvas.height }, Math.max(2, Math.round(PICK_RADIUS_CSS * imagePerCss)));
    if (!next) return;
    if (mode === 0 && !referenceFrom(next)) { setStatus("That white cannot be used. Tap it again."); return; }
    // Move on to the next color that has not been read yet.
    const waiting = next.findIndex((pick, slot) => slot > mode && !pick);
    if (waiting >= 0) setMode(waiting);
    else if (mode === 0) setMode(1);
    setStatus(waiting >= 0 ? `Now tap the ${slotName(waiting).toLowerCase()}. You can still fine-tune the last one.` : "Color read. Fine-tune it below if needed.");
  }

  function nudge(dx: number, dy: number) {
    const pick = focus === null ? null : picks[focus];
    if (focus === null || !pick) return;
    const step = Math.max(1, Math.round(pick.radius / 3));
    pickAt(focus, { x: pick.point.x + dx * step, y: pick.point.y + dy * step }, pick.radius);
  }

  function resizeSpot(factor: number) {
    const pick = focus === null ? null : picks[focus];
    if (focus === null || !pick || !size) return;
    const radius = factor > 1 ? Math.ceil(pick.radius * factor) : Math.floor(pick.radius * factor);
    pickAt(focus, pick.point, clamp(radius, 1, Math.round(Math.max(size.width, size.height) / 20)));
  }

  /** Zoom buttons centre on the spot being re-picked if it is in view, otherwise on the middle of the view. */
  function zoomBy(factor: number) {
    const pick = picks[mode];
    setView((current) => {
      const middle = { x: 0.5, y: 0.5 };
      if (!pick || !size) return zoomView(current, current.zoom * factor, middle);
      const from = { x: (pick.point.x / size.width) * current.zoom + current.x, y: (pick.point.y / size.height) * current.zoom + current.y };
      const inView = from.x >= 0 && from.x <= 1 && from.y >= 0 && from.y <= 1;
      return inView ? zoomView(current, current.zoom * factor, from, middle) : zoomView(current, current.zoom * factor, middle);
    });
  }

  function chooseSlot(slot: number) {
    setMode(slot);
    const pick = picks[slot];
    if (pick) {
      setFocus(slot);
      drawLoupe(pick.point, pick.radius);
    }
  }

  const fraction = (event: PointerEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  };

  /** Restarts the gesture from the fingers that are down now. */
  function anchorGesture(moved: boolean) {
    const [a, b] = [...pointers.current.values()];
    if (!a) { gesture.current = null; return; }
    const start = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
    gesture.current = { start, view, distance: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, moved };
  }

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    pointers.current.set(event.pointerId, fraction(event));
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* The pointer is already gone. */ }
    anchorGesture(pointers.current.size > 1);
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, fraction(event));
    const [a, b] = [...pointers.current.values()];
    if (!a) return;
    if (b) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      setView(zoomView(current.view, current.view.zoom * (distance / Math.max(current.distance, 0.01)), current.start, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
      return;
    }
    const width = event.currentTarget.clientWidth;
    if (!current.moved && Math.hypot(a.x - current.start.x, a.y - current.start.y) * width < DRAG_THRESHOLD) return;
    current.moved = true;
    setView(zoomView(current.view, current.view.zoom, current.start, a));
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const tapped = event.type === "pointerup" && gesture.current && !gesture.current.moved && pointers.current.size === 0;
    if (tapped) tap(fraction(event));
    anchorGesture(true);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = moves[event.key];
    if (move) nudge(...move);
    else if (event.key === "Enter" || event.key === " ") tap({ x: 0.5, y: 0.5 });
    else if (event.key === "+" || event.key === "=") zoomBy(1.6);
    else if (event.key === "-") zoomBy(1 / 1.6);
    else return;
    event.preventDefault();
  }

  const reference = referenceFrom(picks);
  const readings = readingsFrom(picks);
  const slots = [...(needsWhite ? [0] : []), ...labels.map((_, index) => index + 1)];
  const focused = focus === null ? null : (picks[focus] ?? null);
  const issues = slots.flatMap((slot) => {
    const sample = picks[slot]?.sample;
    if (!sample) return [];
    const found = slot === 0 ? whiteWarnings(sample) : paintWarnings(sample);
    return found.map((warning) => (slots.length > 1 ? `${slotName(slot)}: ${warning.message}` : warning.message));
  });

  return (
    <>
      <div className={styles.pickers}>
        <label className={styles.picker}><Camera aria-hidden="true" />Take photo<input type="file" accept="image/*" capture="environment" onChange={loadPhoto} /></label>
        <label className={styles.picker}><ImageUp aria-hidden="true" />Choose image<input type="file" accept="image/*" onChange={loadPhoto} /></label>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      <p className={styles.status} role="status">{status}</p>

      <div hidden={!size}>
        {slots.length > 1 && (
          <div className={styles.modes} role="group" aria-label="What the next tap reads">
            {slots.map((slot, index) => (
              <button key={slot} type="button" aria-pressed={mode === slot} disabled={slot > 0 && !reference} onClick={() => chooseSlot(slot)}>{index + 1}. {slotName(slot)}</button>
            ))}
          </div>
        )}
        <div
          ref={boxRef}
          className={styles.stage}
          style={size ? { aspectRatio: `${size.width} / ${size.height}`, width: `min(100%, ${(65 * size.width) / size.height}dvh)`, touchAction: view.zoom > 1 ? "none" : "pan-y" } : undefined}
          tabIndex={0}
          role="application"
          aria-label={`Your image. Tap to read the ${slotName(mode).toLowerCase()}. Pinch or press plus and minus to zoom, drag to move, arrow keys to fine-tune.`}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          onKeyDown={handleKey}
        >
          <canvas ref={canvasRef} style={{ transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.zoom})` }} />
          {size && slots.map((slot, index) => {
            const pick = picks[slot];
            return pick && (
              <span
                key={slot}
                className={`${styles.marker} ${focus === slot ? styles.markerFocused : ""}`}
                style={{ left: `${((pick.point.x / size.width) * view.zoom + view.x) * 100}%`, top: `${((pick.point.y / size.height) * view.zoom + view.y) * 100}%`, width: `${((pick.radius * 2) / size.width) * view.zoom * 100}%` }}
                aria-hidden="true"
              >
                {slots.length > 1 && <b>{index + 1}</b>}
              </span>
            );
          })}
        </div>

        <div className={styles.zoomBar}>
          <button type="button" aria-label="Zoom out" disabled={view.zoom <= 1} onClick={() => zoomBy(1 / 1.6)}><Minus aria-hidden="true" /></button>
          <span>Zoom {view.zoom.toFixed(1)}×</span>
          <button type="button" aria-label="Zoom in" disabled={view.zoom >= MAX_ZOOM} onClick={() => zoomBy(1.6)}><Plus aria-hidden="true" /></button>
          <button type="button" disabled={view.zoom <= 1} onClick={() => setView(FULL_VIEW)}>Whole photo</button>
        </div>

        {focused && focus !== null && (
          <div className={styles.tune} role="group" aria-label={`Fine-tune ${slotName(focus)}`}>
            <span>Fine-tune: {slotName(focus)}</span>
            <div>
              <button type="button" aria-label="Move left" onClick={() => nudge(-1, 0)}><ArrowLeft aria-hidden="true" /></button>
              <button type="button" aria-label="Move up" onClick={() => nudge(0, -1)}><ArrowUp aria-hidden="true" /></button>
              <button type="button" aria-label="Move down" onClick={() => nudge(0, 1)}><ArrowDown aria-hidden="true" /></button>
              <button type="button" aria-label="Move right" onClick={() => nudge(1, 0)}><ArrowRight aria-hidden="true" /></button>
              <button type="button" onClick={() => resizeSpot(0.7)}>Smaller spot</button>
              <button type="button" onClick={() => resizeSpot(1.4)}>Bigger spot</button>
            </div>
          </div>
        )}

        <div className={styles.reading}>
          <figure><canvas ref={loupeRef} width={LOUPE_SIZE} height={LOUPE_SIZE} /><figcaption>Tapped spot</figcaption></figure>
          {needsWhite && <figure><span className={styles.swatch} style={reference ? { background: toHex(reference) } : undefined} /><figcaption>Your white</figcaption></figure>}
          {labels.map((label, index) => {
            const rgb = readings[index]?.rgb;
            return <figure key={label}><span className={styles.swatch} style={rgb ? { background: toHex(rgb) } : undefined} /><figcaption>{rgb ? `${labels.length > 1 ? label : needsWhite ? "Corrected" : "On your primer"} ${toHex(rgb)}` : label}</figcaption></figure>;
          })}
        </div>

        {issues.length > 0 && <ul className={styles.warnings}>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
      </div>
    </>
  );
}
