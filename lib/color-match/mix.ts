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

/** Matte black acrylic. Cameras often read it as a much lighter gray. */
const TRUE_BLACK: Rgb = [30, 30, 30];
/** Titanium white on primer. Lighting often reads it darker or tinted. */
const TRUE_WHITE: Rgb = [237, 237, 237];
/** Black pigment overwhelms a mix: several times stronger than white, and far more than other dark paints. */
const BLACK_STRENGTH = 5;
/** Black can be dosed by less than a whole dab. */
const TOUCHES = [0.125, 0.25, 0.5];
/** A score penalty, so black is only suggested when it clearly helps. It cannot be taken back out. */
const BLACK_PENALTY = 1;
/** A score penalty, so part-dabs are only suggested when they clearly help. */
export const TOUCH_PENALTY = 0.3;

/** A paint is treated as black when its name says so, such as "Mars Black". */
export const isBlack = (paint: Pick<Paintlike, "name">): boolean => /\bblack\b/i.test(paint.name);

export const isWhite = (paint: Pick<Paintlike, "name">): boolean => !isBlack(paint) && /\bwhite\b/i.test(paint.name);

/** The color to mix with. Paints named black or white use a standard color, whatever the photo showed. */
export function effectiveRgb(paint: Pick<Paintlike, "name" | "rgb">): Rgb {
  if (isBlack(paint)) return TRUE_BLACK;
  return isWhite(paint) ? TRUE_WHITE : paint.rgb;
}

/** Every way to give each paint some dabs without the total passing `max`. */
export function splits(potent: boolean[], max: number): number[][] {
  let results: number[][] = [[]];
  potent.forEach((strong, index) => {
    const amounts = [...(strong ? TOUCHES : []), ...Array.from({ length: max }, (_, dab) => dab + 1)];
    // Leave at least the smallest amount for each paint still to come.
    const reserve = potent.slice(index + 1).reduce((sum, later) => sum + (later ? TOUCHES[0]! : 1), 0);
    results = results.flatMap((prefix) => {
      const used = prefix.reduce((sum, value) => sum + value, 0);
      return amounts.filter((amount) => used + amount + reserve <= max).map((amount) => [...prefix, amount]);
    });
  });
  return results;
}

export const touches = (dabs: number[]): number => dabs.filter((value) => !Number.isInteger(value)).length;

/** "a touch (¼ dab)", "1 dab", "2½ dabs". */
export function formatDabs(dabs: number): string {
  if (dabs === 0.125) return "a pinprick (⅛ dab)";
  if (dabs === 0.25) return "a touch (¼ dab)";
  const whole = Math.floor(dabs);
  const part = ({ 0.125: "⅛", 0.25: "¼", 0.375: "⅜", 0.5: "½", 0.625: "⅝", 0.75: "¾", 0.875: "⅞" } as Record<number, string>)[dabs - whole] ?? "";
  return `${whole || ""}${part} ${dabs > 1 ? "dabs" : "dab"}`;
}
export type Part = { id: string; name: string; dabs: number };
export type Recipe = { parts: Part[]; rgb: Rgb; difference: number };

export type Prepared = Paintlike & { absorption: Float64Array; strength: number; potent?: boolean };

const cache = new Map<string, { absorption: Float64Array; strength: number }>();

export function prepare(paint: Paintlike): Prepared {
  const rgb = effectiveRgb(paint);
  const key = rgb.join();
  let data = cache.get(key);
  if (!data) {
    const linear = rgb.map(toLinear) as Linear;
    const absorption = reflectanceFor(linear).map((r) => (1 - r) ** 2 / (2 * r));
    const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    data = { absorption, strength: Math.sqrt(Math.max(luminance, 0.02)) };
    cache.set(key, data);
  }
  return { ...paint, rgb, absorption: data.absorption, strength: isBlack(paint) ? BLACK_STRENGTH : data.strength };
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

export function combinations<T>(items: T[], count: number, start = 0): T[][] {
  if (count === 0) return [[]];
  const results: T[][] = [];
  for (let index = start; index <= items.length - count; index += 1) {
    for (const rest of combinations(items, count - 1, index + 1)) results.push([items[index]!, ...rest]);
  }
  return results;
}

type Candidate = { paints: Prepared[]; dabs: number[]; difference: number; score: number; linear: Linear };

function bestRatio(paints: Prepared[], options: number[][], target: Lab): Candidate {
  let best: Candidate | undefined;
  for (const dabs of options) {
    const linear = mixLinear(paints, dabs);
    const difference = deltaE(linearToLab(linear), target);
    // Prefer fewer paints and dabs when the colors are about equally close.
    const score = difference + 0.6 * (paints.length - 1) + 0.04 * dabs.reduce((sum, value) => sum + value, 0) + TOUCH_PENALTY * touches(dabs) + (paints.some((paint) => paint.potent) ? BLACK_PENALTY : 0);
    if (!best || score < best.score) best = { paints, dabs, difference, score, linear };
  }
  return best!;
}

/**
 * The best recipes for a target color, at most one per set of paints, best first.
 * With `startId`, every recipe includes that paint, as the one already on the palette.
 */
export function findRecipes(shelf: Paintlike[], target: Rgb, limit = 3, startId?: string): Recipe[] {
  const goal = linearToLab(target.map(toLinear) as Linear);
  const paints = shelf.map((paint) => ({ ...prepare(paint), potent: isBlack(paint) }));
  const known = new Map<string, number[][]>();
  const optionsFor = (set: Prepared[]): number[][] => {
    const flags = set.map((paint) => !!paint.potent);
    let options = known.get(flags.join());
    if (!options) known.set(flags.join(), (options = splits(flags, MAX_DABS)));
    return options;
  };
  const start = paints.find((paint) => paint.id === startId);
  if (startId !== undefined && !start) return [];
  const others = paints.filter((paint) => paint !== start);
  const found: Candidate[] = [];
  const usefulness = new Map<string, number>();

  for (let count = 1; count <= Math.min(MAX_PAINTS_PER_RECIPE, paints.length); count += 1) {
    const pool = count < 3 ? others : [...others].sort((a, b) => (usefulness.get(a.id) ?? Infinity) - (usefulness.get(b.id) ?? Infinity)).slice(0, TRIPLE_POOL);
    const sets = start ? combinations(pool, count - 1).map((set) => [start, ...set]) : combinations(pool, count);
    for (const set of sets) {
      const candidate = bestRatio(set, optionsFor(set), goal);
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
export function helpfulAddition(shelf: Paintlike[], target: Rgb, current: number, startId?: string): "white" | "black" | null {
  const extras = [
    { name: "white", rgb: TRUE_WHITE },
    { name: "black", rgb: TRUE_BLACK },
  ] as const;
  let helpful: "white" | "black" | null = null;
  let closest = current - 3;
  for (const extra of extras) {
    const [recipe] = findRecipes([...shelf, { id: `extra-${extra.name}`, name: extra.name, rgb: extra.rgb }], target, 1, startId);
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
