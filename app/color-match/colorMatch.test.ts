import assert from "node:assert/strict";
import test from "node:test";
import { correctForWhite, fromHex, paintWarnings, samplePatch, toHex, toLinear, toSrgb, whiteWarnings, type Rgb } from "../../lib/color-match/color.ts";
import { parseShelf, type Paint } from "../../lib/color-match/shelf.ts";
import { deltaE } from "../../lib/color-match/difference.ts";
import { closeness, effectiveRgb, findRecipes, formatDabs, helpfulAddition, MAX_DABS, predictMix, type Paintlike } from "../../lib/color-match/mix.ts";
import { reflectanceFor, spectrumToLinear } from "../../lib/color-match/spectrum.ts";
import { addToMix, adviseMix, describeDifference } from "../../lib/color-match/correct.ts";
import { parseSession } from "../../lib/color-match/session.ts";
import { createBackup, mergeBackup, parseBackup } from "../../lib/color-match/backup.ts";

function image(width: number, height: number, colorAt: (x: number, y: number) => Rgb): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set([...colorAt(x, y), 255], (y * width + x) * 4);
  }
  return data;
}

test("sRGB and linear light round-trip for every channel value", () => {
  for (let value = 0; value <= 255; value += 1) assert.equal(toSrgb(toLinear(value)), value);
  assert.equal(toHex([0, 15, 255]), "#000fff");
});

test("sampling averages in linear light and ignores stray specks", () => {
  const flat = samplePatch(image(40, 40, () => [120, 60, 180]), 40, 40, 20, 20, 8);
  assert.deepEqual(flat?.rgb, [120, 60, 180]);
  assert.equal(flat?.clipped, 0);

  const speck = samplePatch(image(40, 40, (x, y) => (x === 20 && y === 20 ? [255, 255, 255] : [120, 60, 180])), 40, 40, 20, 20, 8);
  assert.deepEqual(speck?.rgb, [120, 60, 180]);

  const halftone = samplePatch(image(40, 40, (x) => (x % 2 ? [255, 255, 255] : [0, 0, 0])), 40, 40, 20, 20, 10);
  assert.ok(halftone && halftone.rgb[0] > 170, "half black, half white reads lighter than sRGB 128");
});

test("sampling stays inside the image and handles taps outside it", () => {
  const data = image(10, 10, () => [10, 20, 30]);
  assert.deepEqual(samplePatch(data, 10, 10, 0, 0, 5)?.rgb, [10, 20, 30]);
  assert.equal(samplePatch(data, 10, 10, 50, 50, 5), null);
});

test("white correction removes a color cast and dim light", () => {
  const white: Rgb = [200, 180, 150];
  const corrected = correctForWhite(white, white);
  assert.deepEqual(corrected, [237, 237, 237]);

  // The same paint under two lights reads the same after correction.
  const paint = [0.3, 0.1, 0.4];
  const lit = (light: number[]): Rgb => paint.map((value, index) => toSrgb(value * (light[index] ?? 0))) as Rgb;
  const whiteUnder = (light: number[]): Rgb => light.map((value) => toSrgb(0.85 * value)) as Rgb;
  const warm = correctForWhite(lit([0.9, 0.75, 0.55]), whiteUnder([0.9, 0.75, 0.55]));
  const cool = correctForWhite(lit([0.6, 0.65, 0.8]), whiteUnder([0.6, 0.65, 0.8]));
  warm.forEach((value, index) => assert.ok(Math.abs(value - (cool[index] ?? 0)) <= 2));
});

test("unusable white references are blocked and glare is flagged", () => {
  const sample = (rgb: Rgb, clipped = 0, spread = 0) => ({ rgb, clipped, spread });
  assert.equal(whiteWarnings(sample([230, 228, 225])).length, 0);
  assert.equal(whiteWarnings(sample([255, 255, 255], 1))[0]?.blocking, true);
  assert.equal(whiteWarnings(sample([60, 60, 60]))[0]?.blocking, true);
  assert.equal(whiteWarnings(sample([220, 60, 60]))[0]?.blocking, true);
  assert.equal(whiteWarnings(sample([230, 228, 225], 0.1))[0]?.blocking, false);
  assert.equal(paintWarnings(sample([90, 40, 120], 0.5, 10)).length, 2);
});

test("saved paints are validated, and damaged data is never treated as empty", () => {
  const paint: Paint = { id: "a", name: "Ultramarine", rgb: [40, 50, 160], raw: [35, 45, 140], white: [220, 220, 215] };
  assert.deepEqual(parseShelf(JSON.stringify([paint])), [paint]);
  assert.deepEqual(parseShelf(JSON.stringify([{ ...paint, kind: "black", strength: 400 }])), [paint], "retired settings are dropped");
  assert.deepEqual(parseShelf(null), []);
  assert.equal(parseShelf("not json"), null);
  assert.equal(parseShelf('[{"id":"a"}]'), null);
  assert.deepEqual(fromHex(toHex([1, 128, 255])), [1, 128, 255]);
});

