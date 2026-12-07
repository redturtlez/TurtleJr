// Deterministic checks for the card grid splitter math. No network or secrets.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const cache = {};
function load(name) {
  if (cache[name]) return cache[name].exports;
  const loaded = { exports: {} };
  cache[name] = loaded;
  const code = ts.transpileModule(fs.readFileSync(path.join(root, name + ".ts"), "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const req = (relative) => load(path.posix.normalize(path.posix.join(path.posix.dirname(name), relative)));
  new Function("require", "module", "exports", code)(req, loaded, loaded.exports);
  return loaded.exports;
}
// The only dependency is the card-sheet geometry module, loaded the same way.
const split = load("lib/card-split/geometry");
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} is not near ${b}`);
const sizes = [1, 2, 3, 4];

test("every grid from 1 to 4 each way is allowed except a single card", () => {
  for (const columns of sizes)
    for (const rows of sizes) assert.equal(split.isValidGrid(columns, rows), !(columns === 1 && rows === 1), `${columns} x ${rows}`);
  for (const [columns, rows] of [[0, 2], [5, 1], [1, 5], [2.5, 2], [NaN, 2]]) {
    assert.equal(split.isValidGrid(columns, rows), false);
    assert.throws(() => split.splitLayout("pokemon", columns, rows));
  }
});

test("the default gap is the measured 9 mm binder gap and counts only between cards", () => {
  assert.equal(split.DEFAULT_GAP_MM, 9);
  const layout = split.splitLayout("pokemon", 4, 4);
  assert.deepEqual([layout.widthMm, layout.heightMm], [279, 379]);
  assert.equal(layout.pieces.length, 16);
  assert.deepEqual(layout.pieces[6], { column: 2, row: 1, name: "r2-c3", xMm: 144, yMm: 97, widthMm: 63, heightMm: 88 });
  const last = layout.pieces[15];
  assert.deepEqual([last.xMm + last.widthMm, last.yMm + last.heightMm], [279, 379]);
});

test("long and tall single-line grids work, and Yu-Gi-Oh uses its own card size", () => {
  const wide = split.splitLayout("pokemon", 4, 1), tall = split.splitLayout("pokemon", 1, 4);
  assert.deepEqual([wide.widthMm, wide.heightMm], [279, 88]);
  assert.deepEqual([tall.widthMm, tall.heightMm], [63, 379]);
  const yugioh = split.splitLayout("yugioh", 2, 3, 0);
  assert.deepEqual([yugioh.widthMm, yugioh.heightMm], [118, 258]);
});

test("the typed gap accepts 0 to 20 mm, decimals included, and rejects anything else", () => {
  assert.deepEqual(["9", " 8.5 ", "0", "20", ".5", "9."].map(split.parseGapMm), [9, 8.5, 0, 20, 0.5, 9]);
  for (const text of ["", "-1", "21", "abc", "1e1", "9mm", "Infinity", "."]) assert.equal(split.parseGapMm(text), null, text);
  assert.throws(() => split.splitLayout("pokemon", 2, 2, -1));
  assert.throws(() => split.splitLayout("pokemon", 2, 2, NaN));
});

test("square grids use the real frame, others the simple border, and gaps stretch a frame only slightly", () => {
  for (const n of [2, 3, 4]) {
    const layout = split.splitLayout("pokemon", n, n);
    assert.equal(split.jumboFrameKind(layout), "card");
    assert.ok(split.frameStretch(layout) > 1 && split.frameStretch(layout) < 1.03);
    near(split.frameStretch(split.splitLayout("pokemon", n, n, 0)), 1);
  }
  assert.equal(split.jumboFrameKind(split.splitLayout("pokemon", 4, 1)), "simple");
  assert.equal(split.jumboFrameKind(split.splitLayout("pokemon", 2, 4)), "simple");
});

test("at zoom 1 the picture covers the table for any shape, centered by default", () => {
  for (const [columns, rows] of [[4, 4], [4, 1], [1, 4], [2, 4]])
    for (const image of [{ width: 4000, height: 1000 }, { width: 1000, height: 4000 }, { width: 2000, height: 2000 }]) {
      const layout = split.splitLayout("pokemon", columns, rows), placed = split.placeImage(layout, image);
      assert.ok(placed.xMm <= 1e-9 && placed.yMm <= 1e-9);
      assert.ok(placed.xMm + placed.widthMm >= layout.widthMm - 1e-9 && placed.yMm + placed.heightMm >= layout.heightMm - 1e-9);
      near(placed.xMm * 2 + placed.widthMm, layout.widthMm);
      near(placed.yMm * 2 + placed.heightMm, layout.heightMm);
    }
});

test("edge to edge pieces reassemble into the picture; binder pieces skip exactly the gap", () => {
  for (const gap of [0, 9]) {
    const layout = split.splitLayout("pokemon", 3, 2, gap);
    const image = { width: layout.widthMm * 10, height: layout.heightMm * 10 };
    const placed = split.placeImage(layout, image), size = split.pieceCanvasSize(layout);
    const samples = layout.pieces.map((piece) => split.sampleImage(placed, piece, size));
    near(samples[0].sx, 0);
    near(samples[1].sx - (samples[0].sx + samples[0].sw), gap * 10);
    near(samples[3].sy - (samples[0].sy + samples[0].sh), gap * 10);
    near(samples[5].sx + samples[5].sw, image.width);
    near(samples[5].sy + samples[5].sh, image.height);
    for (const sample of samples) assert.deepEqual([sample.dx, sample.dy, Math.round(sample.dw), Math.round(sample.dh)], [0, 0, 744, 1039]);
  }
});

test("bleed is real picture between pieces and stops where the picture ends", () => {
  const layout = split.splitLayout("pokemon", 2, 1, 0), image = { width: 1260, height: 880 };
  const placed = split.placeImage(layout, image), size = split.pieceCanvasSize(layout, 2);
  assert.deepEqual(size, { width: 791, height: 1087 });
  const left = split.sampleImage(placed, split.expandRect(layout.pieces[0], 2), size);
  near(left.sx, 0);
  near(left.sw, 650); // 63 mm of card plus 2 mm into the neighbour
  assert.ok(left.dx > 0 && left.dy > 0); // outer left and top have no picture to bleed into
  near(left.dx + left.dw, size.width);
});

test("dragging moves the picture with the pointer and stops at its edges", () => {
  const layout = split.splitLayout("pokemon", 2, 2), image = { width: 3000, height: 1000 };
  const start = split.placeImage(layout, image);
  const moved = split.dragCrop(layout, image, split.DEFAULT_CROP, 10, 50);
  near(split.placeImage(layout, image, moved).xMm, start.xMm + 10);
  assert.equal(moved.y, 0.5); // no vertical room to move at zoom 1
  assert.equal(split.dragCrop(layout, image, split.DEFAULT_CROP, 1e6, 0).x, 0);
  assert.equal(split.dragCrop(layout, image, split.DEFAULT_CROP, -1e6, 0).x, 1);
});

test("zoom is limited to 1 to 4 and keeps the anchor point still", () => {
  const layout = split.splitLayout("pokemon", 3, 3), image = { width: 2000, height: 3000 };
  const anchor = { xMm: 60, yMm: 90 };
  const pointUnder = (crop) => {
    const placed = split.placeImage(layout, image, crop);
    return [(anchor.xMm - placed.xMm) / placed.mmPerPixel, (anchor.yMm - placed.yMm) / placed.mmPerPixel];
  };
  const zoomed = split.zoomCrop(layout, image, split.DEFAULT_CROP, 2, anchor);
  pointUnder(split.DEFAULT_CROP).forEach((value, index) => near(pointUnder(zoomed)[index], value));
  assert.equal(split.zoomCrop(layout, image, zoomed, 99).zoom, 4);
  assert.equal(split.zoomCrop(layout, image, zoomed, 0).zoom, 1);
  assert.deepEqual(split.clampCrop({ zoom: NaN, x: -3, y: 7 }), { zoom: 1, x: 0, y: 1 });
});

test("effective resolution drops with zoom and a recommended-size picture is sharp", () => {
  const layout = split.splitLayout("pokemon", 4, 4), image = split.recommendedImageSize(layout);
  assert.deepEqual(image, { width: 3295, height: 4476 });
  const sharp = split.placeImage(layout, image);
  near(split.effectivePpi(sharp), 300, 0.1);
  assert.equal(split.isLowResolution(sharp), false);
  const zoomed = split.placeImage(layout, image, { ...split.DEFAULT_CROP, zoom: 2 });
  near(split.effectivePpi(zoomed), 150, 0.1);
  assert.equal(split.isLowResolution(zoomed), true);
});

test("a framed jumbo fits the picture to the enlarged art window; other looks use the whole table", () => {
  const design = { width: 745, height: 1040, region: [62, 99, 626, 392], rounded: false };
  const square = split.splitLayout("pokemon", 3, 3);
  const window = split.pictureArea(square, "jumbo", design);
  near(window.xMm, (62 / 745) * square.widthMm);
  near(window.heightMm, (392 / 1040) * square.heightMm);
  const whole = { xMm: 0, yMm: 0, widthMm: square.widthMm, heightMm: square.heightMm };
  assert.deepEqual(split.pictureArea(square, "every", design), whole);
  const wide = split.splitLayout("pokemon", 4, 1);
  assert.deepEqual(split.pictureArea(wide, "jumbo", design), { xMm: 0, yMm: 0, widthMm: 279, heightMm: 88 });
  const placed = split.placeImageIn(square, window, { width: 1000, height: 1000 });
  assert.ok(placed.xMm <= window.xMm + 1e-9 && placed.yMm <= window.yMm + 1e-9);
  assert.ok(placed.xMm + placed.widthMm >= window.xMm + window.widthMm - 1e-9);
  near(placed.xMm + placed.widthMm / 2, window.xMm + window.widthMm / 2);
});

test("the ZIP stores every file with a valid checksum and is deterministic", () => {
  const { buildZip, crc32 } = load("lib/card-split/zip");
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const entries = [{ name: "card-r1-c1.png", bytes: new Uint8Array([1, 2, 3]) }, { name: "card-r1-c2.png", bytes: new Uint8Array(0) }];
  const zip = Buffer.from(buildZip(entries));
  assert.deepEqual(zip, Buffer.from(buildZip(entries)));
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 2);
  let at = zip.readUInt32LE(end + 16);
  for (const entry of entries) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    assert.equal(zip.readUInt32LE(at + 16), crc32(entry.bytes));
    const nameLength = zip.readUInt16LE(at + 28), local = zip.readUInt32LE(at + 42);
    assert.equal(zip.toString("utf8", at + 46, at + 46 + nameLength), entry.name);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + nameLength;
    assert.deepEqual([...zip.subarray(start, start + entry.bytes.length)], [...entry.bytes]);
    at += 46 + nameLength;
  }
  assert.equal(at, end);
  assert.throws(() => buildZip([]));
});

test("blank per-card text keeps the card's own, and identical changes share one frame", () => {
  const { activeText, textKey } = load("lib/card-split/piece-text");
  const keys = ["name", "hp"];
  assert.deepEqual(activeText({ hp: "90", name: "  ", other: "x" }, keys), { hp: "90" });
  assert.equal(textKey(undefined, keys), "{}");
  assert.equal(textKey({ name: "" }, keys), "{}");
  assert.equal(textKey({ hp: "90", name: "A" }, keys), textKey({ name: "A", hp: "90" }, keys));
  assert.notEqual(textKey({ name: "A" }, keys), textKey({ name: "B" }, keys));
  assert.equal(textKey({ hp: "90" }, ["name"]), "{}"); // a Trainer card has no HP
});
