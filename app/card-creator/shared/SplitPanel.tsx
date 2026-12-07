"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  DEFAULT_CROP,
  DEFAULT_GAP_MM,
  MAX_GAP_MM,
  MAX_PER_SIDE,
  MAX_ZOOM,
  areaLayout,
  dragCrop,
  effectivePpi,
  frameStretch,
  isLowResolution,
  isValidGrid,
  jumboFrameKind,
  parseGapMm,
  pictureArea,
  placeImageIn,
  recommendedImageSize,
  splitLayout,
  zoomCrop,
  type ArtDesign,
  type Crop,
  type ImageSize,
  type SplitLook,
} from "../../../lib/card-split/geometry";
import { CARD_CORNER_MM, drawPiece, keepBorderOnly, squareFrameCorners, type SplitDetails, type SplitScene } from "../../../lib/card-split/compose";
import { exportPiecePdf, exportPieceZip, overlaySize, pdfFits, type SplitBleed, type SplitJob } from "../../../lib/card-split/export";
import { PAPERS, type PaperId } from "../../../lib/card-sheet/geometry";
import { DIGITAL_CORNER_RADIUS_MM } from "../../../lib/card-creator/print";
import { BARE_KEY, HIDDEN_TEXT, activeText, textKey, type PieceText } from "../../../lib/card-split/piece-text";
import styles from "./split.module.css";

type Frame = { overlay: HTMLCanvasElement; underlay: HTMLCanvasElement | null; bare: boolean };

/** Long side of the preview canvas in pixels: sharp on screen, light enough to redraw while dragging. */
const PREVIEW_PIXELS = 1500;
const TABLE_MARGIN_MM = 4;
const sides = Array.from({ length: MAX_PER_SIDE }, (_, index) => index + 1);

