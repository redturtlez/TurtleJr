/**
 * Geometry for splitting one picture across a grid of cards (see docs/card-grid-splitter.md). The grid is a table
 * measured in millimetres: the cards and the gaps between them. The picture is placed on that table once and every
 * piece shows the area it sits on, so whatever falls in a gap is hidden, like looking through a window frame.
 * A gap of 0 is "edge to edge". Pure functions, no DOM, so they can be tested directly.
 */
import { CARD_KINDS, LOW_PPI_THRESHOLD, MM_PER_INCH, mmToPx } from "../card-sheet/geometry";

export type SplitGame = "pokemon" | "yugioh";
export const MAX_PER_SIDE = 4;
/** The space measured between cards in the owner's binder. */
export const DEFAULT_GAP_MM = 9;
export const MAX_GAP_MM = 20;
export const MAX_ZOOM = 4;

export interface Rect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}
export interface Piece extends Rect {
  column: number;
  row: number;
  /** Row and column counted from 1, for file names, for example "r2-c3". */
  name: string;
}
export interface SplitLayout {
  columns: number;
  rows: number;
  gapMm: number;
  cardWidthMm: number;
  cardHeightMm: number;
  widthMm: number;
  heightMm: number;
  /** Left to right, then top to bottom. */
  pieces: Piece[];
}
export interface ImageSize {
  width: number;
  height: number;
}
/** `x` and `y` run from 0 (left or top of the picture showing) to 1 (right or bottom showing); 0.5 is centered. */
export interface Crop {
  zoom: number;
  x: number;
  y: number;
}
export const DEFAULT_CROP: Crop = { zoom: 1, x: 0.5, y: 0.5 };

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const clamp = (value: number, min: number, max: number) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min);

/** 1 to 4 each way and at least two pieces, so long (4 x 1) and tall (1 x 4) cards are allowed. */
export function isValidGrid(columns: number, rows: number): boolean {
  const side = (value: number) => Number.isInteger(value) && value >= 1 && value <= MAX_PER_SIDE;
  return side(columns) && side(rows) && columns * rows >= 2;
}

/** Reads the typed gap field. Returns null while it is empty, not a number or out of range. */
export function parseGapMm(text: string): number | null {
  const trimmed = text.trim();
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= MAX_GAP_MM ? value : null;
}

export function splitLayout(game: SplitGame, columns: number, rows: number, gapMm: number = DEFAULT_GAP_MM): SplitLayout {
  if (!isValidGrid(columns, rows)) throw new Error("Unsupported grid size.");
  if (!(gapMm >= 0 && gapMm <= MAX_GAP_MM)) throw new Error("Unsupported gap size.");
  const { widthMm: cardWidthMm, heightMm: cardHeightMm } = CARD_KINDS[game];
  const pieces: Piece[] = [];
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++)
      pieces.push({
        column,
        row,
        name: `r${row + 1}-c${column + 1}`,
        xMm: round3(column * (cardWidthMm + gapMm)),
        yMm: round3(row * (cardHeightMm + gapMm)),
        widthMm: cardWidthMm,
        heightMm: cardHeightMm,
      });
  return {
    columns,
    rows,
    gapMm,
    cardWidthMm,
    cardHeightMm,
    widthMm: round3(columns * cardWidthMm + (columns - 1) * gapMm),
    heightMm: round3(rows * cardHeightMm + (rows - 1) * gapMm),
    pieces,
  };
}

/** The jumbo look uses the real card frame on square grids and a simple outer border on the others. */
export const jumboFrameKind = (layout: SplitLayout): "card" | "simple" => (layout.columns === layout.rows ? "card" : "simple");

/**
 * How much wider than a real card the whole table is (1 = same shape). Gaps make even a square grid slightly
 * wider than one card, so a real frame stretched over it is distorted by this factor.
 */
export const frameStretch = (layout: SplitLayout): number => layout.widthMm / layout.heightMm / (layout.cardWidthMm / layout.cardHeightMm);

export const clampCrop = (crop: Crop): Crop => ({ zoom: clamp(crop.zoom, 1, MAX_ZOOM), x: clamp(crop.x, 0, 1), y: clamp(crop.y, 0, 1) });

export interface Placement extends Rect {
  mmPerPixel: number;
  image: ImageSize;
}

/** Where the whole picture sits on the table. At zoom 1 it just covers the table, so no piece is ever left blank. */
export function placeImage(layout: SplitLayout, image: ImageSize, crop: Crop = DEFAULT_CROP): Placement {
  if (!(image.width > 0 && image.height > 0)) throw new Error("Invalid image size.");
  const { zoom, x, y } = clampCrop(crop);
  const mmPerPixel = Math.max(layout.widthMm / image.width, layout.heightMm / image.height) * zoom;
  const widthMm = image.width * mmPerPixel,
    heightMm = image.height * mmPerPixel;
  return { xMm: (layout.widthMm - widthMm) * x, yMm: (layout.heightMm - heightMm) * y, widthMm, heightMm, mmPerPixel, image };
}

const cropAxis = (offsetMm: number, slackMm: number, fallback: number) => (slackMm > 1e-6 ? clamp(-offsetMm / slackMm, 0, 1) : fallback);

