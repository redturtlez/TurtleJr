/**
 * Turns a screen color into a plausible smooth reflectance curve, so paints can be
 * mixed wavelength by wavelength. Method: Scott Burns, "least hyperbolic tangent
 * slope squared" reflectance reconstruction.
 */

/** Linear-light sRGB, 0-1. */
export type Linear = [number, number, number];

const BANDS = 31; // 400-700 nm in 10 nm steps

// Analytic fit of the CIE 1931 observer (Wyman, Sloan and Shirley, 2013).
function lobe(wavelength: number, peak: number, below: number, above: number): number {
  return Math.exp(-0.5 * ((wavelength - peak) / (wavelength < peak ? below : above)) ** 2);
}

/** Rows turn a reflectance curve into linear sRGB. A flat curve of 1 gives exactly (1, 1, 1). */
const TO_RGB: Float64Array[] = (() => {
  const rows = [new Float64Array(BANDS), new Float64Array(BANDS), new Float64Array(BANDS)];
  const matrix = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.204, 1.057]];
  for (let band = 0; band < BANDS; band += 1) {
    const w = 400 + band * 10;
    const xyz = [
      1.056 * lobe(w, 599.8, 37.9, 31) + 0.362 * lobe(w, 442, 16, 26.7) - 0.065 * lobe(w, 501.1, 20.4, 26.2),
      0.821 * lobe(w, 568.8, 46.9, 40.5) + 0.286 * lobe(w, 530.9, 16.3, 31.1),
      1.217 * lobe(w, 437, 11.8, 36) + 0.681 * lobe(w, 459, 26, 13.8),
    ];
    matrix.forEach((row, index) => { rows[index]![band] = row[0]! * xyz[0]! + row[1]! * xyz[1]! + row[2]! * xyz[2]!; });
  }
  for (const row of rows) {
    const total = row.reduce((sum, value) => sum + value, 0);
    for (let band = 0; band < BANDS; band += 1) row[band] = row[band]! / total;
  }
  return rows;
})();

export function spectrumToLinear(reflectance: Float64Array): Linear {
  const channel = (row: Float64Array): number => row.reduce((sum, weight, band) => sum + weight * reflectance[band]!, 0);
  return [channel(TO_RGB[0]!), channel(TO_RGB[1]!), channel(TO_RGB[2]!)];
}

/** Gaussian elimination with partial pivoting. Overwrites its inputs. */
function solve(matrix: Float64Array[], vector: Float64Array): Float64Array {
  const size = vector.length;
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) if (Math.abs(matrix[row]![column]!) > Math.abs(matrix[pivot]![column]!)) pivot = row;
    [matrix[column], matrix[pivot]] = [matrix[pivot]!, matrix[column]!];
    [vector[column], vector[pivot]] = [vector[pivot]!, vector[column]!];
    for (let row = column + 1; row < size; row += 1) {
      const factor = matrix[row]![column]! / matrix[column]![column]!;
      if (factor === 0) continue;
      for (let k = column; k < size; k += 1) matrix[row]![k] = matrix[row]![k]! - factor * matrix[column]![k]!;
      vector[row] = vector[row]! - factor * vector[column]!;
    }
  }
  for (let row = size - 1; row >= 0; row -= 1) {
    let value = vector[row]!;
    for (let k = row + 1; k < size; k += 1) value -= matrix[row]![k]! * vector[k]!;
    vector[row] = value / matrix[row]![row]!;
  }
  return vector;
}

/** Newton's method on the smoothness objective with the three color constraints. */
export function reflectanceFor(color: Linear): Float64Array {
  // Real paint is never perfectly black or white, and the extremes have no finite solution.
  const target = color.map((value) => Math.min(0.97, Math.max(0.004, value)));
  const size = BANDS + 3;
  const z = new Float64Array(BANDS);
  const lambda = [0, 0, 0];
  const reflectance = new Float64Array(BANDS).fill(0.5);

  for (let iteration = 0; iteration < 100; iteration += 1) {
    const jacobian = Array.from({ length: size }, () => new Float64Array(size));
    const residual = new Float64Array(size);
    for (let i = 0; i < BANDS; i += 1) {
      const sech2 = 1 / Math.cosh(z[i]!) ** 2;
      const slope = sech2 / 2;
      reflectance[i] = (Math.tanh(z[i]!) + 1) / 2;
      const pull = TO_RGB.reduce((sum, row, c) => sum + row[i]! * lambda[c]!, 0);

      const diagonal = i === 0 || i === BANDS - 1 ? 2 : 4;
      let smooth = diagonal * z[i]!;
      if (i > 0) { smooth -= 2 * z[i - 1]!; jacobian[i]![i - 1] = -2; }
      if (i < BANDS - 1) { smooth -= 2 * z[i + 1]!; jacobian[i]![i + 1] = -2; }
      residual[i] = smooth + slope * pull;
      jacobian[i]![i] = diagonal - sech2 * Math.tanh(z[i]!) * pull;
      TO_RGB.forEach((row, c) => {
        jacobian[i]![BANDS + c] = slope * row[i]!;
        jacobian[BANDS + c]![i] = slope * row[i]!;
      });
    }
    spectrumToLinear(reflectance).forEach((value, c) => { residual[BANDS + c] = value - target[c]!; });
    if (residual.every((value) => Math.abs(value) < 1e-8)) break;

    const step = solve(jacobian, residual);
    for (let i = 0; i < BANDS; i += 1) z[i] = z[i]! - step[i]!;
    for (let c = 0; c < 3; c += 1) lambda[c] = lambda[c]! - step[BANDS + c]!;
  }
  return reflectance;
}
