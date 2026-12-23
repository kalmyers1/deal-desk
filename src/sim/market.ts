/**
 * Phase 2 stand-in market.
 *
 * The real market model (jobs, demand, supply, rates) arrives in Phase 3.
 * Until then one deal needs something to be right or wrong about, so this
 * file makes two paths from the researched figures:
 *
 *   neutral    what a careful person would have expected at purchase: the
 *              researched vacancy, expense growth and cap rate held flat,
 *              and rent growth returning to its long-run rate by year 3 (D-023). The post-mortem uses it to separate luck from judgment.
 *   simulated  the neutral path plus seeded random movement. This is what
 *              actually happens in a game.
 *
 * LIMIT, stated plainly: years here are years of OWNERSHIP, not calendar
 * years, so with one deal the market the player meets does not depend on the
 * day he closes. The forces do not interact. Phase 3 replaces all of it.
 */
import { figureValue, tuningNumber } from "../schema/figures";
import { createStream } from "./rng";
import type { Rng } from "./rng";

export interface MarketPath {
  /** Entry k is rent growth from ownership year k + 1 to year k + 2. */
  readonly rentGrowth: readonly number[];
  /** Entry k is vacancy in ownership year k + 1. */
  readonly vacancy: readonly number[];
  readonly expenseGrowth: readonly number[];
  /** Entry k is the market cap rate at the start of ownership year k + 1. One longer than the others. */
  readonly capRate: readonly number[];
}

export const PATH_YEARS = 8;

export function neutralPath(): MarketPath {
  const fill = (value: number, n: number) => new Array<number>(n).fill(value);
  return {
    // Approved by Kal on December 22, 2026 (D-023): this year's figure, a step back toward trend, then the long-run rate.
    rentGrowth: [figureValue("slc.small-mf.rent-growth"), figureValue("slc.small-mf.rent-growth-year2"), ...fill(figureValue("slc.small-mf.rent-growth-long-run"), PATH_YEARS - 2)],
    vacancy: fill(figureValue("slc.small-mf.vacancy"), PATH_YEARS),
    expenseGrowth: fill(figureValue("slc.small-mf.expense-growth"), PATH_YEARS),
    capRate: fill(figureValue("slc.small-mf.cap-rate"), PATH_YEARS + 1),
  };
}

function normal(rng: Rng): number {
  const u = 1 - rng.next();
  const v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function simulatedPath(seed: string): MarketPath {
  const rng = createStream(seed, "market", "phase2-simple-path");
  const neutral = neutralPath();
  const rentVol = tuningNumber("market.simple.rentGrowthVolatility");
  const vacancyVol = tuningNumber("market.simple.vacancyVolatility");
  const expenseVol = tuningNumber("market.simple.expenseGrowthVolatility");
  const capVol = tuningNumber("market.simple.capRateVolatility");

  const rentGrowth: number[] = [];
  const vacancy: number[] = [];
  const expenseGrowth: number[] = [];
  const capRate: number[] = [neutral.capRate[0]!];
  let vacancyNow = neutral.vacancy[0]!;
  for (let y = 0; y < PATH_YEARS; y++) {
    rentGrowth.push(clamp(neutral.rentGrowth[y]! + rentVol * normal(rng), -0.08, 0.1));
    // Year 1 vacancy is what was observed at purchase. Later years drift, pulled back toward the neutral level.
    if (y > 0) vacancyNow = clamp(vacancyNow + 0.3 * (neutral.vacancy[y]! - vacancyNow) + vacancyVol * normal(rng), 0.02, 0.15);
    vacancy.push(vacancyNow);
    expenseGrowth.push(clamp(neutral.expenseGrowth[y]! + expenseVol * normal(rng), 0, 0.1));
    // Pulled back toward the neutral level, so a run of shocks does not walk away for good.
    capRate.push(clamp(capRate[y]! + 0.25 * (neutral.capRate[y + 1]! - capRate[y]!) + capVol * normal(rng), 0.04, 0.09));
  }
  return { rentGrowth, vacancy, expenseGrowth, capRate };
}

/** Market cap rate after `month` months of ownership, on a straight line between yearly points. */
export function capRateAtMonth(path: MarketPath, month: number): number {
  const year = Math.min(Math.floor(month / 12), path.capRate.length - 2);
  const within = Math.min(1, (month - year * 12) / 12);
  return path.capRate[year]! + (path.capRate[year + 1]! - path.capRate[year]!) * within;
}
