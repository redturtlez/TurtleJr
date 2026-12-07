/**
 * Draws one piece of a split grid. All drawing is in millimetres with the origin at the piece's top left corner, so
 * the on-screen preview and (later) the 300 PPI downloads share this code and differ only in the canvas scale.
 */
import { expandRect, jumboFrameKind, sampleImage, type ArtDesign, type Piece, type Placement, type Rect, type SplitLayout, type SplitLook } from "./geometry";

/** Rounded corner of a physical card, used for the on-screen preview. */
export const CARD_CORNER_MM = 3;

/** The four corners of the simple border used by uneven jumbo grids. Any may be empty. */
export interface SplitDetails {
  title: string;
  titleRight: string;
  footer: string;
  footerRight: string;
}
export interface SplitScene {
  layout: SplitLayout;
  look: SplitLook;
  art: CanvasImageSource;
  placed: Placement;
  area: Rect;
  design: ArtDesign;
  /** The card frame and text with a transparent art window; null for artwork only and for the simple border. */
  overlay: CanvasImageSource | null;
  /** What the frame has beneath the artwork, seen through transparent parts of the picture. */
  underlay?: CanvasImageSource | null;
  /** The frame is only a border, so the picture fills the whole card. */
  bare?: boolean;
  /** That border's width, as a share of a card's width. */
  borderShare: number;
  details: SplitDetails;
  fontFamily: string;
}

/** Paints the picture into `box` (piece coordinates), which sits `offset` millimetres into the table. */
function paintArt(ctx: CanvasRenderingContext2D, scene: SplitScene, box: Rect, offset: { xMm: number; yMm: number }) {
  const s = sampleImage(scene.placed, { ...box, xMm: box.xMm + offset.xMm, yMm: box.yMm + offset.yMm }, { width: box.widthMm, height: box.heightMm });
  if (s.sw > 0 && s.sh > 0) ctx.drawImage(scene.art, s.sx, s.sy, s.sw, s.sh, box.xMm + s.dx, box.yMm + s.dy, s.dw, s.dh);
}

/** One card (or one jumbo card) covering `card`: artwork clipped to its window, then the frame over it. */
function paintFramed(ctx: CanvasRenderingContext2D, scene: SplitScene, card: Rect, offset: { xMm: number; yMm: number }) {
  const { design, overlay } = scene;
  const [x, y, width, height] = scene.bare ? [0, 0, design.width, design.height] : design.region,
    sx = card.widthMm / design.width,
    sy = card.heightMm / design.height;
  if (scene.underlay) ctx.drawImage(scene.underlay, card.xMm, card.yMm, card.widthMm, card.heightMm);
  const window = { xMm: card.xMm + x * sx, yMm: card.yMm + y * sy, widthMm: width * sx, heightMm: height * sy };
  ctx.save();
  ctx.beginPath();
  if (design.rounded && !scene.bare) ctx.roundRect(card.xMm + sx, card.yMm + sy, card.widthMm - 2 * sx, card.heightMm - 2 * sy, 35 * sx);
  else ctx.rect(window.xMm, window.yMm, window.widthMm, window.heightMm);
  ctx.clip();
  paintArt(ctx, scene, window, offset);
  ctx.restore();
  if (overlay) ctx.drawImage(overlay, card.xMm, card.yMm, card.widthMm, card.heightMm);
}

/**
 * Draws the card's own border around the whole grid. The corners keep their shape and only the edges stretch, so it
 * suits long and tall grids as well as square ones.
 */
function paintRing(ctx: CanvasRenderingContext2D, ring: HTMLCanvasElement, share: number, layout: SplitLayout) {
  const { widthMm: width, heightMm: height, cardWidthMm, cardHeightMm } = layout;
  const border = Math.max(2.5, share * Math.min(width, (height * cardWidthMm) / cardHeightMm));
  // The corner pieces include the rounded inside corner, which reaches 1.7 border widths in.
  const from = Math.ceil(share * ring.width * 1.8),
    to = (from * border) / (share * ring.width),
    overlap = 0.05;
  const spans = (length: number, cut: number) => [
    [0, cut],
    [cut, length - 2 * cut],
    [length - cut, cut],
  ];
  const sourceX = spans(ring.width, from),
    sourceY = spans(ring.height, from),
    targetX = spans(width, to),
    targetY = spans(height, to);
  // Edges first, then corners over their ends.
  for (const [column, row] of [[1, 0], [1, 2], [0, 1], [2, 1], [0, 0], [2, 0], [0, 2], [2, 2]] as const) {
    const [sx, sw] = sourceX[column]!,
      [sy, sh] = sourceY[row]!,
      [dx, dw] = targetX[column]!,
      [dy, dh] = targetY[row]!;
    ctx.drawImage(ring, sx!, sy!, sw!, sh!, dx! - (column === 1 ? overlap : 0), dy! - (row === 1 ? overlap : 0), dw! + (column === 1 ? 2 * overlap : 0), dh! + (row === 1 ? 2 * overlap : 0));
  }
  return border;
}