export default function SplitPanel({ game, art, design, details, textFields, fontFamily, renderOverlay, framedBleed, borderShare, title, simpleNote, windowNote, onChooseArt, busy, onClose }: {
  game: SplitJob["game"];
  art: ImageBitmap | null;
  design: ArtDesign;
  details: SplitDetails;
  /** The text that can differ from card to card, with the card's own value. */
  textFields: readonly { key: string; label: string; value: string }[];
  fontFamily: string;
  /**
   * Draws the card frame and text, artwork window transparent, at `size` if given. `clean` leaves out the small
   * print and `text` replaces card fields. May return what belongs beneath the artwork. Must change identity when
   * the card changes.
   */
  renderOverlay: (canvas: HTMLCanvasElement, size?: ImageSize, clean?: boolean, text?: PieceText) => Promise<HTMLCanvasElement | null | void>;
  framedBleed: SplitJob["framedBleed"];
  /** Border width kept on a border-only card, as a share of the card's width. */
  borderShare: number;
  /** The card's name, optionally shown on a border-only jumbo card. */
  title: string;
  /** What an uneven jumbo grid shows when full details are chosen. */
  simpleNote: string;
  /** Shown under "Every card" when this card style only shows art in its window. */
  windowNote: string;
  onChooseArt: (file?: File) => void;
  busy: boolean;
  onClose: () => void;
}) {
  const [columns, setColumns] = useState(3);
  const [rows, setRows] = useState(3);
  const [style, setStyle] = useState<"jumbo" | "every" | "art">("jumbo");
  const look: SplitLook = style === "jumbo" ? "jumbo" : "every";
  // Pokémon frames have round corners that must be squared off when enlarged; Yu-Gi-Oh frames are already square.
  const roundedFrames = game === "pokemon";
  const cornerMm = roundedFrames ? CARD_CORNER_MM : DIGITAL_CORNER_RADIUS_MM;
  const artOnly = style === "art";
  const [binder, setBinder] = useState(true);
  const [gapText, setGapText] = useState(String(DEFAULT_GAP_MM));
  const [gap, setGap] = useState(DEFAULT_GAP_MM);
  const [showGap, setShowGap] = useState(false);
  const [crop, setCrop] = useState<Crop>(DEFAULT_CROP);
  const [perCard, setPerCard] = useState(false);
  // What the owner picked under "Jumbo card shows", remembered separately for square and uneven grids.
  const [jumboPick, setJumboPick] = useState<{ card?: boolean; simple?: boolean }>({});
  const [showTitle, setShowTitle] = useState(false);
  const [overlays, setOverlays] = useState<{ frames: Map<string, Frame>; render: typeof renderOverlay; jumbo: boolean } | null>(null);
  const [pieceText, setPieceText] = useState<Record<string, PieceText>>({});
  const [selected, setSelected] = useState("");
  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  const [error, setError] = useState("");
  const [paper, setPaper] = useState<PaperId>("letter");
  const [bleed, setBleed] = useState<SplitBleed>(1);
  const [exporting, setExporting] = useState("");
  const [exportStatus, setExportStatus] = useState("");
  const downloadUrl = useRef("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const layout = useMemo(() => splitLayout(game, columns, rows, binder ? gap : 0), [game, columns, rows, binder, gap]);
  // Where the preview puts the cards. Edge-to-edge pieces can be shown spread apart as they would sit in a binder;
  // only their positions change, so each still carries its edge-to-edge part of the picture.
  const shown = useMemo(() => (!binder && showGap ? splitLayout(game, columns, rows, gap) : layout), [game, columns, rows, binder, showGap, gap, layout]);
  const simple = look === "jumbo" && jumboFrameKind(layout) === "simple";
  const framed = !(look === "every" && artOnly);
  // A jumbo card is just its border by default, except an uneven Yu-Gi-Oh grid, which starts with full details.
  const shape = jumboFrameKind(layout);
  const fullJumbo = jumboPick[shape] ?? (game === "yugioh" && shape === "simple");
  const setFullJumbo = (value: boolean) => setJumboPick((old) => ({ ...old, [shape]: value }));
  // Uneven grids cannot take the real frame, so they use the border even when full details are on.
  const ringOnly = look === "jumbo" && (!fullJumbo || simple);
  const area = useMemo(
    () => (look === "jumbo" && !fullJumbo ? { xMm: 0, yMm: 0, widthMm: layout.widthMm, heightMm: layout.heightMm } : pictureArea(layout, look, design)),
    [layout, look, design, fullJumbo],
  );
  const labels: SplitDetails = look === "jumbo" && !fullJumbo ? { title: showTitle ? title : "", titleRight: "", footer: "", footerRight: "" } : details;
  // A released bitmap reports no size (seen after a development hot reload).
  const placed = art?.width ? placeImageIn(layout, area, art, crop) : null;
  const jumbo = look === "jumbo";
  const fieldKeys = textFields.map((field) => field.key);
  // Per-card text is opt-in; switching it off keeps what was typed but does not use it.
  const overriding = style === "every" && perCard;
  const ringKey = JSON.stringify({ [BARE_KEY]: "1" });
  const keyOf = (name: string) => (ringOnly ? ringKey : overriding ? textKey(pieceText[name], fieldKeys) : "{}");
  // The distinct frames this preview needs, as a string so the effect below runs only when they change.
  const needed = framed ? JSON.stringify([...new Set(layout.pieces.map((piece) => keyOf(piece.name)))]) : "";
  const overlayReady = !framed || (overlays?.render === renderOverlay && overlays.jumbo === jumbo && (JSON.parse(needed) as string[]).every((key) => overlays.frames.has(key)));
  const editing = overriding ? layout.pieces.find((piece) => piece.name === selected) : undefined;
  const edited = layout.pieces.filter((piece) => keyOf(piece.name) !== "{}").length;
  const bare = !!(editing && pieceText[editing.name]?.[BARE_KEY]);
  const setPiece = (key: string, value: string) => editing && setPieceText((old) => ({ ...old, [editing.name]: { ...old[editing.name], [key]: value } }));
  const setBare = (value: boolean) => setPiece(BARE_KEY, value ? "1" : "");

  useEffect(() => setCrop(DEFAULT_CROP), [art]);
  useEffect(() => () => URL.revokeObjectURL(downloadUrl.current), []);

  const drawn = useRef<typeof overlays>(null);
  useEffect(() => {
    if (!needed) return;
    let cancelled = false;
    const reusable = drawn.current?.render === renderOverlay && drawn.current.jumbo === jumbo ? drawn.current.frames : null;
    // A jumbo frame is previewed at twice the size so its text stays sharp when spread over the grid.
    const size = jumbo ? { width: design.width * 2, height: design.height * 2 } : undefined;
    Promise.all(
      (JSON.parse(needed) as string[]).map(async (key): Promise<[string, Frame]> => {
        const existing = reusable?.get(key);
        if (existing) return [key, existing];
        const overlay = document.createElement("canvas");
        const text = JSON.parse(key) as PieceText,
          bare = !!text[BARE_KEY];
        const underlay = (await renderOverlay(overlay, size, false, text)) || null;
        if ((jumbo || bare) && roundedFrames) squareFrameCorners(overlay);
        if (bare) keepBorderOnly(overlay, borderShare, roundedFrames);
        return [key, { overlay, underlay, bare }];
      }),
    ).then(
      (frames) => {
        if (cancelled) return;
        drawn.current = { frames: new Map(frames), render: renderOverlay, jumbo };
        setOverlays(drawn.current);
        setError("");
      },
      (reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Preview failed.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [needed, renderOverlay, jumbo, roundedFrames, borderShare, design.width, design.height]);

  const tableWidth = shown.widthMm + 2 * TABLE_MARGIN_MM,
    tableHeight = shown.heightMm + 2 * TABLE_MARGIN_MM,
    pixelsPerMm = PREVIEW_PIXELS / Math.max(tableWidth, tableHeight);

  useEffect(() => {
    const target = canvas.current;
    if (!target || !art || !placed || !overlayReady) return;
    target.width = Math.round(tableWidth * pixelsPerMm);
    target.height = Math.round(tableHeight * pixelsPerMm);
    const ctx = target.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#14161b";
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.scale(pixelsPerMm, pixelsPerMm);
    const scene = { layout, look, art, placed, area, design, overlay: null, borderShare, details: labels, fontFamily };
    for (const [index, piece] of layout.pieces.entries()) {
      const at = shown.pieces[index]!;
      ctx.save();
      ctx.translate(TABLE_MARGIN_MM + at.xMm, TABLE_MARGIN_MM + at.yMm);
      ctx.beginPath();
      ctx.roundRect(0, 0, piece.widthMm, piece.heightMm, cornerMm);
      ctx.clip();
      ctx.fillStyle = "#2a2d34";
      ctx.fillRect(0, 0, piece.widthMm, piece.heightMm);
      const frame = framed ? overlays?.frames.get(keyOf(piece.name)) : undefined;
      drawPiece(ctx, { ...scene, overlay: frame?.overlay ?? null, underlay: frame?.underlay, bare: frame?.bare }, piece);
      if (piece.name === editing?.name) {
        ctx.strokeStyle = "#2ee6a8";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(0, 0, piece.widthMm, piece.heightMm, cornerMm);
        ctx.stroke();
      }
      ctx.restore();
    }
  });

  /** Converts a screen distance or position on the preview to millimetres on the table. */
  const millimetres = () => (canvas.current ? tableWidth / canvas.current.getBoundingClientRect().width : 0);
  const move = (dxMm: number, dyMm: number) => art && setCrop((old) => dragCrop(areaLayout(layout, area), art, old, dxMm, dyMm));

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // A second finger means a pinch, not a tap.
    tap.current = pointers.current.size === 1 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  }
  /** A press that did not move picks the card under it for editing. */
  function pointerUp(event: PointerEvent<HTMLCanvasElement>) {
    const start = tap.current;
    pointerEnd(event);
    tap.current = null;
    if (!overriding || start?.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    const bounds = event.currentTarget.getBoundingClientRect(),
      x = (event.clientX - bounds.left) * millimetres() - TABLE_MARGIN_MM,
      y = (event.clientY - bounds.top) * millimetres() - TABLE_MARGIN_MM;
    const hit = shown.pieces.find((piece) => x >= piece.xMm && x <= piece.xMm + piece.widthMm && y >= piece.yMm && y <= piece.yMm + piece.heightMm);
    if (hit) setSelected(hit.name);
  }
  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous || !art) return;
    const next = { x: event.clientX, y: event.clientY },
      scale = millimetres();
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);
    if (!other) {
      move((next.x - previous.x) * scale, (next.y - previous.y) * scale);
      return;
    }
    // Pinch: zoom by the change in finger distance, around the point between the fingers.
    const before = Math.hypot(previous.x - other.x, previous.y - other.y),
      after = Math.hypot(next.x - other.x, next.y - other.y),
      bounds = event.currentTarget.getBoundingClientRect();
    if (before < 1) return;
    const anchor = {
      xMm: (((next.x + other.x) / 2 - bounds.left) * scale - TABLE_MARGIN_MM) * (layout.widthMm / shown.widthMm) - area.xMm,
      yMm: (((next.y + other.y) / 2 - bounds.top) * scale - TABLE_MARGIN_MM) * (layout.heightMm / shown.heightMm) - area.yMm,
    };
    setCrop((old) => zoomCrop(areaLayout(layout, area), art, old, old.zoom * (after / before), anchor));
  }
  const pointerEnd = (event: PointerEvent<HTMLCanvasElement>) => pointers.current.delete(event.pointerId);
  function keyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const step = event.shiftKey ? 10 : 2;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    move(...delta);
  }

  const sizeSelect = (label: string, value: number, other: number, set: (value: number) => void) => (
    <label className={styles.field}>
      {label}
      <select value={value} onChange={(event) => set(Number(event.target.value))}>
        {sides.map((side) => (
          <option key={side} value={side} disabled={!isValidGrid(side, other)}>
            {side}
          </option>
        ))}
      </select>
    </label>
  );
  const choice = <T,>(name: string, value: T, current: T, set: (value: T) => void, title: string, help: string) => (
    <label className={styles.choice}>
      <input type="radio" name={name} checked={current === value} onChange={() => set(value)} />
      <span>
        <strong>{title}</strong>
        <small>{help}</small>
      </span>
    </label>
  );
  const recommended = recommendedImageSize(layout);

  async function download(label: string, extension: string, build: (job: SplitJob, baseName: string) => Promise<Blob>) {
    if (!art || !placed) return;
    setExporting(label);
    setExportStatus(`Preparing the ${label}… large grids can take a moment.`);
    try {
      const scene: SplitScene = { layout, look, art, placed, area, design, overlay: null, borderShare, details: labels, fontFamily };
      let pieceOverlays: SplitJob["pieceOverlays"] = null;
      if (framed) {
        const size = overlaySize(scene);
        const frame = async (clean: boolean, text?: PieceText) => {
          const overlay = document.createElement("canvas"),
            bare = !!text?.[BARE_KEY];
          const underlay = (await renderOverlay(overlay, size, clean, text)) || null;
          if (bare) {
            if (roundedFrames) squareFrameCorners(overlay);
            keepBorderOnly(overlay, borderShare, roundedFrames);
          }
          return { overlay, underlay, bare };
        };
        if (look === "jumbo") {
          const { overlay, underlay, bare } = await frame(false, ringOnly ? { [BARE_KEY]: "1" } : undefined);
          // A border-only frame was already squared before its middle was cut out.
          if (roundedFrames && !bare) squareFrameCorners(overlay);
          scene.overlay = overlay;
          scene.underlay = underlay;
          scene.bare = bare;
        } else {
          const frames = new Map<string, Frame & { clean: HTMLCanvasElement }>();
          pieceOverlays = new Map();
          for (const piece of layout.pieces) {
            const key = keyOf(piece.name),
              text = overriding ? activeText(pieceText[piece.name], fieldKeys) : {};
            const made = frames.get(key) ?? { ...(await frame(false, text)), clean: (await frame(true, text)).overlay };
            frames.set(key, made);
            pieceOverlays.set(piece.name, made);
          }
        }
      }
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "card";
      const baseName = `${slug}-grid-${columns}x${rows}`;
      const blob = await build({ game, scene, pieceOverlays, framedBleed }, baseName);
      URL.revokeObjectURL(downloadUrl.current);
      downloadUrl.current = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl.current;
      link.download = `${baseName}.${extension}`;
      link.click();
      setExportStatus(`The ${label} is ready. Check your browser downloads.`);
    } catch (reason) {
      setExportStatus(reason instanceof Error ? reason.message : "Export failed.");
    } finally {
      setExporting("");
    }
  }
  const cannotExport = !art || !!exporting || busy;
  const stretch = Math.round((frameStretch(layout) - 1) * 100);

  return (
    <section className={styles.panel} aria-labelledby="split-title">
      <header className={styles.header}>
        <div>
          <h2 id="split-title">Split into a card grid</h2>
          <p>Uses your card&apos;s artwork, frame and details.</p>
        </div>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </header>
      <div className={styles.body}>
        <div className={styles.controls}>
          <div className={styles.row}>
            {sizeSelect("Columns", columns, rows, setColumns)}
            {sizeSelect("Rows", rows, columns, setRows)}
          </div>
          <fieldset>
            <legend>Look</legend>
            {choice("split-look", "jumbo", style, setStyle, "Jumbo card", "One card cut into pieces")}
            {choice("split-look", "every", style, setStyle, "Every card", "Each piece has its own frame and details")}
            {choice("split-look", "art", style, setStyle, "Artwork only", "No frames or text on any piece")}
          </fieldset>
          {jumbo && (
            <fieldset>
              <legend>Jumbo card shows</legend>
              {choice("split-jumbo", false, fullJumbo, setFullJumbo, "Border only", "The picture fills the card")}
              {!fullJumbo && (
                <label className={styles.check}>
                  <input type="checkbox" checked={showTitle} onChange={(event) => setShowTitle(event.target.checked)} />
                  Show title
                </label>
              )}
              {choice("split-jumbo", true, fullJumbo, setFullJumbo, "Full card details", "Name, stats and the rest of the card")}
            </fieldset>
          )}
          {style === "every" && (
            <fieldset>
              <legend>Individual cards</legend>
              {choice("split-text", false, perCard, setPerCard, "Same on every card", "Each piece copies your card")}
              {choice("split-text", true, perCard, setPerCard, "Change individual cards", "Edit, hide or strip back some pieces")}
              {overriding && (
                <>
                  <p className={styles.note}>Pick a card here or tap it in the preview.</p>
                  <div className={styles.picker} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 44px))` }}>
                    {layout.pieces.map((piece, index) => (
                      <button
                        key={piece.name}
                        type="button"
                        aria-pressed={piece.name === editing?.name}
                        aria-label={`Card ${index + 1}, row ${piece.row + 1}, column ${piece.column + 1}${keyOf(piece.name) !== "{}" ? ", changed" : ""}`}
                        data-changed={keyOf(piece.name) !== "{}"}
                        onClick={() => setSelected(piece.name === selected ? "" : piece.name)}
                      >
                        {index + 1}
                      </button>
                    ))}
                  </div>
                  {editing && (
                    <>
                      <p className={styles.note}>
                        Row {editing.row + 1}, column {editing.column + 1}
                      </p>
                      {choice("split-card-shows", false, bare, setBare, "Frame and text", "A blank box keeps your card's text")}
                      {choice("split-card-shows", true, bare, setBare, "Border and picture only", "No text or symbols")}
                      {!bare &&
                        textFields.map((field) => {
                          const value = pieceText[editing.name]?.[field.key] ?? "",
                            hidden = value === HIDDEN_TEXT;
                          return (
                            <div key={field.key} className={styles.override}>
                              <label className={styles.field}>
                                {field.label}
                                <input
                                  value={hidden ? "" : value}
                                  placeholder={hidden ? "Hidden" : field.value}
                                  disabled={hidden}
                                  maxLength={60}
                                  onChange={(event) => setPiece(field.key, event.target.value)}
                                />
                              </label>
                              <label className={styles.check}>
                                <input type="checkbox" aria-label={`Hide ${field.label}`} checked={hidden} onChange={(event) => setPiece(field.key, event.target.checked ? HIDDEN_TEXT : "")} />
                                Hide
                              </label>
                            </div>
                          );
                        })}
                      <button type="button" disabled={keyOf(editing.name) === "{}"} onClick={() => setPieceText((old) => ({ ...old, [editing.name]: {} }))}>
                        Reset this card
                      </button>
                </>
              )}
              {edited > 0 && (
                <button type="button" onClick={() => setPieceText({})}>
                  Reset all cards ({edited} changed)
                </button>
              )}
                </>
              )}
            </fieldset>
          )}
          <fieldset>
            <legend>Spacing</legend>
            {choice("split-spacing", true, binder, setBinder, "Binder", "The picture continues behind the gaps")}
            {choice("split-spacing", false, binder, setBinder, "Edge to edge", "Cards touching, nothing hidden")}
            {!binder && (
              <label className={styles.check}>
                <input type="checkbox" checked={showGap} onChange={(event) => setShowGap(event.target.checked)} />
                Preview with gaps between cards
              </label>
            )}
            {!binder && showGap && <p className={styles.note}>Preview only. Downloads stay edge to edge, with none of the picture cut away.</p>}
            {(binder || showGap) && (
              <label className={styles.field}>
                Gap between cards (mm)
                <input
                  inputMode="decimal"
                  value={gapText}
                  aria-invalid={parseGapMm(gapText) === null}
                  onChange={(event) => {
                    setGapText(event.target.value);
                    const value = parseGapMm(event.target.value);
                    if (value !== null) setGap(value);
                  }}
                />
                {parseGapMm(gapText) === null && <small className={styles.warning}>Enter a number from 0 to {MAX_GAP_MM}. Showing {gap} mm.</small>}
              </label>
            )}
          </fieldset>
          <label className={styles.field}>
            Picture zoom: {Math.round(crop.zoom * 100)}%
            <input
              type="range"
              min="1"
              max={MAX_ZOOM}
              step="0.01"
              value={crop.zoom}
              disabled={!art}
              onChange={(event) => art && setCrop((old) => zoomCrop(areaLayout(layout, area), art, old, Number(event.target.value)))}
            />
          </label>
          <button type="button" disabled={!art} onClick={() => setCrop(DEFAULT_CROP)}>
            Reset position
          </button>
          <p className={styles.note}>
            {layout.pieces.length} cards · {+layout.widthMm.toFixed(1)} × {+layout.heightMm.toFixed(1)} mm assembled.
          </p>
          {placed && (
            <p className={isLowResolution(placed) ? styles.warning : styles.note}>
              Your picture prints at about {Math.round(effectivePpi(placed))} PPI at this size and zoom.
              {isLowResolution(placed) && ` It may look soft. About ${recommended.width} × ${recommended.height} px at 100% zoom prints sharp.`}
            </p>
          )}
          {jumbo && fullJumbo && !simple && <p className={styles.note}>The card frame is enlarged {columns}×, so it prints softer than on a single card{stretch >= 1 ? `, and is stretched ${stretch}% wider to cover the gaps` : ""}.</p>}
          {simple && fullJumbo && <p className={styles.note}>{simpleNote}</p>}
          {style === "every" && !design.rounded && !design.wholeCard && <p className={styles.note}>{windowNote}</p>}
          <fieldset>
            <legend>Download</legend>
            <label className={styles.field}>
              Print bleed (PDF and PNGs)
              <select value={bleed} onChange={(event) => setBleed(Number(event.target.value) as SplitBleed)}>
                <option value={0}>None</option>
                <option value={1}>1 mm per edge</option>
                <option value={2}>2 mm per edge</option>
              </select>
            </label>
            <label className={styles.field}>
              PDF paper
              <select value={paper} onChange={(event) => setPaper(event.target.value as PaperId)}>
                {Object.entries(PAPERS).map(([id, value]) => (
                  <option key={id} value={id}>
                    {value.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={styles.primary} disabled={cannotExport || !pdfFits(paper, bleed)} onClick={() => void download("print PDF", "pdf", (job) => exportPiecePdf(job, paper, bleed))}>
              Download print PDF
            </button>
            <p className={pdfFits(paper, bleed) ? styles.note : styles.warning}>
              {!pdfFits(paper, bleed)
                ? "2 mm bleed does not fit a US Letter page. Choose A4 or less bleed for the PDF."
                : `9 cards a page in reading order. ${bleed ? "Cut on the black marks; the white lines separate the bleeds." : "2 mm of white between cards; cut on the black marks."} Print at 100% (actual size).`}
            </p>
            <button type="button" disabled={cannotExport} onClick={() => void download("ZIP of PNGs", "zip", (job, baseName) => exportPieceZip(job, bleed, baseName))}>
              Download PNGs (ZIP)
            </button>
            <p role="status" className={styles.note}>{exportStatus}</p>
          </fieldset>
        </div>
        <div className={styles.preview}>
          {art ? (
            <>
              <canvas
                ref={canvas}
                tabIndex={0}
                role="img"
                aria-label={`Preview of ${columns} by ${rows} cards. Drag or use the arrow keys to move the picture.`}
                onPointerDown={pointerDown}
                onPointerMove={pointerMove}
                onPointerUp={pointerUp}
                onPointerCancel={pointerEnd}
                onLostPointerCapture={pointerEnd}
                onKeyDown={keyDown}
              />
              <p role="status" className={error ? styles.warning : styles.note}>
                {error || (overlayReady ? "Drag to move the picture. Pinch or use the slider to zoom." : "Updating the card frame…")}
              </p>
            </>
          ) : (
            <label className={styles.empty}>
              Choose artwork to split
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy}
                onChange={(event) => {
                  onChooseArt(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      </div>
    </section>
  );
}