/** The crop after dragging the picture by a distance on the table. It stops at the picture's edges. */
export function dragCrop(layout: SplitLayout, image: ImageSize, crop: Crop, dxMm: number, dyMm: number): Crop {
  const current = clampCrop(crop),
    placed = placeImage(layout, image, current);
  return {
    zoom: current.zoom,
    x: cropAxis(placed.xMm + dxMm, placed.widthMm - layout.widthMm, current.x),
    y: cropAxis(placed.yMm + dyMm, placed.heightMm - layout.heightMm, current.y),
  };
}

/** The crop after zooming, keeping the picture under `anchor` (a pinch center or pointer, on the table) in place. */
export function zoomCrop(layout: SplitLayout, image: ImageSize, crop: Crop, zoom: number, anchor = { xMm: layout.widthMm / 2, yMm: layout.heightMm / 2 }): Crop {
  const current = clampCrop(crop),
    before = placeImage(layout, image, current),
    next = clampCrop({ ...current, zoom }),
    after = placeImage(layout, image, next),
    ratio = after.mmPerPixel / before.mmPerPixel;
  return {
    zoom: next.zoom,
    x: cropAxis(anchor.xMm - (anchor.xMm - before.xMm) * ratio, after.widthMm - layout.widthMm, current.x),
    y: cropAxis(anchor.yMm - (anchor.yMm - before.yMm) * ratio, after.heightMm - layout.heightMm, current.y),
  };
}

export const expandRect = (rect: Rect, byMm: number): Rect => ({ xMm: rect.xMm - byMm, yMm: rect.yMm - byMm, widthMm: rect.widthMm + 2 * byMm, heightMm: rect.heightMm + 2 * byMm });

/**
 * `drawImage` arguments that paint the part of the picture under `area` onto a canvas of the given size. `area` may
 * include print bleed: between pieces, and wherever the cropped-off picture continues, the bleed is real picture.
 * Where the picture ends, the destination stops short of the canvas edge and the caller extends the edge pixels.
 */
export function sampleImage(placed: Placement, area: Rect, canvas: ImageSize) {
  const scale = placed.mmPerPixel;
  const axis = (areaStart: number, areaLength: number, imageStart: number, imagePixels: number, canvasPixels: number) => {
    const from = (areaStart - imageStart) / scale,
      length = areaLength / scale,
      start = clamp(from, 0, imagePixels),
      end = clamp(from + length, 0, imagePixels),
      perPixel = canvasPixels / length;
    return { source: start, sourceLength: end - start, dest: (start - from) * perPixel, destLength: (end - start) * perPixel };
  };
  const x = axis(area.xMm, area.widthMm, placed.xMm, placed.image.width, canvas.width),
    y = axis(area.yMm, area.heightMm, placed.yMm, placed.image.height, canvas.height);
  return { sx: x.source, sy: y.source, sw: x.sourceLength, sh: y.sourceLength, dx: x.dest, dy: y.dest, dw: x.destLength, dh: y.destLength };
}

/** Exact pixel size of one piece at 300 PPI, with optional bleed. */
export const pieceCanvasSize = (layout: SplitLayout, bleedMm = 0): ImageSize => ({
  width: mmToPx(layout.cardWidthMm + 2 * bleedMm),
  height: mmToPx(layout.cardHeightMm + 2 * bleedMm),
});

/** Pixels per inch the uploaded picture really has once printed at this size and zoom. */
export const effectivePpi = (placed: Placement): number => MM_PER_INCH / placed.mmPerPixel;
export const isLowResolution = (placed: Placement): boolean => effectivePpi(placed) < LOW_PPI_THRESHOLD;
/** Picture size that prints at 300 PPI at zoom 1, when it has the same shape as the table. */
export const recommendedImageSize = (layout: SplitLayout): ImageSize => ({ width: mmToPx(layout.widthMm), height: mmToPx(layout.heightMm) });

export type SplitLook = "jumbo" | "every";
/** A card's artwork window in its frame's own pixels. `rounded` marks art that fills the whole card. */
export interface ArtDesign {
  width: number;
  height: number;
  region: readonly [number, number, number, number];
  rounded: boolean;
  /** Art fills the whole card with square corners. */
  wholeCard?: boolean;
}

/**
 * The part of the table the picture is fitted to. A jumbo card with a real frame fits it to the (enlarged) artwork
 * window, as on a normal card. Every other case spreads it over the whole table so it stays continuous.
 */
export function pictureArea(layout: SplitLayout, look: SplitLook, design: ArtDesign): Rect {
  if (look === "jumbo" && jumboFrameKind(layout) === "card") {
    const [x, y, width, height] = design.region,
      sx = layout.widthMm / design.width,
      sy = layout.heightMm / design.height;
    return { xMm: x * sx, yMm: y * sy, widthMm: width * sx, heightMm: height * sy };
  }
  return { xMm: 0, yMm: 0, widthMm: layout.widthMm, heightMm: layout.heightMm };
}

/** The layout resized to an area, so `dragCrop` and `zoomCrop` work inside that area. */
export const areaLayout = (layout: SplitLayout, area: Rect): SplitLayout => ({ ...layout, widthMm: area.widthMm, heightMm: area.heightMm });

export function placeImageIn(layout: SplitLayout, area: Rect, image: ImageSize, crop: Crop = DEFAULT_CROP): Placement {
  const placed = placeImage(areaLayout(layout, area), image, crop);
  return { ...placed, xMm: placed.xMm + area.xMm, yMm: placed.yMm + area.yMm };
}
