/** Color math for the paint matcher. Averaging and white correction happen in linear light. */

/** sRGB channels, integers 0-255. */
export type Rgb = [number, number, number];

export type PatchSample = {
  rgb: Rgb;
  /** Share of pixels with at least one maxed-out channel: glare or overexposure. */
  clipped: number;
  /** Standard deviation of lightness (L*) across the patch. */
  spread: number;
};

export type SampleWarning = { message: string; blocking: boolean };

/** Linear reflectance assigned to the matte white primer in every photo. */
export const WHITE_TARGET = 0.85;

export function toLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function toSrgb(linear: number): number {
  const value = Math.min(1, Math.max(0, linear));
  const encoded = value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255);
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function lightness(y: number): number {
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}

export function toHex(rgb: Rgb): string {
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function fromHex(hex: string): Rgb {
  const channel = (start: number): number => Number.parseInt(hex.slice(start, start + 2), 16) || 0;
  return [channel(1), channel(3), channel(5)];
}

/**
 * Averages the circle around (x, y) in RGBA pixel data. The darkest and brightest
 * tenths are dropped so specks, print dots and small highlights do not skew it.
 */
export function samplePatch(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, radius: number): PatchSample | null {
  const pixels: { r: number; g: number; b: number; y: number }[] = [];
  let clipped = 0;
  for (let py = Math.max(0, Math.floor(y - radius)); py <= Math.min(height - 1, Math.ceil(y + radius)); py += 1) {
    for (let px = Math.max(0, Math.floor(x - radius)); px <= Math.min(width - 1, Math.ceil(x + radius)); px += 1) {
      if ((px - x) ** 2 + (py - y) ** 2 > radius ** 2) continue;
      const index = (py * width + px) * 4;
      if ((data[index + 3] ?? 0) < 255) continue;
      const [sr = 0, sg = 0, sb = 0] = [data[index], data[index + 1], data[index + 2]];
      if (Math.max(sr, sg, sb) >= 254) clipped += 1;
      const r = toLinear(sr), g = toLinear(sg), b = toLinear(sb);
      pixels.push({ r, g, b, y: luminance(r, g, b) });
    }
  }
  if (pixels.length === 0) return null;

  pixels.sort((a, b) => a.y - b.y);
  const trim = Math.floor(pixels.length * 0.1);
  const kept = pixels.slice(trim, pixels.length - trim);
  const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
  const levels = kept.map((pixel) => lightness(pixel.y));
  const meanLevel = mean(levels);

  return {
    rgb: [toSrgb(mean(kept.map((p) => p.r))), toSrgb(mean(kept.map((p) => p.g))), toSrgb(mean(kept.map((p) => p.b)))],
    clipped: clipped / pixels.length,
    spread: Math.sqrt(mean(levels.map((level) => (level - meanLevel) ** 2))),
  };
}

/** Removes the lighting's brightness and color cast, using a sample of the white primer. */
export function correctForWhite(sample: Rgb, white: Rgb): Rgb {
  const channel = (index: 0 | 1 | 2): number => toSrgb(toLinear(sample[index]) * (WHITE_TARGET / Math.max(toLinear(white[index]), 0.001)));
  return [channel(0), channel(1), channel(2)];
}

export function whiteWarnings(sample: PatchSample): SampleWarning[] {
  const warnings: SampleWarning[] = [];
  const linear = sample.rgb.map(toLinear);
  const [r = 0, g = 0, b = 0] = linear;
  if (sample.clipped > 0.5) warnings.push({ message: "The white is blown out. Retake with less light or no glare.", blocking: true });
  else if (luminance(r, g, b) < 0.15) warnings.push({ message: "That spot is too dark to be your white primer. Tap the primer, or retake in brighter light.", blocking: true });
  else if (Math.min(...linear) < Math.max(...linear) * 0.5) warnings.push({ message: "That spot is strongly colored. Tap bare white primer.", blocking: true });
  else if (sample.clipped > 0.05) warnings.push({ message: "Some glare on the white. Tilting the card slightly may help.", blocking: false });
  if (sample.spread > 6) warnings.push({ message: "The white spot is uneven. Tap a flat, clean area.", blocking: false });
  return warnings;
}

export function paintWarnings(sample: PatchSample): SampleWarning[] {
  const warnings: SampleWarning[] = [];
  if (sample.clipped > 0.2) warnings.push({ message: "Glare or overexposure on this spot. The color may read too light.", blocking: false });
  if (sample.spread > 6) warnings.push({ message: "This spot is uneven. Tap the middle of the dab, away from edges.", blocking: false });
  return warnings;
}