/** The title and details in the corners, outlined so they read over any picture. */
function paintLabels(ctx: CanvasRenderingContext2D, scene: SplitScene, border: number) {
  const { widthMm: width, heightMm: height } = scene.layout,
    short = Math.min(width, height),
    font = Math.min(18, Math.max(5.5, short * 0.085)),
    inset = border + font * 0.45;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = font * 0.16;
  ctx.strokeStyle = "#111";
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${font}px ${scene.fontFamily}`;
  const write = (text: string, x: number, y: number, align: CanvasTextAlign, maxWidth: number) => {
    if (!text || maxWidth <= 0) return;
    ctx.textAlign = align;
    ctx.strokeText(text, x, y, maxWidth);
    ctx.fillText(text, x, y, maxWidth);
  };
  const line = (left: string, right: string, y: number) => {
    const space = width - 2 * inset,
      rightWidth = right ? Math.min(ctx.measureText(right).width, space * 0.45) : 0;
    write(right, width - inset, y, "right", rightWidth);
    write(left, inset, y, "left", space - rightWidth - (right ? font * 0.4 : 0));
  };
  const { title, titleRight, footer, footerRight } = scene.details;
  line(title, titleRight, inset + font * 0.8);
  line(footer, footerRight, height - inset);
  ctx.restore();
}

/** `bleedMm` widens artwork-only pieces; the other looks already draw everything that exists around a piece. */
export function drawPiece(ctx: CanvasRenderingContext2D, scene: SplitScene, piece: Piece, bleedMm = 0) {
  const { layout, look } = scene;
  if (look === "every") {
    const card = { xMm: 0, yMm: 0, widthMm: piece.widthMm, heightMm: piece.heightMm };
    if (scene.overlay) paintFramed(ctx, scene, card, piece);
    else paintArt(ctx, scene, expandRect(card, bleedMm), piece);
    return;
  }
  ctx.save();
  ctx.translate(-piece.xMm, -piece.yMm);
  const table = { xMm: 0, yMm: 0, widthMm: layout.widthMm, heightMm: layout.heightMm },
    origin = { xMm: 0, yMm: 0 };
  // `bare` here means the overlay is just the border: the border-only look, and every uneven grid.
  if (jumboFrameKind(layout) === "card" && !scene.bare) paintFramed(ctx, scene, table, origin);
  else {
    paintArt(ctx, scene, table, origin);
    if (scene.overlay) paintLabels(ctx, scene, paintRing(ctx, scene.overlay as HTMLCanvasElement, scene.borderShare, layout));
  }
  ctx.restore();
}

/**
 * Clears everything but a border `share` of the card's width wide, in place. `coverBadge` is for Pokémon, whose stage
 * badge reaches into the left border: the clean row just above it is carried down over it.
 */
export function keepBorderOnly(frame: HTMLCanvasElement, share: number, coverBadge = false) {
  const ctx = frame.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  const border = Math.round(frame.width * share);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (coverBadge) {
    const from = Math.round(frame.height * 0.032),
      to = Math.round(frame.height * 0.095);
    ctx.clearRect(0, from + 1, border, to - from - 1);
    ctx.drawImage(frame, 0, from, border, 1, 0, from + 1, border, to - from - 1);
  }
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  // A tight inside corner, so no card-type colour or badge is left tucked into it.
  ctx.roundRect(border, border, frame.width - 2 * border, frame.height - 2 * border, border * 0.3);
  ctx.fill();
  ctx.restore();
}

/**
 * A frame enlarged over several cards has corners several times rounder than a real card. This continues the border
 * outward into square corners, so the card's own corner cut is the only rounding. Only the softened rim and what lies
 * outside the curve change, each pixel taking the color straight inward from it, so there is no join or seam.
 * It edits `frame` in place.
 */
export function squareFrameCorners(frame: HTMLCanvasElement) {
  const ctx = frame.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  const { width, height } = frame,
    rim = Math.max(2, Math.round(width * 0.003));
  // Measure the frame's own corner along the diagonal; for a quarter circle the gap there is radius * (1 - 1/sqrt 2).
  const probe = Math.round(width * 0.05),
    diagonal = ctx.getImageData(0, 0, probe, probe).data;
  let gap = 0;
  while (gap < probe - 1 && diagonal[(gap * probe + gap) * 4 + 3]! < 128) gap++;
  const radius = Math.min(Math.round(width * 0.1), Math.max(Math.round(width * 0.03), Math.ceil(gap * 3.5) + rim)),
    keep = radius - rim;
  const strips = [
    [0, 0, width, radius],
    [0, height - radius, width, radius],
    [0, radius, radius, height - 2 * radius],
    [width - radius, radius, radius, height - 2 * radius],
  ] as const;
  for (const [left, top, stripWidth, stripHeight] of strips) {
    const image = ctx.getImageData(left, top, stripWidth, stripHeight),
      original = new Uint8ClampedArray(image.data);
    for (let row = 0; row < stripHeight; row++) {
      for (let column = 0; column < stripWidth; column++) {
        const x = left + column + 0.5,
          y = top + row + 0.5,
          centerX = Math.min(width - radius, Math.max(radius, x)),
          centerY = Math.min(height - radius, Math.max(radius, y)),
          distance = Math.hypot(x - centerX, y - centerY);
        if (distance <= keep) continue;
        const sampleX = Math.floor(centerX + ((x - centerX) * keep) / distance) - left,
          sampleY = Math.floor(centerY + ((y - centerY) * keep) / distance) - top,
          from = (sampleY * stripWidth + sampleX) * 4,
          to = (row * stripWidth + column) * 4;
        image.data[to] = original[from]!;
        image.data[to + 1] = original[from + 1]!;
        image.data[to + 2] = original[from + 2]!;
        image.data[to + 3] = original[from + 3]!;
      }
    }
    ctx.putImageData(image, left, top);
  }
}
