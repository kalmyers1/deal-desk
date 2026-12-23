/**
 * The underwriting submission: ONE definition of every input the player must
 * give (SPEC section 10, DECISIONS D-013).
 *
 * The Excel Submission sheet, the in-game form and the locked record are all
 * generated from the FIELDS list below, so they cannot drift apart.
 *
 * Rates are stored as fractions (6% is 0.06). In the workbook those cells are
 * formatted as percentages, so typing 6 into one gives 6%.
 *
 * No judgment input has a default. Only facts are pre-filled, with their source.
 */
import type { UnderwritingInputs } from "../engine";
import { underwritingInputsSchema } from "../schema/underwriting";

export type FieldUnit = "USD" | "USD/month" | "USD/year" | "USD/unit/month" | "USD/unit/year" | "percent" | "years" | "months" | "x" | "text" | "choice";

export interface SubmissionField {
  readonly key: string;
  readonly label: string;
  readonly unit: FieldUnit;
  readonly group: "Deal" | "Income" | "Expenses" | "Loan" | "Reasons" | "Your results";
  readonly required: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly choices?: readonly string[];
  readonly help: string;
}

/** Years covered by the form. The Phase 2 loan falls due after 5 years, so the hold is 1 to 5 years and year 6 is the year after sale. */
export const MAX_HOLD_YEARS = 5;
const YEARS = [1, 2, 3, 4, 5, 6] as const;

const rate = (key: string, label: string, group: SubmissionField["group"], min: number, max: number, help: string, required = true): SubmissionField => ({
  key,
  label,
  unit: "percent",
  group,
  required,
  min,
  max,
  help,
});
const usd = (key: string, label: string, unit: FieldUnit, group: SubmissionField["group"], help: string, max = 1e8, required = true): SubmissionField => ({
  key,
  label,
  unit,
  group,
  required,
  min: 0,
  max,
  help,
});

export const FIELDS: readonly SubmissionField[] = [
  { key: "timing", label: "Cash flow timing", unit: "choice", group: "Deal", required: true, choices: ["annual", "monthly"], help: "annual: each year's cash arrives at the end of the year. monthly: cash arrives month by month and the IRR is annualized. Your IRR is checked on the timing you state." },
  usd("purchasePrice", "Purchase price", "USD", "Deal", "What you plan to pay."),
  usd("closingCosts", "Closing costs (not the lender's fee)", "USD", "Deal", "Title, escrow, legal, reports and other costs of buying, in dollars."),
  { key: "holdYears", label: "Hold period", unit: "years", group: "Deal", required: true, min: 1, max: MAX_HOLD_YEARS, help: "Whole years from closing to sale." },
  rate("exitCapRate", "Exit cap rate", "Deal", 0.02, 0.15, "Applied to NOI for the 12 months AFTER the sale."),
  rate("sellingCostRate", "Selling costs", "Deal", 0, 0.1, "Share of the sale price."),

  usd("marketRent1BR", "Market rent, one-bedroom, year 1", "USD/month", "Income", "Dollars per unit per MONTH.", 5000),
  usd("marketRent2BR", "Market rent, two-bedroom, year 1", "USD/month", "Income", "Dollars per unit per MONTH.", 5000),
  ...YEARS.slice(1).map((y) => rate(`rentGrowthY${y}`, `Rent growth into year ${y}`, "Income", -0.2, 0.2, `Change in market rent from year ${y - 1} to year ${y}.`)),
  rate("lossToLeaseRate", "Loss to lease", "Income", 0, 0.5, "In-place rents below market, as a share of gross potential rent."),
  rate("vacancyRate", "Vacancy", "Income", 0, 0.5, "Share of gross potential rent."),
  rate("badDebtRate", "Credit loss", "Income", 0, 0.5, "Rent billed and not collected, as a share of gross potential rent."),
  rate("concessionsRate", "Concessions", "Income", 0, 0.5, "Free rent and discounts, as a share of gross potential rent."),
  usd("otherIncomePerUnitMonth", "Other income", "USD/unit/month", "Income", "Laundry and similar, per unit per month. Grows with rent.", 1000),

  usd("insuranceY1", "Insurance, year 1", "USD/year", "Expenses", "Total dollars for the building."),
  usd("repairsY1", "Repairs, maintenance and turnover, year 1", "USD/year", "Expenses", "Total dollars for the building."),
  usd("utilitiesY1", "Utilities, year 1", "USD/year", "Expenses", "Total dollars for the building."),
  usd("adminY1", "Administrative, year 1", "USD/year", "Expenses", "Total dollars for the building."),
  rate("expenseGrowth", "Expense growth", "Expenses", -0.1, 0.2, "Yearly growth of the four lines above and of reserves."),
  rate("managementFeeRate", "Management fee", "Expenses", 0, 0.2, "Share of effective gross income."),
  ...YEARS.map((y) => usd(`propertyTaxY${y}`, `Property tax, year ${y}`, "USD/year", "Expenses", "Total dollars. Year by year, because what happens to the assessment is your judgment.")),
  usd("reservesPerUnitYear", "Replacement reserve", "USD/unit/year", "Expenses", "Below NOI. Per unit per year.", 10000),
  ...YEARS.slice(0, MAX_HOLD_YEARS).map((y) => usd(`oneTimeCapitalY${y}`, `One-time capital spending, year ${y}`, "USD", "Expenses", "Below NOI. Dollars spent at the start of the year. Enter 0 for none.")),

  usd("loanAmount", "Loan amount", "USD", "Loan", "Enter 0 for no loan."),
  rate("interestRate", "Interest rate", "Loan", 0, 0.25, "Yearly rate. Payments are monthly on a 30/360 basis."),
  { key: "amortizationYears", label: "Amortization", unit: "years", group: "Loan", required: true, min: 0, max: 40, help: "0 means interest-only." },
  { key: "interestOnlyMonths", label: "Interest-only period", unit: "months", group: "Loan", required: true, min: 0, max: 120, help: "Months at the start with interest only. Enter 0 for none." },
  rate("loanFeeRate", "Lender's fee", "Loan", 0, 0.1, "Share of the loan, paid at closing."),
  rate("prepaymentCostRate", "Prepayment charge at sale", "Loan", 0, 0.1, "Share of the balance repaid, for the year in which you plan to sell."),

  { key: "reasonsForBuying", label: "Why are you buying this?", unit: "text", group: "Reasons", required: true, help: "In your own words. Shown back to you after the sale." },
  { key: "whatWouldProveMeWrong", label: "What would prove you wrong?", unit: "text", group: "Reasons", required: true, help: "The thing you would watch for." },

  usd("out_noiYear1", "Your NOI, year 1", "USD/year", "Your results", "From your own model.", 1e8, false),
  usd("out_salePrice", "Your sale price, before selling costs", "USD", "Your results", "From your own model.", 1e9, false),
  { key: "out_unleveredIrr", label: "Your unlevered IRR", unit: "percent", group: "Your results", required: false, min: -1, max: 2, help: "On the timing you stated." },
  { key: "out_leveredIrr", label: "Your levered IRR", unit: "percent", group: "Your results", required: false, min: -1, max: 2, help: "On the timing you stated. Leave empty with no loan." },
  { key: "out_equityMultiple", label: "Your equity multiple", unit: "x", group: "Your results", required: false, min: 0, max: 50, help: "All cash received divided by all cash paid in, after debt." },
  { key: "out_dscrYear1", label: "Your DSCR, year 1", unit: "x", group: "Your results", required: false, min: 0, max: 50, help: "NOI divided by debt service. Leave empty with no loan." },
];

