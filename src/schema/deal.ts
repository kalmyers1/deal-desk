/** The shape of a handcrafted deal file in /data/deals. These files hold TRUTH and are read only by the simulation. */
import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const share = z.number().min(0).max(2);
const twelve = z.array(z.number().nonnegative()).length(12);

export const dealFileSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    addressLine: z.string().min(1),
    submarketId: z.string().min(1),
    pin: z.object({ lat: z.number(), lng: z.number() }).strict(),
    yearBuilt: z.number().int(),
    buildingSf: z.number().positive(),
    landSf: z.number().positive(),
    brokerName: z.string().min(1),
    sellerName: z.string().min(1),
    bankName: z.string().min(1),
    units: z
      .array(
        z
          .object({
            unit: z.string().min(1),
            type: z.enum(["Studio", "1BR", "2BR"]),
            sf: z.number().positive(),
            rent: z.number().positive(),
            tenant: z.string().min(1),
            moveIn: isoDate,
            leaseEnd: isoDate.nullable(),
            deposit: z.number().nonnegative(),
          })
          .strict(),
      )
      .min(1),
    otherIncomePerUnitMonth: z.number().nonnegative(),
    trailingYear: z
      .object({
        lastMonth: isoDate,
        turnoverVacancy: z.object({ unit: z.string(), monthIndex: z.number().int().min(0).max(11) }).strict(),
        repairsByMonth: twelve,
        utilitiesByMonth: twelve,
        adminByMonth: twelve,
        insurancePerUnit: z.number().nonnegative(),
        insuranceMonthIndex: z.number().int().min(0).max(11),
        taxMonthIndex: z.number().int().min(0).max(11),
      })
      .strict(),
    nonPaying: z
      .object({
        unit: z.string(),
        monthsUnpaid: z.number().int().min(1).max(11),
        evictionCost: z.number().nonnegative(),
        turnCost: z.number().nonnegative(),
        emptyMonthsAfterPurchase: z.number().int().nonnegative(),
      })
      .strict(),
    insuranceQuotePerUnit: z.number().positive(),
    assessment: z
      .object({
        currentRatioToFairValue: share,
        ratioByOwnershipYear: z.array(share).min(1),
        nominalTaxRateRecord: z.string(),
        note: z.string(),
      })
      .strict(),
    capitalEvents: z.array(z.object({ month: z.number().int().nonnegative(), amount: z.number().positive(), label: z.string().min(1) }).strict()),
    seller: z
      .object({
        type: z.enum(["individual", "family", "institution", "lender", "developer"]),
        reasonForSelling: z.string().min(1),
        minimumToFairValue: share,
        askingToFairValue: share,
        timePressure: z.number().min(0).max(1),
      })
      .strict(),
    appraisal: z.object({ ceilingToFairValue: share, noise: z.number().min(0).max(0.2) }).strict(),
    brokerProForma: z.object({ vacancyRate: z.number().min(0).max(1) }).strict(),
  })
  .strict();

export type DealFile = z.infer<typeof dealFileSchema>;
