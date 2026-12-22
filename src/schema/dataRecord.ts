/**
 * The shape every market number, tax rate, loan term and zoning rule must
 * have (SPEC section 15). Numbers like these live in /data, never in code.
 *
 * Three fields were added to the spec's format (see DECISIONS.md, D-012):
 *   retrievedOn  when the source was looked at, as distinct from the period it describes
 *   definition   exactly what is measured, e.g. "vacancy" against "availability"
 *   low / high   the range, for values that are assumptions
 * `id` and `measure` were also added so that a record can be found and named.
 */
import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const UNITS = [
  "percent",
  "USD",
  "USD/unit",
  "USD/SF/month",
  "USD/SF/year",
  "USD/month",
  "USD/unit/year",
  "ratio",
  "years",
  "days",
  "ft",
  "acres",
  "count",
] as const;

export const ASSET_TYPES = ["multifamily", "industrial", "retail", "office", "all"] as const;

export const dataRecordSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(\.[a-z0-9-]+)+$/, "Use dotted lower-case ids, e.g. slc.industrial.vacancy"),
    measure: z.string().min(1),
    value: z.number().finite(),
    unit: z.enum(UNITS),
    /** Exactly what is measured, including the lease basis for rents. */
    definition: z.string().min(1),
    geography: z.string().min(1),
    assetType: z.enum(ASSET_TYPES),
    /** The period the value describes, in the source's own words, e.g. "Q3 2026". */
    asOf: z.string().min(1),
    /** Last day of that period, only where the source makes it unambiguous. */
    asOfPeriodEnd: isoDate.nullable(),
    /** The day someone last looked at the source. Null for pure game assumptions. */
    retrievedOn: isoDate.nullable(),
    sourceName: z.string().min(1).nullable(),
    sourceUrl: z.url().nullable(),
    status: z.enum(["verified", "reported", "assumed"]),
    low: z.number().finite().nullable(),
    high: z.number().finite().nullable(),
    notes: z.string(),
    /**
     * Whether the owner of the project has approved the figure for use in the game
     * (gate set 2026-12-22). Screens must label anything not yet approved.
     */
    approval: z.enum(["approved", "not-yet-approved"]),
  })
  .strict()
  .superRefine((record, ctx) => {
    // "Never invent a source": anything claimed to come from a source must name it.
    if (record.status !== "assumed") {
      for (const field of ["sourceName", "sourceUrl", "retrievedOn"] as const) {
        if (record[field] === null) {
          ctx.addIssue({ code: "custom", path: [field], message: `Required when status is "${record.status}"` });
        }
      }
    }
    if ((record.low === null) !== (record.high === null)) {
      ctx.addIssue({ code: "custom", path: ["low"], message: "Give both low and high, or neither" });
    }
    if (record.low !== null && record.high !== null && !(record.low <= record.value && record.value <= record.high)) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "Value must sit within low and high" });
    }
  });

export type DataRecord = z.infer<typeof dataRecordSchema>;
export const dataRecordFileSchema = z.array(dataRecordSchema);
