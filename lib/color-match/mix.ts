/**
 * Predicts paint mixtures with Kubelka-Munk theory and searches for dab recipes.
 *
 * Assumption: a paint's strength in a mix follows from how light it is (lighter
 * paints scatter more). Real pigments vary, so recipes are a starting point.
 */
import { toLinear, toSrgb, type Rgb } from "./color.ts";
import { deltaE, linearToLab, type Lab } from "./difference.ts";
import { reflectanceFor, spectrumToLinear, type Linear } from "./spectrum.ts";

export const MAX_DABS = 8;
export const MAX_PAINTS_PER_RECIPE = 3;
/** Three-paint recipes are limited to the most promising paints to stay fast on a phone. */
const TRIPLE_POOL = 20;

export type Paintlike = { id: string; name: string; rgb: Rgb };
export type Part = { id: string; name: string; dabs: number };
export type Recipe = { parts: Part[]; rgb: Rgb; difference: number };

export type Prepared = Paintlike & { absorption: Float64Array; strength: number };

const cache = new Map<string, { absorption: Float64Array; strength: number }>();

export function prepare(paint: Paintlike): Prepared {
  const key = paint.rgb.join();
  let data = cache.get(key);
  if (!data) {
    const linear = paint.rgb.map(toLinear) as Linear;
    const absorption = reflectanceFor(linear).map((r) => (1 - r) ** 2 / (2 * r));
    const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    data = { absorption, strength: Math.sqrt(Math.max(luminance, 0.02)) };
    cache.set(key, data);
  }
  return { ...paint, ...data };
}

export function mixLinear(paints: Prepared[], dabs: number[]): Linear {
  const reflectance = new Float64Array(paints[0]!.absorption.length);
  let total = 0;
  paints.forEach((paint, index) => { total += dabs[index]! * paint.strength; });
  for (let band = 0; band < reflectance.length; band += 1) {
    let ks = 0;
    for (let index = 0; index < paints.length; index += 1) ks += dabs[index]! * paints[index]!.strength * paints[index]!.absorption[band]!;
    ks /= total;
    reflectance[band] = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
  }
  return spectrumToLinear(reflectance);
}

export const toRgb = (linear: Linear): Rgb => [toSrgb(linear[0]), toSrgb(linear[1]), toSrgb(linear[2])];

export function predictMix(paints: Paintlike[], dabs: number[]): Rgb {
  return toRgb(mixLinear(paints.map(prepare), dabs));
}

/** Every split into `count` whole dabs, skipping multiples such as 2:2 (same color as 1:1). */
function ratios(count: number): number[][] {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const results: number[][] = [];
  const build = (prefix: number[], left: number) => {
    if (prefix.length === count) {
      if (prefix.reduce(gcd) === 1) results.push(prefix);
      return;
    }
    for (let dabs = 1; dabs <= left - (count - prefix.length - 1); dabs += 1) build([...prefix, dabs], left - dabs);
  };
  build([], MAX_DABS);
  return results;
}

export function combinations<T>(items: T[], count: number, start = 0): T[][] {
  if (count === 0) return [[]];
  const results: T[][] = [];
  for (let index = start; index <= items.length - count; index += 1) {
    for (const rest of combinations(items, count - 1, index + 1)) results.push([items[index]!, ...rest]);
  }
  return results;
}

type Candidate = { paints: Prepared[]; dabs: number[]; difference: number; score: number; linear: Linear };

function bestRatio(paints: Prepared[], splits: number[][], target: Lab): Candidate {
  let best: Candidate | undefined;
  for (const dabs of splits) {
    const linear = mixLinear(paints, dabs);
    const difference = deltaE(linearToLab(linear), target);
    // Prefer fewer paints and dabs when the colors are about equally close.
    const score = difference + 0.6 * (paints.length - 1) + 0.04 * dabs.reduce((sum, value) => sum + value, 0);
    if (!best || score < best.score) best = { paints, dabs, difference, score, linear };
  }
  return best!;
}

/** The best recipes for a target color, at most one per set of paints, best first. */
export function findRecipes(shelf: Paintlike[], target: Rgb, limit = 3): Recipe[] {
  const goal = linearToLab(target.map(toLinear) as Linear);
  const paints = shelf.map(prepare);
  const found: Candidate[] = [];
  const usefulness = new Map<string, number>();

  for (let count = 1; count <= Math.min(MAX_PAINTS_PER_RECIPE, paints.length); count += 1) {
    const splits = ratios(count);
    const pool = count < 3 ? paints : [...paints].sort((a, b) => usefulness.get(a.id)! - usefulness.get(b.id)!).slice(0, TRIPLE_POOL);
    for (const set of combinations(pool, count)) {
      const candidate = bestRatio(set, splits, goal);
      found.push(candidate);
      for (const paint of set) usefulness.set(paint.id, Math.min(usefulness.get(paint.id) ?? Infinity, candidate.difference));
    }
  }

  return found
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((candidate) => ({
      parts: candidate.paints.map((paint, index) => ({ id: paint.id, name: paint.name, dabs: candidate.dabs[index]! })).sort((a, b) => b.dabs - a.dabs),
      rgb: toRgb(candidate.linear),
      difference: candidate.difference,
    }));
}

/** Whether owning plain white or black would bring a poor match noticeably closer. */
export function helpfulAddition(shelf: Paintlike[], target: Rgb, current: number): "white" | "black" | null {
  const extras = [
    { name: "white", rgb: [237, 237, 237] as Rgb },
    { name: "black", rgb: [30, 30, 30] as Rgb },
  ] as const;
  let helpful: "white" | "black" | null = null;
  let closest = current - 3;
  for (const extra of extras) {
    const [recipe] = findRecipes([...shelf, { id: `extra-${extra.name}`, name: extra.name, rgb: extra.rgb }], target, 1);
    if (recipe && recipe.difference < closest) {
      helpful = extra.name;
      closest = recipe.difference;
    }
  }
  return helpful;
}

export function closeness(difference: number): { label: string; reachable: boolean } {
  if (difference <= 2) return { label: "Very close", reachable: true };
  if (difference <= 5) return { label: "Close", reachable: true };
  if (difference <= 10) return { label: "Noticeably different", reachable: true };
  return { label: "Far off", reachable: false };
}
