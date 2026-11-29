import { cardFrame, cellPixels, finalBleedMm, isYugiohKind, mmToPx, modeOfKind, type CardKind, type InputBleed, type SheetBleed } from "./geometry";

/**
 * Builds one print cell (the full cell: a Pokémon card plus the sheet bleed, 300 PPI) from an uploaded card image.
 * The image is the card plus `inputBleed` mm of bleed on every side, so it is scaled to its real physical size
 * (never stretched) and centered; if its proportions differ slightly from the card it is fitted evenly. Every card
 * ends up with exactly the sheet bleed (2 mm for Yu-Gi-Oh): any missing bleed (0 or 1 mm declared) is extended outward from the card's own
 * edge pixels and nothing is added to a card that already has 2 mm. A card smaller than the cell (Yu-Gi-Oh) is
 * centered, and the space beyond its 2 mm bleed is left blank. Runs entirely in the browser; nothing is uploaded.
 */
export function composeCell(source: CanvasImageSource & { width: number; height: number }, kind: CardKind, inputBleed: InputBleed, sheetBleed: SheetBleed): HTMLCanvasElement {
  const g = cellPixels(sheetBleed, modeOfKind(kind));
  const sourceWidth = source.width,
    sourceHeight = source.height;
  if (!(sourceWidth > 0 && sourceHeight > 0)) throw new Error("The image has no size.");

  // An image with more bleed than the cell gives it (a 2 mm Pokémon image on a 1 mm sheet) is cropped evenly to the final bleed first.
  const excess = inputBleed - finalBleedMm(kind, sheetBleed);
  if (excess > 0) {
    const full = cardFrame(kind, inputBleed, sheetBleed),
      cropX = Math.round((excess / full.sourceWidthMm) * sourceWidth),
      cropY = Math.round((excess / full.sourceHeightMm) * sourceHeight);
    if (sourceWidth - 2 * cropX < 2 || sourceHeight - 2 * cropY < 2) throw new Error("The image is too small to crop.");
    const cropped = document.createElement("canvas");
    cropped.width = sourceWidth - 2 * cropX;
    cropped.height = sourceHeight - 2 * cropY;
    const croppedCtx = cropped.getContext("2d");
    if (!croppedCtx) throw new Error("Canvas is unavailable in this browser.");
    croppedCtx.drawImage(source, cropX, cropY, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    return composeCell(cropped, kind, finalBleedMm(kind, sheetBleed) as InputBleed, sheetBleed);
  }

  const frame = cardFrame(kind, inputBleed, sheetBleed);
  const boxWidth = mmToPx(frame.sourceWidthMm),
    boxHeight = mmToPx(frame.sourceHeightMm);
  const scale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight);
  const w = Math.max(2, Math.round(sourceWidth * scale)),
    h = Math.max(2, Math.round(sourceHeight * scale));
  const x = Math.floor((g.width - w) / 2),
    y = Math.floor((g.height - h) / 2);

  const art = document.createElement("canvas");
  art.width = w;
  art.height = h;
  const artCtx = art.getContext("2d");
  if (!artCtx) throw new Error("Canvas is unavailable in this browser.");
  artCtx.imageSmoothingEnabled = true;
  artCtx.imageSmoothingQuality = "high";
  artCtx.drawImage(source, 0, 0, w, h);

  const cell = document.createElement("canvas");
  cell.width = g.width;
  cell.height = g.height;
  const ctx = cell.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable in this browser.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, g.width, g.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // The finished card spans its trim plus exactly 2 mm of bleed, centered; bleed is only extended inside this box.
  const bleedWidth = mmToPx(frame.guideWidthMm),
    bleedHeight = mmToPx(frame.guideHeightMm),
    bleedX = Math.floor((g.width - bleedWidth) / 2),
    bleedY = Math.floor((g.height - bleedHeight) / 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(bleedX, bleedY, bleedWidth, bleedHeight);
  ctx.clip();
  const right = g.width - x - w,
    bottom = g.height - y - h;
  let seal: (() => void) | null = null;
  {
    // The card's own edge is what gets extended (Yu-Gi-Oh TCG/anime and Pokémon alike): the outermost rows/columns of
    // pixels are stretched outward with no smoothing. Rounded cards, and every Pokémon card, continue their outline
    // around the corners; only square-cornered Yu-Gi-Oh cards use the mitered square-corner method.
    ctx.imageSmoothingEnabled = false;
    const alphaAt = (px: number, py: number) => artCtx.getImageData(px, py, 1, 1).data[3] ?? 0;
    // A rounded (or otherwise transparent-cornered) card has see-through corner pixels and an anti-aliased outer ring.
    const rounded = alphaAt(0, 0) < 255 || alphaAt(w - 1, 0) < 255 || alphaAt(0, h - 1) < 255 || alphaAt(w - 1, h - 1) < 255;
    if (rounded || !isYugiohKind(kind)) {
      // Continue the card's own rounded outline outward. Each corner's arc radius is read from where the card turns
      // opaque along that corner's diagonal; every bleed pixel near the corner then takes the color of the card's edge
      // on the line from the arc's center through that pixel. Bevels and lines that run off a corner therefore carry
      // on straight, like a picture frame, and the fill joins the card's own edge and the straight strips with no seam.
      const data = artCtx.getImageData(0, 0, w, h).data;
      const lim = Math.floor(Math.min(w, h) / 2) - 1,
        e = Math.min(3, lim);
      const alphaOf = (ax: number, ay: number) => data[(ay * w + ax) * 4 + 3] ?? 0;
      const radiusOf = (rightSide: boolean, bottomSide: boolean) => {
        // A Pokémon image with opaque corners (white or black behind the rounding) has no alpha to measure the arc by,
        // so its radius is assumed (a little generous: a larger radius only samples slightly deeper into the border).
        if (!isYugiohKind(kind) && alphaOf(rightSide ? w - 1 : 0, bottomSide ? h - 1 : 0) >= 250) return Math.min(lim, Math.round(w * 0.06));
        for (let k = 0; k <= lim; k++) if (alphaOf(rightSide ? w - 1 - k : k, bottomSide ? h - 1 - k : k) >= 250) return Math.max(e + 2, k / (1 - Math.SQRT1_2));
        return lim;
      };
      const radii = { tl: radiusOf(false, false), tr: radiusOf(true, false), bl: radiusOf(false, true), br: radiusOf(true, true) };
      const c = Math.min(lim, Math.ceil(Math.max(radii.tl, radii.tr, radii.bl, radii.br)) + 2);
      ctx.drawImage(art, c, e, w - c * 2, 1, x + c, 0, w - c * 2, y);
      ctx.drawImage(art, c, h - e - 1, w - c * 2, 1, x + c, y + h, w - c * 2, bottom);
      ctx.drawImage(art, e, c, 1, h - c * 2, 0, y + c, x, h - c * 2);
      ctx.drawImage(art, w - e - 1, c, 1, h - c * 2, x + w, y + c, right, h - c * 2);
      // The curved rim of each corner is repainted after the card is placed (see the seal below).
      const rims: Array<{ tile: HTMLCanvasElement; bx: number; by: number }> = [];
      const cornerFill = (bx: number, by: number, bw: number, bh: number, rightSide: boolean, bottomSide: boolean, r: number) => {
        if (bw <= 0 || bh <= 0) return;
        // Color of the card at a position given in the corner's own frame (0,0 = the corner, growing inward).
        const colorAt = (sx: number, sy: number): [number, number, number] => {
          const ax = Math.min(w - 1, Math.max(0, Math.round(rightSide ? w - 1 - sx : sx))),
            ay = Math.min(h - 1, Math.max(0, Math.round(bottomSide ? h - 1 - sy : sy))),
            o = (ay * w + ax) * 4;
          return [data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0];
        };
        const opaqueAt = (sx: number, sy: number) => {
          const ax = Math.round(rightSide ? w - 1 - sx : sx),
            ay = Math.round(bottomSide ? h - 1 - sy : sy);
          return ax >= 0 && ay >= 0 && ax < w && ay < h && alphaOf(ax, ay) >= 250;
        };
        const img = ctx.createImageData(bw, bh),
          rim = ctx.createImageData(bw, bh);
        for (let j = 0; j < bh; j++)
          for (let i = 0; i < bw; i++) {
            const gx = bx + i,
              gy = by + j,
              lx = rightSide ? x + w - 1 - gx : gx - x,
              ly = bottomSide ? y + h - 1 - gy : gy - y;
            let rgb: [number, number, number];
            if (lx < r && ly < r) {
              // Inside the arc's quadrant: follow the ray from the arc's center out through this pixel to the card's edge.
              const vx = lx - r,
                vy = ly - r,
                len = Math.hypot(vx, vy),
                ux = len > 0 ? vx / len : -Math.SQRT1_2,
                uy = len > 0 ? vy / len : -Math.SQRT1_2;
              rgb = colorAt(c, e);
              for (let d = r - e; d >= 0; d--) {
                const sx = r + ux * d,
                  sy = r + uy * d;
                if (opaqueAt(sx, sy)) {
                  rgb = colorAt(sx, sy);
                  break;
                }
              }
            } else if (lx < r) rgb = colorAt(e, ly);
            else if (ly < r) rgb = colorAt(lx, e);
            else rgb = colorAt(lx, ly);
            const o = (j * bw + i) * 4;
            img.data[o] = rgb[0];
            img.data[o + 1] = rgb[1];
            img.data[o + 2] = rgb[2];
            img.data[o + 3] = 255;
            // Card pixels along the curved edge are anti-aliased and keep a trace of whatever color they were blended
            // against (a faint line on the arc). Mark every card pixel that is partly transparent, or within e pixels of
            // the arc, to be repainted from the bleed's own sample, which is the card's color just inside that rim.
            if (lx >= 0 && ly >= 0 && lx < r && ly < r && (alphaOf(rightSide ? w - 1 - lx : lx, bottomSide ? h - 1 - ly : ly) < 250 || Math.hypot(lx - r, ly - r) >= r - e)) {
              rim.data[o] = rgb[0];
              rim.data[o + 1] = rgb[1];
              rim.data[o + 2] = rgb[2];
              rim.data[o + 3] = 255;
            }
          }
        // putImageData ignores the clip, so go through a scratch canvas: the bleed must stop at its 2 mm box.
        const tile = document.createElement("canvas");
        tile.width = bw;
        tile.height = bh;
        const tileCtx = tile.getContext("2d");
        if (!tileCtx) throw new Error("Canvas is unavailable in this browser.");
        tileCtx.putImageData(img, 0, 0);
        ctx.drawImage(tile, bx, by);
        const rimTile = document.createElement("canvas");
        rimTile.width = bw;
        rimTile.height = bh;
        const rimCtx = rimTile.getContext("2d");
        if (!rimCtx) throw new Error("Canvas is unavailable in this browser.");
        rimCtx.putImageData(rim, 0, 0);
        rims.push({ tile: rimTile, bx, by });
      };
      cornerFill(0, 0, x + c, y + c, false, false, radii.tl);
      cornerFill(x + w - c, 0, right + c, y + c, true, false, radii.tr);
      cornerFill(0, y + h - c, x + c, bottom + c, false, true, radii.bl);
      cornerFill(x + w - c, y + h - c, right + c, bottom + c, true, true, radii.br);
      // The card's own outermost few pixels are anti-aliased and differ from the bleed, which leaves a visible seam.
      // Once the card is placed, repaint that thin ring from the same sample the bleed uses (about 0.25 mm, inside the trim tolerance).
      seal = () => {
        ctx.drawImage(art, c, e, w - c * 2, 1, x + c, y, w - c * 2, e);
        ctx.drawImage(art, c, h - e - 1, w - c * 2, 1, x + c, y + h - e, w - c * 2, e);
        ctx.drawImage(art, e, c, 1, h - c * 2, x, y + c, e, h - c * 2);
        ctx.drawImage(art, w - e - 1, c, 1, h - c * 2, x + w - e, y + c, e, h - c * 2);
        for (const { tile, bx, by } of rims) ctx.drawImage(tile, bx, by);
      };
    } else {
      // The card's outermost pixels often carry a thin edge line, so everything is sampled a few pixels inside the
      // edge (as for rounded cards) and, once the card is placed, its outer ring is repainted from the same samples.
      const e = Math.min(3, Math.floor(Math.min(w, h) / 2) - 1),
        m = Math.min(e + 3, Math.floor(Math.min(w, h) / 2) - 1);
      ctx.drawImage(art, m, e, w - m * 2, 1, x + m, 0, w - m * 2, y);
      ctx.drawImage(art, m, h - e - 1, w - m * 2, 1, x + m, y + h, w - m * 2, bottom);
      ctx.drawImage(art, e, m, 1, h - m * 2, 0, y + m, x, h - m * 2);
      ctx.drawImage(art, w - e - 1, m, 1, h - m * 2, x + w, y + m, right, h - m * 2);
      // Square corners are mitered like a picture frame: the top/bottom edge's color on one side of the 45° diagonal
      // from the card's corner and the side edge's color on the other, so a bevel line that runs off the corner carries
      // on outward. With both edges alike the corner is flat. Each block also covers the card's outer ring, and ends exactly where the straight strips begin so the two join without a line.
      const sample = (ax: number, ay: number): [number, number, number] => {
        const d = artCtx.getImageData(ax, ay, 1, 1).data;
        return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
      };
      const miterCorner = (bx: number, by: number, bw: number, bh: number, rightSide: boolean, bottomSide: boolean) => {
        if (bw <= 0 || bh <= 0) return;
        const horizontal = sample(rightSide ? w - 1 - m : m, bottomSide ? h - 1 - e : e),
          vertical = sample(rightSide ? w - 1 - e : e, bottomSide ? h - 1 - m : m);
        const img = ctx.createImageData(bw, bh);
        for (let j = 0; j < bh; j++)
          for (let i = 0; i < bw; i++) {
            const gx = bx + i,
              gy = by + j,
              hu = rightSide ? gx - (x + w - 1) : x - gx,
              vv = bottomSide ? gy - (y + h - 1) : y - gy,
              wb = Math.min(1, Math.max(0, (hu - vv) / 2 + 0.5)),
              o = (j * bw + i) * 4;
            for (let k = 0; k < 3; k++) img.data[o + k] = Math.round((horizontal[k] ?? 0) * (1 - wb) + (vertical[k] ?? 0) * wb);
            // Deep inside the card (past its outer ring) the card's own pixels are kept.
            img.data[o + 3] = hu <= -e && vv <= -e ? 0 : 255;
          }
        // putImageData ignores the clip, so go through a scratch canvas: the bleed must stop at its 2 mm box.
        const tile = document.createElement("canvas");
        tile.width = bw;
        tile.height = bh;
        const tileCtx = tile.getContext("2d");
        if (!tileCtx) throw new Error("Canvas is unavailable in this browser.");
        tileCtx.putImageData(img, 0, 0);
        ctx.drawImage(tile, bx, by);
      };
      seal = () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bleedX, bleedY, bleedWidth, bleedHeight);
        ctx.clip();
        ctx.drawImage(art, m, e, w - m * 2, 1, x + m, y, w - m * 2, e);
        ctx.drawImage(art, m, h - e - 1, w - m * 2, 1, x + m, y + h - e, w - m * 2, e);
        ctx.drawImage(art, e, m, 1, h - m * 2, x, y + m, e, h - m * 2);
        ctx.drawImage(art, w - e - 1, m, 1, h - m * 2, x + w - e, y + m, e, h - m * 2);
        miterCorner(0, 0, x + m, y + m, false, false);
        miterCorner(x + w - m, 0, right + m, y + m, true, false);
        miterCorner(0, y + h - m, x + m, bottom + m, false, true);
        miterCorner(x + w - m, y + h - m, right + m, bottom + m, true, true);
        ctx.restore();
      };
    }
  }
  ctx.restore();

  ctx.drawImage(art, x, y);
  if (seal) (seal as () => void)();
  return cell;
}

/** Duplicates a finished cell so the same card can be placed in more than one slot. */
export function cloneCell(cell: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = cell.width;
  copy.height = cell.height;
  const ctx = copy.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable in this browser.");
  ctx.drawImage(cell, 0, 0);
  return copy;
}

/** JPEG bytes for one cell, for embedding in the PDF. */
export async function cellToJpeg(cell: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => cell.toBlob((value) => (value ? resolve(value) : reject(new Error("Image encoding failed."))), "image/jpeg", 0.95));
  return new Uint8Array(await blob.arrayBuffer());
}
