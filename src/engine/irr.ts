/**
 * NPV and IRR.
 *
 * An IRR is a rate at which the cash flows' present value is zero. Some sets
 * of cash flows have no such rate and some have more than one. SPEC section
 * 17: "If IRR has no solution or more than one, say so. Don't return a
 * misleading number." So `irr` returns a labelled result, never a bare number.
 *
 * Rates are per period. A monthly IRR is annualized with `annualizeRate`.
 */

export type IrrResult =
  | { readonly kind: "unique"; readonly rate: number }
  | { readonly kind: "none"; readonly reason: string }
  | { readonly kind: "multiple"; readonly rates: readonly number[] };

export function npv(rate: number, flows: readonly number[]): number {
  if (!(rate > -1)) throw new RangeError("Rate must be greater than -100%");
  let total = 0;
  let discount = 1;
  for (const flow of flows) {
    total += flow / discount;
    discount *= 1 + rate;
  }
  return total;
}

function signChanges(flows: readonly number[]): number {
  let changes = 0;
  let last = 0;
  for (const flow of flows) {
    const sign = Math.sign(flow);
    if (sign !== 0) {
      if (last !== 0 && sign !== last) changes++;
      last = sign;
    }
  }
  return changes;
}

/**
 * A value with the same sign and the same zeros as NPV, computed so that it
 * cannot overflow. Below a zero rate it is the future value (NPV times
 * (1 + rate)^n); above, it is the present value. Used only to find roots.
 */
function signedValue(rate: number, flows: readonly number[]): number {
  let total = 0;
  if (rate <= 0) {
    const growth = 1 + rate;
    for (const flow of flows) total = total * growth + flow;
  } else {
    const discount = 1 / (1 + rate);
    for (let i = flows.length - 1; i >= 0; i--) total = total * discount + flows[i]!;
  }
  return total;
}

function bisect(flows: readonly number[], low: number, high: number): number {
  let fLow = signedValue(low, flows);
  for (let i = 0; i < 300; i++) {
    const mid = (low + high) / 2;
    const fMid = signedValue(mid, flows);
    if (fMid === 0 || high - low <= 1e-15 * Math.max(1, Math.abs(mid))) return mid;
    if (Math.sign(fMid) === Math.sign(fLow)) {
      low = mid;
      fLow = fMid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

const LOWEST_RATE = -0.999999;
const HIGHEST_RATE = 1e6;

/** Every rate between -99.9999% and a very large number at which NPV crosses zero. */
function findRoots(flows: readonly number[]): number[] {
  // Sample evenly in x = 1 / (1 + rate), where NPV is a polynomial and behaves smoothly,
  // with extra samples packed near x = 1 (ordinary rates).
  const samples: number[] = [];
  const steps = 4_000;
  for (let k = 0; k <= steps; k++) samples.push(HIGHEST_RATE ** (1 - k / steps) - 1 + 1e-9); // 1e6 down to ~0
  for (let k = 1; k <= steps; k++) samples.push(-(1 - 1e-6) * (k / steps)); // 0 down to the lowest rate
  const roots: number[] = [];
  let previousRate = samples[0]!;
  let previousValue = signedValue(previousRate, flows);
  for (let k = 1; k < samples.length; k++) {
    const rate = samples[k]!;
    const value = signedValue(rate, flows);
    if (value === 0) roots.push(rate);
    else if (previousValue !== 0 && Math.sign(value) !== Math.sign(previousValue)) roots.push(bisect(flows, rate, previousRate));
    previousRate = rate;
    previousValue = value;
  }
  return roots.sort((x, y) => x - y);
}

export function irr(flows: readonly number[]): IrrResult {
  if (flows.some((flow) => !Number.isFinite(flow))) return { kind: "none", reason: "A cash flow is not a number." };
  const changes = signChanges(flows);
  if (changes === 0) {
    const reason = flows.every((f) => f === 0)
      ? "All cash flows are zero."
      : flows.some((f) => f > 0)
        ? "Cash only comes in, so there is no investment to earn a return on."
        : "Cash only goes out, so nothing is ever returned.";
    return { kind: "none", reason };
  }
  if (changes === 1) {
    // One change of sign guarantees at most one rate above -100% (Descartes' rule of signs).
    const atLow = signedValue(LOWEST_RATE, flows);
    const atHigh = signedValue(HIGHEST_RATE, flows);
    if (atLow === 0) return { kind: "unique", rate: LOWEST_RATE };
    if (Math.sign(atLow) === Math.sign(atHigh)) {
      return { kind: "none", reason: "No rate between -99.9999% and 100,000,000% explains these cash flows." };
    }
    return { kind: "unique", rate: bisect(flows, LOWEST_RATE, HIGHEST_RATE) };
  }
  const roots = findRoots(flows);
  if (roots.length === 0) return { kind: "none", reason: "No rate makes the present value zero." };
  if (roots.length === 1) return { kind: "unique", rate: roots[0]! };
  return { kind: "multiple", rates: roots };
}

/** The rate from a unique result. Throws with the reason otherwise, so a missing IRR is never silently used. */
export function irrValue(result: IrrResult): number {
  if (result.kind === "unique") return result.rate;
  if (result.kind === "none") throw new Error(`No IRR: ${result.reason}`);
  throw new Error(`More than one IRR: ${result.rates.map((r) => `${(r * 100).toFixed(2)}%`).join(", ")}`);
}

/** (1 + rate per period) ^ periods per year - 1. */
export function annualizeRate(periodRate: number, periodsPerYear: number): number {
  return (1 + periodRate) ** periodsPerYear - 1;
}

/** The per-period rate that compounds to an annual rate. */
export function periodRate(annualRate: number, periodsPerYear: number): number {
  return (1 + annualRate) ** (1 / periodsPerYear) - 1;
}

export function annualizeIrr(result: IrrResult, periodsPerYear: number): IrrResult {
  if (periodsPerYear === 1) return result;
  if (result.kind === "unique") return { kind: "unique", rate: annualizeRate(result.rate, periodsPerYear) };
  if (result.kind === "multiple") return { kind: "multiple", rates: result.rates.map((r) => annualizeRate(r, periodsPerYear)) };
  return result;
}

/** Total cash received divided by total cash invested. Null when nothing was invested. */
export function equityMultiple(flows: readonly number[]): number | null {
  let invested = 0;
  let received = 0;
  for (const flow of flows) {
    if (flow < 0) invested -= flow;
    else received += flow;
  }
  return invested > 0 ? received / invested : null;
}
