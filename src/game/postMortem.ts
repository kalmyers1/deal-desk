/**
 * The post-mortem (SPEC section 19), built after the sale.
 *
 * Every comparison between forecast and actual is made on the SAME timing:
 * monthly cash flows, IRR annualized. The player's forecast as he submitted
 * it (which may be on annual timing) is shown as well, labelled.
 *
 * What drove the result is estimated by rerunning the numbers with one thing
 * changed at a time, in this FIXED order, on the unlevered return:
 *
 *   1. Your underwriting                         (your assumptions, your price, your hold)
 *   2. + the deal you actually closed and held   (actual price, costs and months held; still your assumptions)
 *   3. + how the property really performs        (the real property in a neutral market: the market expected at purchase)
 *   4. + what the market actually did            (the real property in the real market) = actual
 *
 * Then leverage: levered return minus unlevered return, forecast and actual.
 * The steps add up exactly to actual minus underwritten. The split depends on
 * the order chosen, so it is an estimate, and the screen says so.
 */
import {
  annualizeIrr,
  irr,
  projectMultifamily,
  sum,
  underwrite,
} from "../engine";
import type {
  IrrResult,
  MultifamilyMonth,
  Timing,
  UnderwritingInputs,
} from "../engine";
import { figureValue, tuningNumber } from "../schema/figures";
import { actualMonths, marketValueAt } from "../sim/firstDeal";
import { trapRecords } from "../sim/firstDealDocuments";
import { capRateAtMonth, neutralPath } from "../sim/market";
import { bankTerms, prepaymentRate } from "./lender";
import type { LedgerCategory, LedgerEntry } from "./ledger";
import { loanBalanceAfter, loanSchedule, world } from "./rules";
import type { GameState } from "./state";

export interface LabelledReturn {
  readonly label: string;
  readonly timing: Timing;
  readonly unleveredIrr: number | null;
  readonly leveredIrr: number | null;
  readonly unleveredMultiple: number | null;
  readonly leveredMultiple: number | null;
}

export interface BridgeStep {
  readonly label: string;
  readonly explanation: string;
  /** Change in unlevered IRR from the step before. Null when either side has no single IRR. */
  readonly change: number | null;
  readonly unleveredIrrAfter: number | null;
}

export interface LineComparison {
  readonly label: string;
  readonly underwritten: number;
  readonly actual: number;
  readonly difference: number;
}

export interface ClueReview {
  readonly name: string;
  readonly kind: "trap" | "false alarm";
  readonly status: string;
  readonly clues: readonly {
    readonly document: string;
    readonly page: string;
    readonly what: string;
    readonly youHadIt: boolean;
  }[];
  readonly confirmedBy: string;
  readonly effect: string;
}

export interface PostMortem {
  readonly holdMonths: number;
  readonly timingNote: string;
  readonly returns: readonly LabelledReturn[];
  readonly bridge: readonly BridgeStep[];
  readonly bridgeNote: string;
  readonly leverage: {
    readonly underwritten: number | null;
    readonly actual: number | null;
    readonly note: string;
  };
  readonly lines: readonly LineComparison[];
  readonly linesNote: string;
  readonly clues: readonly ClueReview[];
  readonly reasons: {
    readonly reasonsForBuying: string;
    readonly whatWouldProveMeWrong: string;
    readonly committee: readonly {
      readonly question: string;
      readonly answer: string;
    }[];
  };
  readonly verdict: string;
  readonly lesson: string;
  readonly practice: string;
  readonly cash: {
    readonly start: number;
    readonly end: number;
    readonly fromDeal: number;
    readonly overhead: number;
  };
}

const unique = (r: IrrResult): number | null =>
  r.kind === "unique" ? r.rate : null;
const monthlyIrr = (flows: readonly number[]): number | null =>
  unique(annualizeIrr(irr(flows), 12));
function multipleOf(flows: readonly number[]): number | null {
  const paid = -sum(flows.filter((f) => f < 0));
  return paid > 0 ? sum(flows.filter((f) => f > 0)) / paid : null;
}

interface Scenario {
  readonly unlevered: number[];
  readonly levered: number[];
}

