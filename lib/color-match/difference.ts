/** Perceptual color difference (CIEDE2000). */
import type { Linear } from "./spectrum.ts";

export type Lab = [number, number, number];

export function linearToLab([r, g, b]: Linear): Lab {
  const f = (value: number): number => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

export function deltaE([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  const chromaBoost = (() => {
    const mean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
    return 1 + 0.5 * (1 - Math.sqrt(mean ** 7 / (mean ** 7 + 25 ** 7)));
  })();
  const ap1 = a1 * chromaBoost, ap2 = a2 * chromaBoost;
  const c1 = Math.hypot(ap1, b1), c2 = Math.hypot(ap2, b2);
  const hue = (a: number, b: number): number => (a === 0 && b === 0 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360);
  const h1 = hue(ap1, b1), h2 = hue(ap2, b2);
  const gray = c1 * c2 === 0;

  let turn = gray ? 0 : h2 - h1;
  if (turn > 180) turn -= 360;
  else if (turn < -180) turn += 360;
  const dl = l2 - l1;
  const dc = c2 - c1;
  const dh = 2 * Math.sqrt(c1 * c2) * Math.sin(radians(turn / 2));

  const ml = (l1 + l2) / 2;
  const mc = (c1 + c2) / 2;
  let mh = h1 + h2;
  if (!gray) mh = Math.abs(h1 - h2) > 180 ? (mh < 360 ? mh + 360 : mh - 360) / 2 : mh / 2;

  const t = 1 - 0.17 * Math.cos(radians(mh - 30)) + 0.24 * Math.cos(radians(2 * mh)) + 0.32 * Math.cos(radians(3 * mh + 6)) - 0.2 * Math.cos(radians(4 * mh - 63));
  const sl = 1 + (0.015 * (ml - 50) ** 2) / Math.sqrt(20 + (ml - 50) ** 2);
  const sc = 1 + 0.045 * mc;
  const sh = 1 + 0.015 * mc * t;
  const rt = -2 * Math.sqrt(mc ** 7 / (mc ** 7 + 25 ** 7)) * Math.sin(radians(60 * Math.exp(-(((mh - 275) / 25) ** 2))));

  return Math.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (dh / sh) ** 2 + rt * (dc / sc) * (dh / sh));
}