export const FIELD_BY_KEY: ReadonlyMap<string, SubmissionField> = new Map(FIELDS.map((f) => [f.key, f]));

export type SubmissionValue = number | string | null;
/** Raw values keyed by field. What the Excel import and the in-game form both produce. */
export type Submission = Readonly<Record<string, SubmissionValue>>;

export interface FieldProblem {
  readonly key: string;
  readonly label: string;
  /** The workbook cell, when the value came from Excel. */
  readonly cell: string | null;
  readonly message: string;
}

const asPercent = (v: number) => `${(v * 100).toFixed(2)}%`;

/** Types, ranges and missing fields. Says what is wrong with the entry, never what the right answer is. */
export function validateSubmission(submission: Submission, cells: Readonly<Record<string, string>> = {}): FieldProblem[] {
  const problems: FieldProblem[] = [];
  const add = (field: SubmissionField, message: string) => problems.push({ key: field.key, label: field.label, cell: cells[field.key] ?? null, message });
  for (const field of FIELDS) {
    const value = submission[field.key] ?? null;
    const empty = value === null || value === "";
    if (empty) {
      if (field.required) add(field, "Missing. Enter a value (0 is allowed where the help text says so).");
      continue;
    }
    if (field.unit === "text") {
      if (typeof value !== "string" || value.trim().length < 20) add(field, "Write at least a sentence (20 characters or more).");
      continue;
    }
    if (field.unit === "choice") {
      if (typeof value !== "string" || !field.choices!.includes(value.trim().toLowerCase())) add(field, `Must be one of: ${field.choices!.join(", ")}.`);
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      add(field, `Must be a number${typeof value === "string" ? `, but the cell holds text ("${value.slice(0, 30)}")` : ""}.`);
      continue;
    }
    if (field.unit === "percent") {
      if (field.max !== undefined && value > field.max) {
        add(field, `Reads as ${asPercent(value)}, above the allowed ${asPercent(field.max)}. The cell is a percentage: 6% is stored as 0.06.${value >= 1 ? " A whole number typed into a cell that is not formatted as a percentage is read as hundreds of percent." : ""}`);
      } else if (field.min !== undefined && value < field.min) {
        add(field, `Reads as ${asPercent(value)}, below the allowed ${asPercent(field.min)}.${value > 0 && value < 0.002 && field.min > 0 ? " Check that you did not divide by 100 twice." : ""}`);
      }
      continue;
    }
    if (field.unit === "years" || field.unit === "months") {
      if (field.key !== "amortizationYears" && !Number.isInteger(value)) add(field, "Must be a whole number.");
    }
    if (field.max !== undefined && value > field.max) {
      add(field, `${value.toLocaleString("en-US")} is above the allowed ${field.max.toLocaleString("en-US")}.${field.unit === "USD/month" ? " This cell wants dollars per unit per MONTH, not per year." : ""}`);
    } else if (field.min !== undefined && value < field.min) {
      add(field, `${value.toLocaleString("en-US")} is below the allowed ${field.min.toLocaleString("en-US")}.`);
    }
  }
  const num = (key: string) => (typeof submission[key] === "number" ? (submission[key] as number) : null);
  const loan = num("loanAmount");
  const price = num("purchasePrice");
  if (loan !== null && price !== null && loan >= price && price > 0) {
    add(FIELD_BY_KEY.get("loanAmount")!, "The loan is as large as the purchase price.");
  }
  return problems;
}