function scenario(args: {
  investedBeforeDebt: number;
  /** Cash the player put in at time 0 after the loan and every cost of getting it. */
  investedAfterDebt: number;
  loanAmount: number;
  cashFlowBeforeDebt: readonly number[];
  saleNetOfCosts: number;
  prepaymentRate: number;
}): Scenario {
  const hold = args.cashFlowBeforeDebt.length;
  const unlevered = [-args.investedBeforeDebt, ...args.cashFlowBeforeDebt];
  unlevered[hold]! += args.saleNetOfCosts;
  const levered = [-args.investedAfterDebt];
  for (let m = 0; m < hold; m++) {
    const payment =
      args.loanAmount > 0
        ? loanSchedule(args.loanAmount).periods[m]!.payment
        : 0;
    levered.push(args.cashFlowBeforeDebt[m]! - payment);
  }
  const payoff = loanBalanceAfter(args.loanAmount, hold);
  levered[hold]! += args.saleNetOfCosts - payoff * (1 + args.prepaymentRate);
  return { unlevered, levered };
}

/** Costs of buying the property itself. The bank's appraisal fee ("Loan application") is a cost of the loan, so it sits with the loan fee. */
const ACQUISITION: readonly LedgerCategory[] = [
  "Purchase price",
  "Seller credit",
  "Closing costs",
  "Due diligence",
];
const FINANCING: readonly LedgerCategory[] = [
  "Loan proceeds",
  "Loan fee",
  "Loan application",
];
const OPERATING: readonly LedgerCategory[] = [
  "Rent and other income",
  "Operating expenses",
  "Property tax",
  "Management fee",
  "Capital spending",
];

/** The deal's actual cash flows, read from the ledger: time 0, then one entry per month of ownership. */
export function ledgerDealFlows(state: GameState): Scenario | null {
  if (!state.sale || !state.owned) return null;
  const dealId = world(state.seed).truth.file.id;
  const entries = state.ledger.filter(
    (e) => e.dealId === dealId && e.account === "cash",
  );
  const total = (filter: (e: LedgerEntry) => boolean) =>
    sum(entries.filter(filter).map((e) => e.cents)) / 100;
  const hold = state.sale.holdMonths;
  const before = total((e) => ACQUISITION.includes(e.category));
  const financing = total((e) => FINANCING.includes(e.category));
  const unlevered = [before];
  const levered = [before + financing];
  for (let m = 0; m < hold; m++) {
    const operating = total(
      (e) => e.ownershipMonth === m && OPERATING.includes(e.category),
    );
    const debt = total(
      (e) =>
        e.ownershipMonth === m &&
        (e.category === "Loan interest" || e.category === "Loan principal"),
    );
    unlevered.push(operating);
    levered.push(operating + debt);
  }
  const saleNet = total(
    (e) => e.category === "Sale price" || e.category === "Selling costs",
  );
  const payoff = total(
    (e) => e.category === "Loan payoff" || e.category === "Prepayment charge",
  );
  unlevered[hold]! += saleNet;
  levered[hold]! += saleNet + payoff;
  return { unlevered, levered };
}

const LINES: readonly {
  key: keyof MultifamilyMonth;
  label: string;
  sign: 1 | -1;
}[] = [
  { key: "grossPotentialRent", label: "Gross potential rent", sign: 1 },
  { key: "lossToLease", label: "Loss to lease", sign: -1 },
  { key: "vacancy", label: "Vacancy", sign: -1 },
  { key: "concessions", label: "Concessions", sign: -1 },
  { key: "badDebt", label: "Credit loss", sign: -1 },
  { key: "otherIncome", label: "Other income", sign: 1 },
  {
    key: "operatingExpenses",
    label: "Operating expenses (insurance, repairs, utilities, administrative)",
    sign: -1,
  },
  { key: "propertyTax", label: "Property tax", sign: -1 },
  { key: "managementFee", label: "Management fee", sign: -1 },
  { key: "capital", label: "Reserves and capital spending", sign: -1 },
];

