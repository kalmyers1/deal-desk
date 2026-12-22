/**
 * The Phase 2 deal: what is TRUE about it.
 *
 * Everything here is truth. Nothing in this file may be imported by a screen
 * or by the Excel layer. The player learns about the property only through
 * the documents in ./firstDealDocuments, delivered by the game layer.
 *
 * Deal-specific numbers come from /data/deals/first-deal.json. Market numbers
 * come from the researched data records, so changing an approved figure
 * moves the deal with it: fair value, asking price, the seller's minimum and
 * the assessed value are all derived, not typed in.
 */
import dealJson from "../../data/deals/first-deal.json";
import { projectMultifamily, sum, taxConsistentPrice } from "../engine";
import type { MultifamilyInputs, MultifamilyMonth } from "../engine";
import { dealFileSchema } from "../schema/deal";
import type { DealFile } from "../schema/deal";
import { figureValue } from "../schema/figures";
import { capRateAtMonth, neutralPath, PATH_YEARS } from "./market";
import type { MarketPath } from "./market";
import { createStream } from "./rng";

declare const dealTruthBrand: unique symbol;

export interface DealTruth {
  readonly [dealTruthBrand]: true;
  readonly file: DealFile;
  readonly unitCount: number;
  /** Rent roll total per month, every unit counted as paying. */
  readonly inPlaceRentMonthly: number;
  readonly marketRentMonthly: number;
  /** Effective yearly tax as a share of assessed value, after the residential exemption. */
  readonly effectiveTaxRate: number;
  /** What a well-informed buyer would pay today: stabilized NOI, taxes reset to the price, at the market cap rate. */
  readonly fairValue: number;
  readonly askingPrice: number;
  readonly sellerMinimum: number;
  readonly currentAssessedValue: number;
  readonly currentTaxBill: number;
}

const roundToStep = (value: number, step: number) => Math.round(value / step) * step;

function marketRentFor(type: DealFile["units"][number]["type"]): number {
  return figureValue(type === "Studio" ? "slc.small-mf.rent-studio" : type === "1BR" ? "slc.small-mf.rent-1br" : "slc.small-mf.rent-2br");
}

/**
 * The property's real income statement inputs under a given market path.
 * `assessedValues` gives the assessor's value in each ownership year.
 */
export function trueIncomeInputs(file: DealFile, path: MarketPath, propertyTaxByYear: readonly number[]): MultifamilyInputs {
  const types = ["Studio", "1BR", "2BR"] as const;
  const unitTypes = types
    .map((type) => {
      const units = file.units.filter((u) => u.type === type);
      return { name: type, units: units.length, averageSf: units.length ? sum(units.map((u) => u.sf)) / units.length : 1, marketRentMonthly: marketRentFor(type) };
    })
    .filter((t) => t.units > 0);
  const market = sum(unitTypes.map((t) => t.units * t.marketRentMonthly));
  const inPlace = sum(file.units.map((u) => u.rent));
  const n = file.units.length;
  return {
    unitTypes,
    marketRentGrowth: path.rentGrowth,
    lossToLeaseRate: Math.max(0, (market - inPlace) / market),
    vacancyRate: path.vacancy,
    concessionsRate: figureValue("slc.small-mf.concessions"),
    badDebtRate: figureValue("slc.small-mf.credit-loss"),
    otherIncomePerUnitMonth: file.otherIncomePerUnitMonth,
    utilityReimbursementPerUnitMonth: 0,
    otherIncomeGrowth: path.rentGrowth,
    expenseLines: [
      { name: "Insurance", yearOneAmount: file.insuranceQuotePerUnit * n },
      { name: "Repairs, maintenance and turnover", yearOneAmount: figureValue("slc.small-mf.repairs") * n },
      { name: "Utilities", yearOneAmount: figureValue("slc.small-mf.utilities") * n },
      { name: "Administrative", yearOneAmount: figureValue("slc.small-mf.admin") * n },
    ],
    expenseGrowth: path.expenseGrowth,
    propertyTaxByYear: [...propertyTaxByYear],
    managementFeeRate: figureValue("slc.small-mf.management-fee"),
    reservesPerUnitYear: figureValue("slc.small-mf.reserve"),
    renovations: [],
    capitalItems: file.capitalEvents.map((e) => ({ ...e })),
  };
}

