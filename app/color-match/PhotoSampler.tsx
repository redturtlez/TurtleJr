"use client";

import { Camera, ImageUp } from "lucide-react";
import { useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from "react";
import { correctForWhite, paintWarnings, samplePatch, toHex, whiteWarnings, type PatchSample, type Rgb } from "@/lib/color-match/color";
import styles from "./color-match.module.css";

const MAX_EDGE = 2000;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const LOUPE_SIZE = 96;

/** "white", or the position of the color being read. */
type Mode = "white" | number;
type Point = { x: number; y: number };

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

const NO_CORRECTION: Rgb = [255, 255, 255];

export function PhotoSampler({ needsWhite, labels, onReadings }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const loadId = useRef(0);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [mode, setMode] = useState<Mode>(needsWhite ? "white" : 0);
  const [marker, setMarker] = useState<Point | null>(null);
  const [white, setWhite] = useState<PatchSample | null>(null);
  const [colors, setColors] = useState<(PatchSample | null)[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const usable = (sample: PatchSample | null): Rgb | null => {
    if (!needsWhite) return NO_CORRECTION;
    return sample && !whiteWarnings(sample).some((warning) => warning.blocking) ? sample.rgb : null;
  };

  const readingFor = (sample: PatchSample | null | undefined, reference: Rgb | null): Reading | null =>
    sample && reference ? { rgb: correctForWhite(sample.rgb, reference), raw: sample.rgb, white: reference } : null;
  const labelFor = (target: Mode): string => (target === "white" ? "white primer" : (labels[target] ?? "color").toLowerCase());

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
      setSize({ width: canvas.width, height: canvas.height });
      setMode(needsWhite ? "white" : 0);
      setMarker(null);
      setWhite(null);
      setColors([]);
      onReadings(labels.map(() => null));
      setStatus(needsWhite ? "Photo ready. Tap your white primer." : `Image ready. Tap the ${labelFor(0)}.`);
    } catch {
      setStatus("");
      setError("Could not open that image. Try a JPEG or PNG.");
    }
  }

  function sampleAt(point: Point) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const radius = Math.max(4, Math.round(Math.max(canvas.width, canvas.height) * 0.008));
    const left = Math.max(0, Math.floor(point.x - radius));
    const top = Math.max(0, Math.floor(point.y - radius));
    const region = context.getImageData(left, top, Math.min(canvas.width - left, radius * 2 + 2), Math.min(canvas.height - top, radius * 2 + 2));
    const sample = samplePatch(region.data, region.width, region.height, point.x - left, point.y - top, radius);
    if (!sample) { setError("Nothing to read there. Tap inside the photo."); return; }
    setError("");
    setMarker(point);

    const loupe = loupeRef.current?.getContext("2d");
    if (loupe) {
      loupe.imageSmoothingEnabled = false;
      loupe.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
      loupe.drawImage(canvas, point.x - radius * 2, point.y - radius * 2, radius * 4, radius * 4, 0, 0, LOUPE_SIZE, LOUPE_SIZE);
      loupe.strokeStyle = "#fff";
      loupe.lineWidth = 1.5;
      loupe.beginPath();
      loupe.arc(LOUPE_SIZE / 2, LOUPE_SIZE / 2, LOUPE_SIZE / 4, 0, Math.PI * 2);
      loupe.stroke();
    }

    const nextWhite = mode === "white" ? sample : white;
    const nextColors = labels.map((_, index) => (mode === index ? sample : (colors[index] ?? null)));
    setWhite(nextWhite);
    setColors(nextColors);
    const reference = usable(nextWhite);
    onReadings(nextColors.map((color) => readingFor(color, reference)));

    if (mode === "white" && !reference) { setStatus("That white cannot be used."); return; }
    // Move on to the next color that has not been read yet.
    const next = nextColors.findIndex((color, index) => !color && (mode === "white" || index > mode));
    if (next >= 0) setMode(next);
    else if (mode === "white") setMode(0);
    setStatus(next >= 0 ? `Now tap the ${labelFor(next)}.` : "Color read.");
  }

  function handlePointer(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    sampleAt({
      x: ((event.clientX - box.left) / box.width) * event.currentTarget.width,
      y: ((event.clientY - box.top) / box.height) * event.currentTarget.height,
    });
  }

  function handleKey(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!size) return;
    const step = Math.max(1, Math.round(size.width * (event.shiftKey ? 0.05 : 0.01)));
    const moves: Record<string, Point> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
    const move = moves[event.key];
    const from = marker ?? { x: size.width / 2, y: size.height / 2 };
    if (move) {
      event.preventDefault();
      setMarker({ x: Math.min(size.width - 1, Math.max(0, from.x + move.x)), y: Math.min(size.height - 1, Math.max(0, from.y + move.y)) });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      sampleAt(from);
    }
  }

  const reference = usable(white);
  const readings = labels.map((_, index) => readingFor(colors[index], reference));
  const issues = [
    ...(white ? whiteWarnings(white) : []),
    ...labels.flatMap((label, index) => {
      const color = colors[index];
      return color && reference ? paintWarnings(color).map((warning) => ({ ...warning, message: labels.length > 1 ? `${label}: ${warning.message}` : warning.message })) : [];
    }),
  ];

  return (
    <>
      <div className={styles.pickers}>
        <label className={styles.picker}><Camera aria-hidden="true" />Take photo<input type="file" accept="image/*" capture="environment" onChange={loadPhoto} /></label>
        <label className={styles.picker}><ImageUp aria-hidden="true" />Choose image<input type="file" accept="image/*" onChange={loadPhoto} /></label>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      <p className={styles.status} role="status">{status}</p>

      <div hidden={!size}>
        {(needsWhite || labels.length > 1) && (
          <div className={styles.modes} role="group" aria-label="What the next tap reads">
            {needsWhite && <button type="button" aria-pressed={mode === "white"} onClick={() => setMode("white")}>1. White primer</button>}
            {labels.map((label, index) => (
              <button key={label} type="button" aria-pressed={mode === index} disabled={!reference} onClick={() => setMode(index)}>{index + (needsWhite ? 2 : 1)}. {label}</button>
            ))}
          </div>
        )}
        <div className={styles.stage}>
          <canvas ref={canvasRef} tabIndex={0} onPointerUp={handlePointer} onKeyDown={handleKey} aria-label={`Your image. Tap, or move with arrow keys and press Enter, to read the ${labelFor(mode)}.`} />
          {marker && size && <span className={styles.marker} style={{ left: `${(marker.x / size.width) * 100}%`, top: `${(marker.y / size.height) * 100}%` }} aria-hidden="true" />}
        </div>

        <div className={styles.reading}>
          <figure><canvas ref={loupeRef} width={LOUPE_SIZE} height={LOUPE_SIZE} /><figcaption>Tapped spot</figcaption></figure>
          {needsWhite && <figure><span className={styles.swatch} style={reference ? { background: toHex(reference) } : undefined} /><figcaption>Your white</figcaption></figure>}
          {labels.map((label, index) => {
            const rgb = readings[index]?.rgb;
            return <figure key={label}><span className={styles.swatch} style={rgb ? { background: toHex(rgb) } : undefined} /><figcaption>{rgb ? `${labels.length > 1 ? label : needsWhite ? "Corrected" : "On your primer"} ${toHex(rgb)}` : label}</figcaption></figure>;
          })}
        </div>

        {issues.length > 0 && <ul className={styles.warnings}>{issues.map((issue) => <li key={issue.message}>{issue.message}</li>)}</ul>}
      </div>
    </>
  );
}
