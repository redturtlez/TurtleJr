/**
 * The grid downloads: a print-ready PDF, or one 300 PPI PNG per card in a ZIP.
 * Everything is drawn with `drawPiece`, so downloads match the preview. Pieces are made one at a time to limit memory.
 */
import { pngWithPrintDensity } from "../card-creator/print";
import { DEFAULT_SHEET_BLEED, cropMarks, gridGuides, mmToPt, mmToPx, sheetLayout, trimRect, type CardKind, type PaperId, type PlacedCard, type Segment } from "../card-sheet/geometry";
import { drawPiece, type SplitScene } from "./compose";
import { pieceCanvasSize, type ImageSize, type Piece, type SplitGame } from "./geometry";
import { buildZip, type ZipEntry } from "./zip";

export type SplitBleed = 0 | 1 | 2;

export interface SplitJob {
  game: SplitGame & CardKind;
  /** `overlay` must be drawn at the sizes given by `overlaySize`. */
  scene: SplitScene;
  /**
   * The "Every card" frames, by piece name, since each card may have its own text. `clean` is the same frame without
   * small print, used only to extend the card into its bleed.
   */
  pieceOverlays: Map<string, { overlay: CanvasImageSource; clean: CanvasImageSource; underlay?: CanvasImageSource | null; bare?: boolean }> | null;
  /** The game's own bleed treatment for a single framed card (the "Every card" look). */
  framedBleed: (target: HTMLCanvasElement, trim: HTMLCanvasElement, cleanTrim: HTMLCanvasElement | null, bleed: SplitBleed) => void;
}

/** Size to draw the card frame at for printing: one card, or the whole grid for a jumbo card. */
export function overlaySize(scene: Pick<SplitScene, "layout" | "look" | "design">): ImageSize {
  const { layout, look, design } = scene;
  if (look === "every") return pieceCanvasSize(layout);
  const height = mmToPx(layout.heightMm);
  return { width: Math.round((height * design.width) / design.height), height };
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/** Repeats the outermost drawn row and column of `inside` out to the canvas edges. */
function extendEdges(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, inside: { left: number; top: number; right: number; bottom: number }) {
  const left = Math.max(0, Math.ceil(inside.left)),
    top = Math.max(0, Math.ceil(inside.top)),
    right = Math.min(canvas.width, Math.floor(inside.right)),
    bottom = Math.min(canvas.height, Math.floor(inside.bottom)),
    height = bottom - top;
  if (right <= left || height <= 0) return;
  ctx.imageSmoothingEnabled = false;
  if (left > 0) ctx.drawImage(canvas, left, top, 1, height, 0, top, left, height);
  if (right < canvas.width) ctx.drawImage(canvas, right - 1, top, 1, height, right, top, canvas.width - right, height);
  if (top > 0) ctx.drawImage(canvas, 0, top, canvas.width, 1, 0, 0, canvas.width, top);
  if (bottom < canvas.height) ctx.drawImage(canvas, 0, bottom - 1, canvas.width, 1, 0, bottom, canvas.width, canvas.height - bottom);
  ctx.imageSmoothingEnabled = true;
}

/** One card at 300 PPI, with `bleed` millimetres added on every side. */
export function renderPieceCanvas(job: SplitJob, piece: Piece, bleed: SplitBleed): HTMLCanvasElement {
  const own = job.pieceOverlays?.get(piece.name),
    scene = own ? { ...job.scene, overlay: own.overlay, underlay: own.underlay, bare: own.bare } : job.scene,
    { layout, look } = scene;
  const size = pieceCanvasSize(layout),
    full = pieceCanvasSize(layout, bleed);
  const draw = (target: CanvasRenderingContext2D, source: SplitScene, bleedMm: number, canvasSize: ImageSize) => {
    target.save();
    target.scale(canvasSize.width / (piece.widthMm + 2 * bleedMm), canvasSize.height / (piece.heightMm + 2 * bleedMm));
    target.translate(bleedMm, bleedMm);
    drawPiece(target, source, piece, bleedMm);
    target.restore();
  };

  if (look === "every" && scene.overlay) {
    const trim = createCanvas(size.width, size.height);
    draw(trim.ctx, scene, 0, size);
    let clean: HTMLCanvasElement | null = null;
    if (bleed) {
      const copy = createCanvas(size.width, size.height);
      draw(copy.ctx, { ...scene, overlay: own?.clean ?? scene.overlay }, 0, size);
      clean = copy.canvas;
    }
    const target = document.createElement("canvas");
    job.framedBleed(target, trim.canvas, clean, bleed);
    return target;
  }

  const { canvas, ctx } = createCanvas(full.width, full.height);
  draw(ctx, scene, bleed, full);
  if (!bleed) return canvas;
  // Past the jumbo card (or past the picture, for artwork only) there is nothing to draw, so the edge is extended.
  const pixelsPerMm = full.width / (piece.widthMm + 2 * bleed),
    area = look === "jumbo" ? { xMm: 0, yMm: 0, widthMm: layout.widthMm, heightMm: layout.heightMm } : scene.placed;
  const inside = {
    left: (area.xMm - piece.xMm + bleed) * pixelsPerMm,
    top: (area.yMm - piece.yMm + bleed) * pixelsPerMm,
    right: (area.xMm + area.widthMm - piece.xMm + bleed) * pixelsPerMm,
    bottom: (area.yMm + area.heightMm - piece.yMm + bleed) * pixelsPerMm,
  };
  extendEdges(canvas, ctx, inside);
  return canvas;
}

async function encode(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg"): Promise<Uint8Array> {
  const ctx = type === "image/jpeg" ? canvas.getContext("2d") : null;
  if (ctx) {
    // JPEG has no transparency and would turn clear spots black; print them as white paper instead.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
  }
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("Image encoding failed."))), type, 0.95));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  canvas.width = canvas.height = 0; // release the pixels now, which matters on phones
  return bytes;
}