let cached: DealTruth | null = null;

export function loadFirstDeal(): DealTruth {
  if (cached) return cached;
  const file = dealFileSchema.parse(dealJson);
  const neutral = neutralPath();
  const effectiveTaxRate = figureValue(file.assessment.nominalTaxRateRecord);
  // Stabilized year-1 NOI before property tax, then price and tax solved together (DECISIONS D-004).
  const beforeTax = projectMultifamily(trueIncomeInputs(file, neutral, [0]), 12).years[0]!;
  const noiBeforeTax = beforeTax.noi;
  const fair = taxConsistentPrice({ noiBeforePropertyTax: noiBeforeTax, capRate: neutral.capRate[0]!, taxRate: effectiveTaxRate, exemptShare: 0 });
  const fairValue = fair.price;
  const currentAssessedValue = roundToStep(fairValue * file.assessment.currentRatioToFairValue, 10_000);
  const truth = {
    file,
    unitCount: file.units.length,
    inPlaceRentMonthly: sum(file.units.map((u) => u.rent)),
    marketRentMonthly: sum(file.units.map((u) => marketRentFor(u.type))),
    effectiveTaxRate,
    fairValue,
    askingPrice: roundToStep(fairValue * file.seller.askingToFairValue, 5_000),
    sellerMinimum: roundToStep(fairValue * file.seller.minimumToFairValue, 5_000),
    currentAssessedValue,
    currentTaxBill: currentAssessedValue * effectiveTaxRate,
  };
  cached = truth as DealTruth;
  return cached;
}

/** Market value index: 1 at purchase, growing with market rents. A deliberately simple link between rents and values. */
function valueIndex(path: MarketPath, year: number): number {
  let index = 1;
  for (let k = 0; k < year; k++) index *= 1 + path.rentGrowth[k]!;
  return index;
}

/** The tax the county actually charges in each ownership year: the assessment follows market value with a lag. */
export function truePropertyTaxByYear(truth: DealTruth, path: MarketPath): number[] {
  const ratios = truth.file.assessment.ratioByOwnershipYear;
  return Array.from({ length: PATH_YEARS }, (_, y) => {
    const ratio = ratios[Math.min(y, ratios.length - 1)]!;
    return truth.fairValue * valueIndex(path, y) * ratio * truth.effectiveTaxRate;
  });
}

/** One real month of ownership. Engine lines, adjusted for one-time events. */
export interface ActualMonth extends MultifamilyMonth {
  /** Rent lost to the non-paying unit while it is evicted and re-let. Already taken out of income and NOI. */
  readonly eventLostRent: number;
  /** One-time operating costs (legal, unit turn). Already included in total expenses and NOI. */
  readonly eventExpense: number;
  readonly eventNotes: readonly string[];
}

/**
 * What the property really does month by month under a market path.
 * Calculated with the same engine the player's underwriting runs through.
 */
export function actualMonths(truth: DealTruth, path: MarketPath, monthCount: number): ActualMonth[] {
  const inputs = trueIncomeInputs(truth.file, path, truePropertyTaxByYear(truth, path));
  const projection = projectMultifamily(inputs, monthCount);
  const np = truth.file.nonPaying;
  const unit = truth.file.units.find((u) => u.unit === np.unit)!;
  return projection.months.map((month) => {
    const notes: string[] = [];
    let lost = 0;
    let expense = 0;
    if (month.month < np.emptyMonthsAfterPurchase) {
      lost = unit.rent;
      notes.push(`Unit ${np.unit} paid no rent`);
    }
    if (month.month === 0 && np.evictionCost > 0) {
      expense += np.evictionCost;
      notes.push(`Eviction of unit ${np.unit}: legal cost`);
    }
    if (month.month === Math.max(0, np.emptyMonthsAfterPurchase - 1) && np.turnCost > 0) {
      expense += np.turnCost;
      notes.push(`Unit ${np.unit} cleaned and repaired for re-letting`);
    }
    const capitalNote = truth.file.capitalEvents.filter((e) => e.month === month.month).map((e) => e.label);
    const fee = lost * inputs.managementFeeRate;
    const effectiveGrossIncome = month.effectiveGrossIncome - lost;
    const managementFee = month.managementFee - fee;
    const operatingExpenses = month.operatingExpenses + expense;
    const totalExpenses = operatingExpenses + month.propertyTax + managementFee;
    return {
      ...month,
      effectiveGrossIncome,
      managementFee,
      operatingExpenses,
      totalExpenses,
      noi: effectiveGrossIncome - totalExpenses,
      eventLostRent: lost,
      eventExpense: expense,
      eventNotes: [...notes, ...capitalNote],
    };
  });
}