/** A market view worth more than this many points of return, against the research figures, is called out. A design value. */
const HOPEFUL_VIEW = 0.01;
const points = (v: number | null) =>
  v === null ? "n/a" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(2)} points`;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

export function buildPostMortem(state: GameState): PostMortem | null {
  const { sale, owned } = state;
  const locked = state.lockedRecords[state.lockedRecords.length - 1];
  const actual = ledgerDealFlows(state);
  if (!sale || !owned || !locked || !actual) return null;
  const { truth, months } = world(state.seed);
  const inputs: UnderwritingInputs = locked.inputs;
  const hold = sale.holdMonths;

  // 1. Underwriting: as submitted, and the same assumptions on monthly timing.
  const submitted = underwrite(inputs);
  const onMonthly =
    inputs.timing === "monthly"
      ? submitted
      : underwrite({ ...inputs, timing: "monthly" });
  const uwUnlevered = unique(onMonthly.unleveredIrr.irr);
  const uwLevered = inputs.loan
    ? unique(onMonthly.leveredIrr.irr)
    : uwUnlevered;

  // 2. The player's assumptions on the deal actually closed and the months actually held.
  const investedBeforeDebt = -actual.unlevered[0]!;
  const investedAfterDebt = -actual.levered[0]!;
  const prepay = prepaymentRate(bankTerms(), hold);
  const own = projectMultifamily(inputs.income, hold + 12).months;
  const ownSale =
    (sum(own.slice(hold, hold + 12).map((m) => m.noi)) / inputs.exitCapRate) *
    (1 - inputs.sellingCostRate);
  const step2 = scenario({
    investedBeforeDebt,
    investedAfterDebt,
    loanAmount: owned.loanAmount,
    cashFlowBeforeDebt: own.slice(0, hold).map((m) => m.noi - m.capital),
    saleNetOfCosts: ownSale,
    prepaymentRate: prepay,
  });

  // 3. The player's property, with the neutral market in place of his own market view:
  //    rent growth, vacancy, expense growth and exit cap rate. This is judgment, not luck.
  const neutral = neutralPath();
  const viewIncome = {
    ...inputs.income,
    marketRentGrowth: neutral.rentGrowth,
    otherIncomeGrowth: neutral.rentGrowth,
    vacancyRate: neutral.vacancy,
    expenseGrowth: neutral.expenseGrowth,
  };
  const viewMonths = projectMultifamily(viewIncome, hold + 12).months;
  const viewSale =
    (sum(viewMonths.slice(hold, hold + 12).map((m) => m.noi)) /
      capRateAtMonth(neutral, hold)) *
    (1 - inputs.sellingCostRate);
  const stepView = scenario({
    investedBeforeDebt,
    investedAfterDebt,
    loanAmount: owned.loanAmount,
    cashFlowBeforeDebt: viewMonths.slice(0, hold).map((m) => m.noi - m.capital),
    saleNetOfCosts: viewSale,
    prepaymentRate: prepay,
  });

  // 4. The real property in that same neutral market.
  const neutralMonths = actualMonths(truth, neutral, hold + 12);
  const discount = sale.forced ? tuningNumber("sale.forcedSaleDiscount") : 0;
  const sellingRate = figureValue("slc.small-mf.selling-costs");
  const neutralPrice = Math.round(
    marketValueAt(truth, neutral, hold).price * (1 - discount),
  );
  const step3 = scenario({
    investedBeforeDebt,
    investedAfterDebt,
    loanAmount: owned.loanAmount,
    cashFlowBeforeDebt: neutralMonths
      .slice(0, hold)
      .map((m) => m.noi - m.capital),
    saleNetOfCosts: neutralPrice * (1 - sellingRate),
    prepaymentRate: prepay,
  });

  const irr2 = monthlyIrr(step2.unlevered);
  const irrView = monthlyIrr(stepView.unlevered);
  const irr3 = monthlyIrr(step3.unlevered);
  const irr4 = monthlyIrr(actual.unlevered);
  const actualLevered = monthlyIrr(actual.levered);
  const diff = (a: number | null, b: number | null) =>
    a === null || b === null ? null : a - b;

  const bridge: BridgeStep[] = [
    {
      label: "Your underwriting",
      explanation:
        "Your assumptions, your price and your planned hold, on monthly timing.",
      change: null,
      unleveredIrrAfter: uwUnlevered,
    },
    {
      label: "The deal you actually closed and held",
      explanation: `Actual price, credits, closing and report costs, and ${hold} months held instead of ${inputs.holdYears * 12}. Your operating and exit assumptions are kept.`,
      change: diff(irr2, uwUnlevered),
      unleveredIrrAfter: irr2,
    },
    {
      label: "Your market view against the evidence",
      explanation: `Your rent growth, vacancy, expense growth and exit cap rate are replaced by the research figures you were given, held flat: rent growth ${pct(neutral.rentGrowth[0]!)}, vacancy ${pct(neutral.vacancy[0]!)}, expense growth ${pct(neutral.expenseGrowth[0]!)}, cap rate ${pct(neutral.capRate[0]!)}. A negative number means your forecast was more hopeful than those figures; a positive one, more cautious. This is judgment, not luck. Holding today's figures flat is itself an assumption, and not yet an approved one.`,
      change: diff(irrView, irr2),
      unleveredIrrAfter: irrView,
    },
    {
      label: "Property and execution",
      explanation:
        "How the property really performs in that same flat market: its true rents, costs, taxes and repairs against what you entered. This is where missed clues show up.",
      change: diff(irr3, irrView),
      unleveredIrrAfter: irr3,
    },
    {
      label: "Market",
      explanation:
        "What rents, vacancy, costs and cap rates actually did, against that expectation. Nobody could have known this at purchase: it is luck, good or bad.",
      change: diff(irr4, irr3),
      unleveredIrrAfter: irr4,
    },
  ];

  const uwLeverage = inputs.loan ? diff(uwLevered, uwUnlevered) : null;
  const actualLeverage =
    owned.loanAmount > 0 ? diff(actualLevered, irr4) : null;
  const leverageNote =
    actualLeverage === null
      ? "You bought without a loan."
      : actualLeverage < 0
        ? `Borrowing LOWERED your return by ${(Math.abs(actualLeverage) * 100).toFixed(2)} points. The loan cost more each year than the property earned on its price. That is negative leverage, and it was visible before you bought: compare the loan's yearly payment per dollar borrowed with the cap rate you paid.`
        : `Borrowing raised your return by ${(actualLeverage * 100).toFixed(2)} points.${uwLeverage !== null && uwLeverage < 0 ? ` Your own forecast said it would lower it by ${(Math.abs(uwLeverage) * 100).toFixed(2)} points: the loan cost more each year than the property was expected to earn on its price. It helped only because the result beat the forecast.` : ""}`;

  // Line by line, over the months both the forecast and the actual cover.
  const compared = Math.min(hold, inputs.holdYears * 12);
  const lines: LineComparison[] = LINES.map(({ key, label, sign }) => {
    const underwritten = sign * sum(own.slice(0, compared).map((m) => m[key]));
    const real = sign * sum(months.slice(0, compared).map((m) => m[key]));
    return {
      label,
      underwritten,
      actual: real,
      difference: real - underwritten,
    };
  });
  const lostRent = sum(months.slice(0, compared).map((m) => m.eventLostRent));
  lines.push({
    label: "Rent lost to a non-paying unit",
    underwritten: 0,
    actual: -lostRent,
    difference: -lostRent,
  });
  const uwDebt = inputs.loan
    ? -sum(submitted.deal.years.map((y) => y.debtService)) *
      (compared / (inputs.holdYears * 12))
    : 0;
  const actualDebt =
    owned.loanAmount > 0
      ? -sum(
          loanSchedule(owned.loanAmount)
            .periods.slice(0, compared)
            .map((p) => p.payment),
        )
      : 0;
  lines.push({
    label: "Loan payments",
    underwritten: uwDebt,
    actual: actualDebt,
    difference: actualDebt - uwDebt,
  });
  lines.push({
    label: "Purchase price, less seller credits",
    underwritten: -inputs.purchasePrice,
    actual: -(owned.price - owned.credit),
    difference: inputs.purchasePrice - (owned.price - owned.credit),
  });
  lines.push({
    label: "Closing and report costs",
    underwritten: -inputs.closingCosts,
    actual: -(investedBeforeDebt - (owned.price - owned.credit)),
    difference:
      inputs.closingCosts - (investedBeforeDebt - (owned.price - owned.credit)),
  });
  lines.push({
    label: "Sale price",
    underwritten: submitted.deal.sale.grossPrice,
    actual: sale.price,
    difference: sale.price - submitted.deal.sale.grossPrice,
  });
  lines.push({
    label: "Selling costs",
    underwritten: -submitted.deal.sale.sellingCosts,
    actual: -sale.sellingCosts,
    difference: submitted.deal.sale.sellingCosts - sale.sellingCosts,
  });
  lines.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));

  // Clues.
  const held = new Map(state.documents.map((d) => [d.document.id, d]));
  const titleOf = (id: string) =>
    held.get(id)?.document.title ?? id.replace(/-/g, " ");
  const taxYear = Math.min(1, Math.ceil(hold / 12) - 1);
  const actualTaxInYear = sum(
    months.slice(taxYear * 12, taxYear * 12 + 12).map((m) => m.propertyTax),
  );
  const forecastTaxInYear = sum(
    own.slice(taxYear * 12, taxYear * 12 + 12).map((m) => m.propertyTax),
  );
  const taxPriced = forecastTaxInYear >= 0.9 * actualTaxInYear;
  const taxOverstated = forecastTaxInYear > 1.25 * actualTaxInYear;
  const leaseAudit = held.has("lease-audit");
  const unitCredited =
    state.contract?.grantedFindings.includes("non-paying-unit") ?? false;
  const oneTimeBudget = sum(inputs.income.capitalItems.map((i) => i.amount));
  const records = trapRecords(
    truth,
    sum(months.slice(0, 12).map((m) => m.propertyTax)),
  );
  const clues: ClueReview[] = records.map((record) => {
    const confirmed = held.has(record.confirmedBy);
    let status: string;
    if (record.id === "tax-reassessment") {
      status = taxOverstated
        ? `Overstated. You forecast ${money(forecastTaxInYear)} of tax in year ${taxYear + 1}; it was ${money(actualTaxInYear)}. You saw the risk but did not size it: tax follows the assessed value times the rate.`
        : taxPriced
          ? `Priced. You forecast ${money(forecastTaxInYear)} of tax in year ${taxYear + 1}; it was ${money(actualTaxInYear)}.`
          : `Missed in your numbers. You forecast ${money(forecastTaxInYear)} of tax in year ${taxYear + 1}; it was ${money(actualTaxInYear)}.${confirmed ? " You did call the assessor's office." : " A call to the assessor's office would have explained how the value is set."}`;
    } else if (record.id === "non-paying-unit") {
      status = unitCredited
        ? "Found, and you won a credit from the seller for it."
        : leaseAudit
          ? "Found by your lease audit, but you did not ask the seller for a credit."
          : "Missed. You did not order the lease audit, so you learned of it after closing.";
    } else {
      status = confirmed
        ? "Checked. Your condition report cleared it."
        : `Not checked. It happened to be fine.${oneTimeBudget >= 15_000 ? ` You set aside ${money(oneTimeBudget)} of one-time capital without a report to support it.` : ""}`;
    }
    return {
      name: record.name,
      kind: record.kind,
      status,
      clues: record.clues.map((c) => ({
        document: titleOf(c.documentId),
        page: c.page,
        what: c.what,
        youHadIt: held.has(c.documentId),
      })),
      confirmedBy: titleOf(record.confirmedBy),
      effect: record.effect,
    };
  });

  // Verdict: judgment and outcome are judged separately.
  const missed: string[] = [];
  if (!taxPriced) missed.push("the property tax reset");
  if (!leaseAudit) missed.push("the unit that was not paying");
  const forecast = inputs.loan ? uwLevered : uwUnlevered;
  const result = owned.loanAmount > 0 ? actualLevered : irr4;
  const better = forecast !== null && result !== null && result >= forecast;
  const marketView = bridge[2]!.change;
  const market = bridge[4]!.change;
  const marketText =
    market === null
      ? ""
      : market > 0.005
        ? ` The market added ${points(market)} that nobody could have counted on.`
        : market < -0.005
          ? ` The market took away ${points(Math.abs(market)).replace("+", "")} that nobody could have foreseen.`
          : " The market did roughly what was expected.";
  // The forecast itself is judged too: finding every clue does not make a deal worth buying.
  const forecastLoss = forecast !== null && forecast < 0;
  const forecastNegativeLeverage =
    inputs.loan !== null &&
    uwLevered !== null &&
    uwUnlevered !== null &&
    uwLevered < uwUnlevered;
  const ownForecast = forecastLoss
    ? ` Your own model forecast a loss of ${points(Math.abs(forecast)).replace("+", "")} a year on your money, and you bought anyway.`
    : forecastNegativeLeverage
      ? " Your own model showed that borrowing lowered your return, and you borrowed anyway."
      : "";
  const hopeful = marketView !== null && marketView < -HOPEFUL_VIEW;
  const process =
    (missed.length === 0
      ? "You found what there was to find."
      : `Your underwriting missed ${missed.join(" and ")}.`) +
    (hopeful
      ? ` Your forecast assumed a market well better than the figures you held: that alone was worth ${points(Math.abs(marketView)).replace("+", "")} of your forecast return.`
      : "");
  let outcome: string;
  if (better)
    outcome =
      missed.length === 0 && !forecastLoss && !hopeful
        ? " The result matched or beat your forecast."
        : " The result matched or beat your forecast anyway: a good result from a weak decision is not skill.";
  else outcome = " The result came in below your forecast.";
  const luck =
    market === null
      ? ""
      : market > 0.005
        ? " That part was luck."
        : market < -0.005
          ? " That part was bad luck, not bad judgment."
          : "";
  const verdict = `${process}${ownForecast}${outcome}${marketText}${luck}`;

  let lesson: string;
  if (!taxPriced)
    lesson =
      "Underwrite property tax on what the assessor will do after you buy, not on the seller's bill. Compare the assessor's value on the tax notice with the price you are paying.";
  else if (!leaseAudit)
    lesson =
      'A rent roll says who is supposed to pay. The trailing 12 months says who did. Put them side by side, month by month, before you believe "fully occupied".';
  else if (hopeful)
    lesson =
      "Your rent growth, vacancy, expense growth or exit cap rate was far from the evidence you held. Write down the source for each market assumption before you bid, and test the deal on the research figures as well as on your own.";
  else if (
    forecastNegativeLeverage ||
    (actualLeverage !== null && actualLeverage < 0)
  )
    lesson =
      "When the loan's yearly cost per dollar is above the cap rate you pay, every dollar borrowed lowers your cash return. Borrow less, pay less, or pass.";
  else
    lesson =
      "Your exit cap rate and rent growth carry most of the return. Test them before you bid, not after.";

  const startCash = tuningNumber("start.cash");
  const endCash =
    sum(state.ledger.filter((e) => e.account === "cash").map((e) => e.cents)) /
    100;
  const overhead =
    sum(
      state.ledger.filter((e) => e.category === "Overhead").map((e) => e.cents),
    ) / 100;

  const returns: LabelledReturn[] = [
    {
      label: "Your underwriting, as submitted",
      timing: inputs.timing,
      unleveredIrr: unique(submitted.unleveredIrr.irr),
      leveredIrr: inputs.loan ? unique(submitted.leveredIrr.irr) : null,
      unleveredMultiple: submitted.unleveredMultiple,
      leveredMultiple: inputs.loan ? submitted.leveredMultiple : null,
    },
    {
      label: "Your underwriting, same assumptions on monthly timing",
      timing: "monthly",
      unleveredIrr: uwUnlevered,
      leveredIrr: inputs.loan ? uwLevered : null,
      unleveredMultiple: onMonthly.unleveredMultiple,
      leveredMultiple: inputs.loan ? onMonthly.leveredMultiple : null,
    },
    {
      label: "Actual",
      timing: "monthly",
      unleveredIrr: irr4,
      leveredIrr: owned.loanAmount > 0 ? actualLevered : null,
      unleveredMultiple: multipleOf(actual.unlevered),
      leveredMultiple: owned.loanAmount > 0 ? multipleOf(actual.levered) : null,
    },
  ];

  return {
    holdMonths: hold,
    timingNote:
      "Forecast and actual are compared on the same timing: monthly cash flows, with the monthly IRR annualized. Your figures as submitted are shown on the timing you chose.",
    returns,
    bridge,
    bridgeNote:
      "Each step changes one thing and reruns the numbers, in the order shown. The steps add up exactly to actual minus underwritten. A different order would move some of the difference between steps, so treat the split as an estimate.",
    leverage: {
      underwritten: uwLeverage,
      actual: actualLeverage,
      note: leverageNote,
    },
    lines,
    linesNote: `Totals over the first ${compared} months, the period both your forecast and the actual results cover. Largest differences first. Sale figures are for your planned sale against the actual one.`,
    clues,
    reasons: {
      reasonsForBuying: inputs.reasonsForBuying,
      whatWouldProveMeWrong: inputs.whatWouldProveMeWrong,
      committee: locked.committeeAnswers,
    },
    verdict,
    lesson,
    practice:
      "Scenario practice arrives in Phase 7. Until then, start a new game and try the same building with a different offer, loan or hold period.",
    cash: {
      start: startCash,
      end: endCash,
      fromDeal: endCash - startCash - overhead,
      overhead,
    },
  };
}
