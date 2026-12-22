/**
 * Money and rounding (SPEC section 17).
 *
 * Calculations keep full precision. Rounding happens only for display and
 * when an amount is written to the cash ledger, which holds whole cents.
 */

/** Round half away from zero to a number of decimal places. */
export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  // The small nudge stops values like 1.005 (stored as 1.00499999...) rounding the wrong way.
  const nudged = Math.abs(value) * factor * (1 + Number.EPSILON);
  return (Math.sign(value) * Math.round(nudged)) / factor;
}

export function roundCents(value: number): number {
  return roundTo(value, 2);
}

/** Dollars to whole cents, for the ledger. */
export function toCents(dollars: number): number {
  return Math.round(roundCents(dollars) * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

/**
 * Split a whole number of cents by weights so that the parts add up exactly.
 * Leftover cents go to the parts with the largest remainders. Used wherever
 * sources must equal uses to the cent.
 */
export function allocateCents(totalCents: number, weights: readonly number[]): number[] {
  if (!Number.isInteger(totalCents)) throw new RangeError("Total must be whole cents");
  const weightSum = sum(weights);
  if (weights.length === 0 || weights.some((w) => w < 0) || weightSum <= 0) {
    throw new RangeError("Weights must be non-negative and not all zero");
  }
  const exact = weights.map((w) => (totalCents * w) / weightSum);
  const parts = exact.map((x) => Math.floor(x));
  let leftover = totalCents - sum(parts);
  const order = exact.map((x, i) => ({ i, remainder: x - Math.floor(x) })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (let k = 0; leftover > 0; k++, leftover--) parts[order[k % order.length]!.i]! += 1;
  return parts;
}
