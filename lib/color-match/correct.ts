/**
 * Advises what to add to a mix that has been painted, dried and photographed.
 *
 * The photographed color is treated as the truth about the mix so far, so the
 * model only has to predict what further paint does to it. Paint can be added,
 * never taken out.
 */
import { toLinear, type Rgb } from "./color.ts";
import { deltaE, linearToLab } from "./difference.ts";
import { combinations, findRecipes, mixLinear, prepare, toRgb, type Paintlike, type Part, type Prepared, type Recipe } from "./mix.ts";
import type { Linear } from "./spectrum.ts";

export const MAX_ADDED_DABS = 8;
const MATCHED = 2;

export type Advice = { difference: number } & (
  | { kind: "match" }
  | { kind: "add"; additions: Part[]; rgb: Rgb; predicted: number }
  | { kind: "fresh"; recipe: Recipe }
  | { kind: "stop" }
);

const lab = (rgb: Rgb) => linearToLab(rgb.map(toLinear) as Linear);

function amounts(count: number): number[][] {
  if (count === 1) return Array.from({ length: MAX_ADDED_DABS }, (_, index) => [index + 1]);
  const results: number[][] = [];
  for (let first = 1; first < MAX_ADDED_DABS; first += 1) {
    for (let second = 1; first + second <= MAX_ADDED_DABS; second += 1) results.push([first, second]);
  }
  return results;
}

/** `mixed` is what went into the batch; `observed` is how its test dab photographed. */
export function adviseMix(shelf: Paintlike[], mixed: Part[], target: Rgb, observed: Rgb): Advice {
  const goal = lab(target);
  const difference = deltaE(lab(observed), goal);
  if (difference <= MATCHED) return { kind: "match", difference };

  const total = mixed.reduce((sum, part) => sum + part.dabs, 0);
  const body = mixed.reduce((sum, part) => {
    const paint = shelf.find((item) => item.id === part.id);
    return sum + part.dabs * (paint ? prepare(paint).strength : 0.5);
  }, 0);
  const batch: Prepared = { ...prepare({ id: "batch", name: "batch", rgb: observed }), strength: body / total };

  let best: { paints: Prepared[]; dabs: number[]; predicted: number; score: number; rgb: Rgb } | undefined;
  const paints = shelf.map(prepare);
  for (let count = 1; count <= Math.min(2, paints.length); count += 1) {
    const options = amounts(count);
    for (const set of combinations(paints, count)) {
      for (const dabs of options) {
        const linear = mixLinear([batch, ...set], [total, ...dabs]);
        const predicted = deltaE(linearToLab(linear), goal);
        // Prefer adding one paint, and as little of it as will do the job.
        const score = predicted + 0.6 * (count - 1) + 0.15 * dabs.reduce((sum, value) => sum + value, 0);
        if (!best || score < best.score) best = { paints: set, dabs, predicted, score, rgb: toRgb(linear) };
      }
    }
  }

  const [fresh] = findRecipes(shelf, target, 1);
  const helps = best && best.predicted <= difference - 1;
  if (fresh && fresh.difference + (helps ? 4 : 3) < (helps ? best!.predicted : difference)) return { kind: "fresh", recipe: fresh, difference };
  if (!helps) return { kind: "stop", difference };
  return {
    kind: "add",
    difference,
    predicted: best!.predicted,
    rgb: best!.rgb,
    additions: best!.paints.map((paint, index) => ({ id: paint.id, name: paint.name, dabs: best!.dabs[index]! })),
  };
}

/** Adds the new dabs to what was already in the batch. */
export function addToMix(mixed: Part[], additions: Part[]): Part[] {
  const result = mixed.map((part) => ({ ...part }));
  for (const addition of additions) {
    const existing = result.find((part) => part.id === addition.id);
    if (existing) existing.dabs += addition.dabs;
    else result.push({ ...addition });
  }
  return result;
}

/** Plain words for how the dab differs from the target. */
export function describeDifference(observed: Rgb, target: Rgb): string[] {
  const [l1, a1, b1] = lab(observed);
  const [l2, a2, b2] = lab(target);
  const words: string[] = [];
  if (l1 - l2 > 3) words.push("too light");
  else if (l2 - l1 > 3) words.push("too dark");
  const chroma = Math.hypot(a1, b1) - Math.hypot(a2, b2);
  if (chroma > 5) words.push("too vivid");
  else if (chroma < -5) words.push("too dull");
  if (a1 - a2 > 5) words.push("too red");
  else if (a2 - a1 > 5) words.push("too green");
  if (b1 - b2 > 5) words.push("too yellow");
  else if (b2 - b1 > 5) words.push("too blue");
  return words;
}