const toBlob = (bytes: Uint8Array, type: string) => new Blob([bytes.slice().buffer], { type });

export async function exportPieceZip(job: SplitJob, bleed: SplitBleed, baseName: string): Promise<Blob> {
  const entries: ZipEntry[] = [];
  for (const piece of job.scene.layout.pieces) {
    const png = await encode(renderPieceCanvas(job, piece, bleed), "image/png");
    entries.push({ name: `${baseName}-${piece.name}.png`, bytes: pngWithPrintDensity(png) });
  }
  return toBlob(buildZip(entries), "application/zip");
}

/** 2 mm bleed leaves less than a printer's margin on US Letter. */
export const pdfFits = (paper: PaperId, bleed: SplitBleed) => bleed < 2 || paper !== "letter";

/**
 * Nine cards a page, in reading order, with the Card Sheet Maker's page layout and cut marks. Without bleed the cards
 * keep their 1 mm layout positions, leaving 2 mm of white paper between them.
 */
export async function exportPiecePdf(job: SplitJob, paper: PaperId, bleed: SplitBleed): Promise<Blob> {
  if (!pdfFits(paper, bleed)) throw new Error("2 mm bleed does not fit US Letter. Choose A4 or less bleed.");
  const { PDFDocument, grayscale } = await import("pdf-lib");
  const document_ = await PDFDocument.create();
  const sheet = sheetLayout(paper, bleed === 2 ? 2 : DEFAULT_SHEET_BLEED);
  const { pieces } = job.scene.layout;
  for (let start = 0; start < pieces.length; start += sheet.cells.length) {
    const page = document_.addPage([mmToPt(sheet.pageWidthMm), mmToPt(sheet.pageHeightMm)]);
    const placed: PlacedCard[] = [];
    for (const [index, piece] of pieces.slice(start, start + sheet.cells.length).entries()) {
      const card = { cell: sheet.cells[index]!, kind: job.game };
      placed.push(card);
      const image = await document_.embedJpg(await encode(renderPieceCanvas(job, piece, bleed), "image/jpeg"));
      const trim = trimRect(sheet, card);
      page.drawImage(image, {
        x: mmToPt(trim.xMm - bleed),
        y: mmToPt(sheet.pageHeightMm - trim.yMm - trim.heightMm - bleed),
        width: mmToPt(trim.widthMm + 2 * bleed),
        height: mmToPt(trim.heightMm + 2 * bleed),
      });
    }
    const lines = (segments: Segment[], gray: number, thickness: number) => {
      for (const s of segments)
        page.drawLine({
          start: { x: mmToPt(s.x1), y: mmToPt(sheet.pageHeightMm - s.y1) },
          end: { x: mmToPt(s.x2), y: mmToPt(sheet.pageHeightMm - s.y2) },
          color: grayscale(gray),
          thickness,
        });
    };
    if (bleed) lines(gridGuides(sheet, placed), 1, 0.24);
    lines(cropMarks(sheet, placed), 0, 0.35);
  }
  return toBlob(await document_.save({ useObjectStreams: false }), "application/pdf");
}