export interface MarketValue {
  readonly price: number;
  readonly capRate: number;
  /** The buyer's NOI for the next 12 months, with property tax reset to his price. */
  readonly forwardNoi: number;
}

/**
 * What the market would pay after `month` months of ownership. Buyers price
 * the next 12 months of real income, expect tax to reset to their price, and
 * apply the market cap rate of the day.
 */
export function marketValueAt(truth: DealTruth, path: MarketPath, month: number): MarketValue {
  const months = actualMonths(truth, path, month + 12).slice(month, month + 12);
  const noiBeforeTax = sum(months.map((m) => m.noi + m.propertyTax + m.eventLostRent * (1 - figureValue("slc.small-mf.management-fee")) + m.eventExpense));
  const capRate = capRateAtMonth(path, month);
  const solved = taxConsistentPrice({ noiBeforePropertyTax: noiBeforeTax, capRate, taxRate: truth.effectiveTaxRate, exemptShare: 0 });
  return { price: solved.price, capRate, forwardNoi: solved.noi };
}

/** The appraiser's value. Appraisals tend to support a contract price unless it is well above the market. */
export function appraisedValue(truth: DealTruth, seed: string, contractPrice: number): number {
  const rng = createStream(seed, "properties", `appraisal:${truth.file.id}`);
  const ceiling = truth.fairValue * (truth.file.appraisal.ceilingToFairValue + rng.range(-truth.file.appraisal.noise, truth.file.appraisal.noise));
  return roundToStep(Math.min(contractPrice, ceiling), 5_000);
}

/** One month of the seller's trailing-12 statement, as it really happened. */
export interface TrailingMonth {
  readonly label: string;
  readonly rentCollected: number;
  readonly otherIncome: number;
  readonly propertyTax: number;
  readonly insurance: number;
  readonly repairs: number;
  readonly utilities: number;
  readonly admin: number;
  readonly management: number;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function trailingYear(truth: DealTruth): TrailingMonth[] {
  const { file } = truth;
  const t = file.trailingYear;
  const year = Number(t.lastMonth.slice(0, 4));
  const rentOf = (unit: string) => file.units.find((u) => u.unit === unit)!.rent;
  const feeRate = figureValue("slc.small-mf.management-fee");
  return Array.from({ length: 12 }, (_, i) => {
    let rent = truth.inPlaceRentMonthly;
    if (i === t.turnoverVacancy.monthIndex) rent -= rentOf(t.turnoverVacancy.unit);
    if (i >= 12 - file.nonPaying.monthsUnpaid) rent -= rentOf(file.nonPaying.unit);
    const otherIncome = file.otherIncomePerUnitMonth * truth.unitCount;
    return {
      label: `${MONTH_NAMES[i]} ${year}`,
      rentCollected: rent,
      otherIncome,
      propertyTax: i === t.taxMonthIndex ? truth.currentTaxBill : 0,
      insurance: i === t.insuranceMonthIndex ? t.insurancePerUnit * truth.unitCount : 0,
      repairs: t.repairsByMonth[i]!,
      utilities: t.utilitiesByMonth[i]!,
      admin: t.adminByMonth[i]!,
      management: (rent + otherIncome) * feeRate,
    };
  });
}

/** What the seller will give up when shown a finding. Amounts are what the problem really costs. */
export function retradeSupport(truth: DealTruth): Record<string, { amount: number; description: string }> {
  const np = truth.file.nonPaying;
  const unit = truth.file.units.find((u) => u.unit === np.unit)!;
  return {
    "non-paying-unit": {
      amount: np.evictionCost + np.turnCost + np.emptyMonthsAfterPurchase * unit.rent,
      description: `Unit ${np.unit} is not paying rent`,
    },
    "water-heaters": { amount: sum(truth.file.capitalEvents.map((e) => e.amount)), description: "Water heaters at the end of their life" },
  };
}