export interface UnitMix {
  readonly name: "1BR" | "2BR";
  readonly units: number;
  readonly averageSf: number;
}

/** Turns a validated submission into the engine's inputs. Throws if the submission has not been validated. */
export function toUnderwritingInputs(submission: Submission, unitMix: readonly UnitMix[]): UnderwritingInputs {
  const n = (key: string): number => {
    const value = submission[key];
    if (typeof value !== "number") throw new Error(`Submission field "${key}" is not a number`);
    return value;
  };
  const text = (key: string) => String(submission[key] ?? "").trim();
  const holdYears = n("holdYears");
  const growth = [2, 3, 4, 5, 6].map((y) => n(`rentGrowthY${y}`));
  const loanAmount = n("loanAmount");
  const rentOf = (name: string) => (name === "1BR" ? n("marketRent1BR") : n("marketRent2BR"));
  const inputs: UnderwritingInputs = {
    assetType: "multifamily",
    timing: text("timing").toLowerCase() === "monthly" ? "monthly" : "annual",
    purchasePrice: n("purchasePrice"),
    closingCosts: n("closingCosts"),
    income: {
      unitTypes: unitMix.map((u) => ({ name: u.name, units: u.units, averageSf: u.averageSf, marketRentMonthly: rentOf(u.name) })),
      marketRentGrowth: growth,
      lossToLeaseRate: n("lossToLeaseRate"),
      vacancyRate: n("vacancyRate"),
      concessionsRate: n("concessionsRate"),
      badDebtRate: n("badDebtRate"),
      otherIncomePerUnitMonth: n("otherIncomePerUnitMonth"),
      utilityReimbursementPerUnitMonth: 0,
      otherIncomeGrowth: growth,
      expenseLines: [
        { name: "Insurance", yearOneAmount: n("insuranceY1") },
        { name: "Repairs, maintenance and turnover", yearOneAmount: n("repairsY1") },
        { name: "Utilities", yearOneAmount: n("utilitiesY1") },
        { name: "Administrative", yearOneAmount: n("adminY1") },
      ],
      expenseGrowth: n("expenseGrowth"),
      propertyTaxByYear: [1, 2, 3, 4, 5, 6].map((y) => n(`propertyTaxY${y}`)),
      managementFeeRate: n("managementFeeRate"),
      reservesPerUnitYear: n("reservesPerUnitYear"),
      renovations: [],
      capitalItems: [1, 2, 3, 4, 5]
        .map((y) => ({ month: (y - 1) * 12, amount: n(`oneTimeCapitalY${y}`), label: `One-time capital, year ${y}` }))
        .filter((item) => item.amount > 0 && item.month < holdYears * 12),
    },
    holdYears,
    exitCapRate: n("exitCapRate"),
    sellingCostRate: n("sellingCostRate"),
    exitTax: { mode: "asProjected" },
    loan:
      loanAmount > 0
        ? {
            amount: loanAmount,
            annualRate: n("interestRate"),
            amortizationYears: n("amortizationYears"),
            interestOnlyMonths: n("interestOnlyMonths"),
            feeRate: n("loanFeeRate"),
            prepaymentCostRate: n("prepaymentCostRate"),
            dayCount: "30/360", startDate: null,
          }
        : null,
    equity: null,
    stabilizedYear: Math.min(2, holdYears + 1),
    reasonsForBuying: text("reasonsForBuying"),
    whatWouldProveMeWrong: text("whatWouldProveMeWrong"),
  };
  return underwritingInputsSchema.parse(inputs) as UnderwritingInputs;
}
