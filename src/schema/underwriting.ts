/**
 * The checked shape of an underwriting submission (DECISIONS D-013).
 *
 * The Excel Submission sheet, the in-game form and the locked record are all
 * read through this one schema, so they cannot drift apart. The last lines of
 * this file make the build fail if the schema and the engine's
 * `UnderwritingInputs` type ever disagree.
 */
import { z } from "zod";
import type { CalendarDate } from "../engine/calendarDate";
import type { UnderwritingInputs } from "../engine/underwriting";

const rate = z.number().finite();
const share = z.number().min(0).max(1);
const money = z.number().finite().nonnegative();
const byYear = z.union([z.number().finite(), z.array(z.number().finite()).min(1).readonly()]);
const shareByYear = z.union([share, z.array(share).min(1).readonly()]);

const unitTypeSchema = z
  .object({ name: z.string().min(1), units: z.number().int().positive(), averageSf: z.number().positive(), marketRentMonthly: money })
  .strict()
  .readonly();

const renovationSchema = z
  .object({
    unitType: z.string().min(1),
    units: z.number().int().positive(),
    startMonth: z.number().int().nonnegative(),
    unitsPerMonth: z.number().positive(),
    costPerUnit: money,
    downtimeMonths: z.number().int().nonnegative(),
    monthlyPremium: z.number().finite(),
  })
  .strict()
  .readonly();

export const multifamilyInputsSchema = z
  .object({
    unitTypes: z.array(unitTypeSchema).min(1).readonly(),
    marketRentGrowth: byYear,
    lossToLeaseRate: shareByYear,
    vacancyRate: shareByYear,
    concessionsRate: shareByYear,
    badDebtRate: shareByYear,
    otherIncomePerUnitMonth: money,
    utilityReimbursementPerUnitMonth: money,
    otherIncomeGrowth: byYear,
    expenseLines: z.array(z.object({ name: z.string().min(1), yearOneAmount: money }).strict().readonly()).readonly(),
    expenseGrowth: byYear,
    propertyTaxByYear: z.union([money, z.array(money).min(1).readonly()]),
    managementFeeRate: share,
    reservesPerUnitYear: money,
    renovations: z.array(renovationSchema).readonly(),
    capitalItems: z.array(z.object({ month: z.number().int().nonnegative(), amount: money, label: z.string() }).strict().readonly()).readonly(),
  })
  .strict()
  .readonly();

export const underwritingInputsSchema = z
  .object({
    assetType: z.literal("multifamily"),
    /** Required: there is no default, so the timing is always a stated choice (D-002). */
    timing: z.enum(["annual", "monthly"]),
    purchasePrice: z.number().positive(),
    closingCosts: money,
    income: multifamilyInputsSchema,
    holdYears: z.number().int().min(1).max(30),
    exitCapRate: z.number().positive().max(1),
    sellingCostRate: z.number().min(0).max(0.5),
    exitTax: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("asProjected") }).strict().readonly(),
      z.object({ mode: z.literal("reassessedAtSalePrice"), taxRate: rate.nonnegative(), exemptShare: share, assessedShareOfPrice: share }).strict().readonly(),
    ]),
    loan: z
      .object({
        amount: z.number().positive(),
        annualRate: rate.nonnegative().max(1),
        amortizationYears: z.number().min(0).max(40),
        interestOnlyMonths: z.number().int().nonnegative(),
        feeRate: share,
        prepaymentCostRate: share,
        dayCount: z.enum(["30/360", "actual/360"]),
        startDate: z.custom<CalendarDate>((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)).nullable(),
      })
      .strict()
      .readonly()
      .nullable(),
    equity: z.object({ lpShare: share, prefRate: rate.nonnegative().max(1), promote: z.number().min(0).max(0.99) }).strict().readonly().nullable(),
    stabilizedYear: z.number().int().min(1),
    reasonsForBuying: z.string(),
    whatWouldProveMeWrong: z.string(),
  })
  .strict()
  .readonly();

export type CheckedUnderwritingInputs = z.infer<typeof underwritingInputsSchema>;

// Build-time proof that the schema and the engine type are the same shape, in both directions.
type Assert<T extends true> = T;
export type SchemaMatchesEngine = Assert<CheckedUnderwritingInputs extends UnderwritingInputs ? true : false>;
export type EngineMatchesSchema = Assert<UnderwritingInputs extends CheckedUnderwritingInputs ? true : false>;
