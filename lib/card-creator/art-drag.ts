/**
 * Dragging and pinching artwork that "covers" a window. `x` and `y` (0 to 1) say which part of the overflow is shown,
 * matching the crop sliders; `zoom` is 1 to 4. All lengths share one unit (preview canvas pixels).
 */
export type ArtPosition = { x: number; y: number; zoom: number };
export type ArtBox = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const coverScale = (box: Size, art: Size, zoom: number) => Math.max(box.width / art.width, box.height / art.height) * zoom;

export function inBox(box: ArtBox, x: number, y: number): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

/** Moves the picture with the pointer. An axis with nothing hidden stays where it is. */
export function panArt(box: Size, art: Size, position: ArtPosition, dx: number, dy: number): ArtPosition {
  const scale = coverScale(box, art, position.zoom);
  const axis = (value: number, delta: number, hidden: number) => (hidden > 0.5 ? clamp(value - delta / hidden, 0, 1) : value);
  return { x: axis(position.x, dx, art.width * scale - box.width), y: axis(position.y, dy, art.height * scale - box.height), zoom: position.zoom };
}

/** Zooms while keeping the picture point under `anchorX`/`anchorY` (measured from the box's corner) in place. */
export function zoomArt(box: Size, art: Size, position: ArtPosition, zoom: number, anchorX: number, anchorY: number): ArtPosition {
  const next = clamp(zoom, 1, 4), before = coverScale(box, art, position.zoom), after = coverScale(box, art, next);
  const axis = (value: number, anchor: number, length: number, window: number) => {
    const point = (anchor + (length * before - window) * value) / before, hidden = length * after - window;
    return hidden > 0.5 ? clamp((point * after - anchor) / hidden, 0, 1) : value;
  };
  return { x: axis(position.x, anchorX, art.width, box.width), y: axis(position.y, anchorY, art.height, box.height), zoom: next };
}
