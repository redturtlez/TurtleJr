'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { inBox, panArt, zoomArt, type ArtBox, type ArtPosition } from '../../../lib/card-creator/art-drag';

/** One draggable picture on the preview. `box` is its window in the canvas's own pixels. */
export type DragTarget = {
  box: ArtBox;
  art: { width: number; height: number };
  position: ArtPosition;
  onChange: (position: ArtPosition) => void;
};
type Point = { x: number; y: number };

/**
 * Drag to move and pinch to zoom artwork directly on a preview canvas, with mouse, pen or touch. Only a press that
 * starts on artwork is captured, so swiping anywhere else on the page still scrolls it. The first matching target wins.
 */
export function useArtDrag(canvas: RefObject<HTMLCanvasElement | null>, targets: DragTarget[]) {
  const latest = useRef(targets);
  useEffect(() => {
    latest.current = targets;
  });
  const active = targets.length > 0;

  useEffect(() => {
    const element = canvas.current;
    if (!element || !active) return;
    const pointers = new Map<number, Point>();
    let drag: DragTarget | null = null;

    const toCanvas = (clientX: number, clientY: number): Point => {
      const bounds = element.getBoundingClientRect();
      return { x: (clientX - bounds.left) * (element.width / bounds.width), y: (clientY - bounds.top) * (element.height / bounds.height) };
    };
    const hit = (point: Point) => latest.current.find((target) => inBox(target.box, point.x, point.y));

    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const point = toCanvas(event.clientX, event.clientY);
      if (!drag) {
        const found = hit(point);
        if (!found) return;
        drag = { ...found };
      }
      pointers.set(event.pointerId, point);
      element.setPointerCapture(event.pointerId);
      element.style.cursor = 'grabbing';
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      const point = toCanvas(event.clientX, event.clientY), previous = pointers.get(event.pointerId);
      if (!drag || !previous) {
        element.style.cursor = hit(point) ? 'grab' : '';
        return;
      }
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      pointers.set(event.pointerId, point);
      if (!other) drag.position = panArt(drag.box, drag.art, drag.position, point.x - previous.x, point.y - previous.y);
      else {
        const before = Math.hypot(previous.x - other.x, previous.y - other.y), after = Math.hypot(point.x - other.x, point.y - other.y);
        if (before < 1) return;
        drag.position = zoomArt(drag.box, drag.art, drag.position, drag.position.zoom * (after / before),
          (point.x + other.x) / 2 - drag.box.x, (point.y + other.y) / 2 - drag.box.y);
      }
      drag.onChange(drag.position);
    };
    const end = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size) return;
      drag = null;
      element.style.cursor = '';
    };
    // Stops the page scrolling or zooming, but only for touches that are moving artwork.
    const touch = (event: TouchEvent) => {
      if (event.cancelable && (drag || [...event.changedTouches].some((item) => hit(toCanvas(item.clientX, item.clientY))))) event.preventDefault();
    };

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
    element.addEventListener('touchstart', touch, { passive: false });
    element.addEventListener('touchmove', touch, { passive: false });
    element.style.userSelect = 'none';
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', end);
      element.removeEventListener('pointercancel', end);
      element.removeEventListener('touchstart', touch);
      element.removeEventListener('touchmove', touch);
      element.style.cursor = '';
    };
  }, [canvas, active]);
}