test("color difference matches published CIEDE2000 values", () => {
  const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.0005, `${actual} != ${expected}`);
  close(deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485]), 2.0425);
  close(deltaE([50, 2.5, 0], [73, 25, -18]), 27.1492);
  close(deltaE([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514]), 0.9082);
});

test("a reconstructed reflectance curve reads back as the same color", () => {
  for (const color of [[0.02, 0.05, 0.4], [0.8, 0.6, 0.02], [0.9, 0.02, 0.02], [0.004, 0.004, 0.004], [0.97, 0.97, 0.97], [0.3, 0.1, 0.4]] as const) {
    const curve = reflectanceFor([...color]);
    assert.ok(curve.every((value) => value > 0 && value < 1));
    spectrumToLinear(curve).forEach((value, index) => assert.ok(Math.abs(value - (color[index] ?? 0)) < 1e-6, `${color}: ${value}`));
  }
});

const blue: Paintlike = { id: "blue", name: "Blue", rgb: [30, 70, 170] };
const yellow: Paintlike = { id: "yellow", name: "Yellow", rgb: [250, 215, 20] };
const red: Paintlike = { id: "red", name: "Red", rgb: [200, 30, 40] };
const white: Paintlike = { id: "white", name: "White", rgb: [237, 237, 237] };

test("paint mixing behaves like pigment, not like screen colors", () => {
  const [r, g, b] = predictMix([blue, yellow], [1, 2]);
  assert.ok(g > r + 20 && g > b + 20, `blue and yellow should make green, got ${[r, g, b]}`);
  const tint = predictMix([blue, white], [1, 1]);
  assert.ok(tint.every((value, index) => value > (blue.rgb[index] ?? 0)), "white lightens");
  assert.deepEqual(predictMix([red], [3]), red.rgb);
});

test("recipes recover a known mix and report unreachable colors", () => {
  const shelf = [blue, yellow, red, white];
  const [best, ...rest] = findRecipes(shelf, predictMix([blue, red, white], [3, 1, 2]));
  assert.ok(best && best.difference < 1, `difference ${best?.difference}`);
  assert.equal(rest.length, 2);
  assert.ok(best.parts.reduce((sum, part) => sum + part.dabs, 0) <= MAX_DABS);

  const [green] = findRecipes([blue, yellow], [90, 140, 60]);
  assert.deepEqual(green?.parts.map((part) => part.id).sort(), ["blue", "yellow"]);

  const [exact] = findRecipes(shelf, red.rgb);
  assert.deepEqual(exact?.parts, [{ id: "red", name: "Red", dabs: 1 }]);

  const [impossible] = findRecipes([yellow], [40, 40, 160]);
  assert.equal(closeness(impossible?.difference ?? 0).reachable, false);
  assert.deepEqual(findRecipes([], [0, 0, 0]), []);

  const lilac = predictMix([blue, red, white], [1, 1, 4]);
  const [withoutWhite] = findRecipes([blue, red], lilac);
  assert.equal(helpfulAddition([blue, red], lilac, withoutWhite?.difference ?? 0), "white");
});

test("searching a full shelf stays quick", () => {
  const shelf = Array.from({ length: 40 }, (_, index): Paintlike => ({ id: `p${index}`, name: `Paint ${index}`, rgb: [(index * 37) % 256, (index * 91) % 256, (index * 151) % 256] }));
  const started = performance.now();
  assert.equal(findRecipes(shelf, [120, 80, 170]).length, 3);
  console.log(`# 40-paint search: ${Math.round(performance.now() - started)} ms`);
});

const part = (paint: Paintlike, dabs: number) => ({ id: paint.id, name: paint.name, dabs });

test("a mix that matches is left alone", () => {
  const advice = adviseMix([blue, red, white], [part(blue, 1)], [90, 60, 140], [90, 60, 140]);
  assert.equal(advice.kind, "match");
});

test("a mix that is short of white is told to add white", () => {
  const shelf = [blue, red, white];
  const target = predictMix(shelf, [3, 1, 4]);
  const observed = predictMix(shelf, [3, 1, 2]);
  const advice = adviseMix(shelf, [part(blue, 3), part(red, 1), part(white, 2)], target, observed);
  assert.equal(advice.kind, "add");
  if (advice.kind !== "add") return;
  assert.deepEqual(advice.additions.map((item) => item.id), ["white"]);
  assert.ok(advice.predicted < 2 && advice.predicted < advice.difference);
  assert.deepEqual(describeDifference(observed, target).includes("too dark"), true);
});

