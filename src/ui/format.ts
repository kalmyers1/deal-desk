/** Display formatting. Rounding happens here and nowhere in the engine. */
import type { IrrResult, Timing } from "../engine";

export const usd = (value: number, decimals = 0): string =>
  `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;

export const percent = (value: number, decimals = 3): string => `${(value * 100).toFixed(decimals)}%`;

export const multiple = (value: number | null, decimals = 3): string => (value === null ? "n/a" : `${value.toFixed(decimals)}x`);

export const timingLabel = (timing: Timing): string => (timing === "annual" ? "annual timing" : "monthly timing, annualized");

/** An IRR is never shown without its timing, and never as a number when there is no single answer. */
export function irrText(result: IrrResult, timing: Timing): string {
  if (result.kind === "unique") return `${percent(result.rate)} (${timingLabel(timing)})`;
  if (result.kind === "none") return `No IRR: ${result.reason}`;
  return `More than one IRR: ${result.rates.map((r) => percent(r, 2)).join(", ")} (${timingLabel(timing)})`;
}
