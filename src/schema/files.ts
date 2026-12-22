/** Shapes of the non-numeric data files: submarkets, lender and investor types, tuning. */
import { z } from "zod";

export const submarketSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    /** The city whose zoning code applies. Development sites are Salt Lake City only until other codes are researched. */
    jurisdiction: z.string().min(1),
    developmentAllowed: z.boolean(),
    status: z.enum(["verified", "reported", "assumed"]),
    notes: z.string(),
  })
  .strict();
export const submarketFileSchema = z.array(submarketSchema);
export type Submarket = z.infer<typeof submarketSchema>;

/**
 * Lender and investor types carry descriptions only in Phase 0. Numeric loan
 * terms and return targets are added as data records when they are researched
 * (Phase 2 for the first bank loan, Phase 3 and 5 for the rest), so that no
 * realistic-looking placeholder number exists in the meantime.
 */
export const lenderTypeSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    typicalFit: z.string().min(1),
    character: z.string().min(1),
    firstCareerStage: z.number().int().min(1).max(4).nullable(),
    specSection: z.string().min(1),
  })
  .strict();
export const lenderTypeFileSchema = z.array(lenderTypeSchema);

export const investorTypeSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    firstCareerStage: z.number().int().min(1).max(4).nullable(),
    specSection: z.string().min(1),
  })
  .strict();
export const investorTypeFileSchema = z.array(investorTypeSchema);

/** A game-balance value. These are design choices, not market facts. */
export const tuningValueSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9]+(\.[a-zA-Z0-9-]+)+$/),
    value: z.union([z.number().finite(), z.string(), z.boolean()]),
    unit: z.string().min(1),
    description: z.string().min(1),
    /** Where the value was decided: a spec section or a DECISIONS.md entry. */
    decidedIn: z.string().min(1),
    /** The build phase in which the value first takes effect. */
    activeFromPhase: z.number().int().min(0).max(7),
  })
  .strict();
export const tuningFileSchema = z.array(tuningValueSchema);
export type TuningValue = z.infer<typeof tuningValueSchema>;