test("a hopeless mix is restarted, or left when nothing helps", () => {
  const shelf = [blue, red, yellow, white];
  const ruined = adviseMix(shelf, [part(blue, 4), part(yellow, 4)], red.rgb, [30, 40, 25]);
  assert.equal(ruined.kind, "fresh");

  const stuck = adviseMix([yellow], [part(yellow, 1)], [40, 40, 160], yellow.rgb);
  assert.equal(stuck.kind, "stop");
});

test("additions accumulate and a damaged saved session is ignored", () => {
  assert.deepEqual(addToMix([part(blue, 3)], [part(blue, 1), part(white, 2)]), [part(blue, 4), part(white, 2)]);
  const session = { target: [1, 2, 3], digital: false, mixed: [part(blue, 3)] };
  assert.deepEqual(parseSession(JSON.stringify(session)), session);
  assert.equal(parseSession("{"), null);
  assert.equal(parseSession('{"target":[1,2,3]}'), null);
});

test("a backup restores by adding, never by overwriting", () => {
  const paint: Paint = { id: "a", name: "Ultramarine", rgb: [40, 50, 160], raw: [35, 45, 140], white: [220, 220, 215] };
  const other: Paint = { ...paint, id: "b", name: "Crimson", rgb: [160, 30, 40] };
  assert.deepEqual(parseBackup(createBackup([paint, other])), [paint, other]);

  assert.deepEqual(mergeBackup([paint], [paint, other]), { shelf: [paint, other], added: 1 });
  const renamed = mergeBackup([{ ...paint, name: "Blue" }], [paint]);
  assert.deepEqual(renamed?.shelf.map((item) => [item.id, item.name]), [["a", "Blue"], ["a-restored", "Ultramarine"]]);

  const full = Array.from({ length: 100 }, (_, index): Paint => ({ ...paint, id: `p${index}`, name: `Paint ${index}` }));
  assert.equal(mergeBackup(full, [other]), null);
  for (const bad of ["", "[]", "{}", '{"format":"turtlejr-color-match","version":2,"paints":[]}', '{"format":"turtlejr-color-match","version":1,"paints":[{"id":"x"}]}']) {
    assert.equal(parseBackup(bad), null, bad);
  }
});

test("paints named black or white ignore the lighting, and black is very potent", () => {
  const grayLooking: Paintlike = { id: "k", name: "Mars Black", rgb: [110, 108, 105] };
  assert.deepEqual(effectiveRgb(grayLooking), [30, 30, 30]);
  assert.deepEqual(effectiveRgb({ name: "Titanium White", rgb: [200, 180, 150] }), [237, 237, 237]);
  assert.deepEqual(effectiveRgb({ name: "Ivory Black", rgb: [90, 90, 90] }), [30, 30, 30]);
  assert.deepEqual(effectiveRgb({ name: "Blackberry", rgb: [110, 40, 90] }), [110, 40, 90]);

  const [gray] = predictMix([grayLooking, white], [1, 7]);
  assert.ok(gray < 80, `one black to seven white should already be dark, got ${gray}`);

  const [pale] = findRecipes([grayLooking, white], predictMix([grayLooking, white], [0.125, 7]));
  assert.ok(pale && pale.difference < 2, `difference ${pale?.difference}`);
  assert.deepEqual(pale.parts.find((item) => item.id === "k")?.dabs, 0.125);

  assert.deepEqual([0.125, 0.25, 0.5, 1, 1.375, 2.5, 8].map(formatDabs), ["a pinprick (⅛ dab)", "a touch (¼ dab)", "½ dab", "1 dab", "1⅜ dabs", "2½ dabs", "8 dabs"]);
});

test("a starting paint is part of every suggestion", () => {
  const shelf = [blue, yellow, red, white];
  const target = predictMix([blue, red, white], [3, 1, 2]);
  const fromRed = findRecipes(shelf, target, 3, "red");
  assert.ok(fromRed.length && fromRed.every((recipe) => recipe.parts.some((item) => item.id === "red")));
  assert.ok(fromRed[0] && fromRed[0].difference < 1, `difference ${fromRed[0]?.difference}`);

  const [asIs] = findRecipes(shelf, blue.rgb, 3, "blue");
  assert.deepEqual(asIs?.parts, [{ id: "blue", name: "Blue", dabs: 1 }]);
  assert.deepEqual(findRecipes(shelf, target, 3, "missing"), []);
  assert.equal(findRecipes([blue], target, 3, "blue").length, 1);
});
