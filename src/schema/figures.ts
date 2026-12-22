/**
 * One place to look up a market figure or a tuning value by id.
 *
 * Code never holds a market number: it asks for the record, so swapping a
 * figure means editing one line of a data file. Every record carries its
 * source, date, status and whether the owner has approved it; screens must
 * show "not yet approved" next to any figure that is not.
 */
import benchmarks from "../../data/cities/slc/benchmarks.json";
import smallMultifamily from "../../data/cities/slc/small-multifamily.json";
import taxes from "../../data/cities/slc/taxes.json";
import zoning from "../../data/cities/slc/zoning.json";
import dueDiligence from "../../data/finance/due-diligence.json";
import bankLoan from "../../data/finance/small-bank-loan.json";
import tuningFile from "../../data/tuning/tuning.json";
import { dataRecordFileSchema } from "./dataRecord";
import type { DataRecord } from "./dataRecord";
import { tuningFileSchema } from "./files";

export const RECORD_FILES = {
  "Bank loan terms": bankLoan,
  "Small apartment buildings": smallMultifamily,
  "Due diligence costs": dueDiligence,
  "Market benchmarks": benchmarks,
  "Property tax": taxes,
  Zoning: zoning,
} as const;

let cache: Map<string, DataRecord> | null = null;

export function allRecords(): { group: string; records: DataRecord[] }[] {
  return Object.entries(RECORD_FILES).map(([group, file]) => ({ group, records: dataRecordFileSchema.parse(file) }));
}

function records(): Map<string, DataRecord> {
  if (!cache) {
    cache = new Map();
    for (const { records: list } of allRecords()) for (const record of list) cache.set(record.id, record);
  }
  return cache;
}

export function figure(id: string): DataRecord {
  const record = records().get(id);
  if (!record) throw new Error(`No data record with id "${id}"`);
  return record;
}

/** The value as a plain number. Percent records are returned as a fraction: 7.25 percent comes back as 0.0725. */
export function figureValue(id: string): number {
  const record = figure(id);
  return record.unit === "percent" ? record.value / 100 : record.value;
}

let tuningCache: Map<string, number | string | boolean> | null = null;

export function tuning(id: string): number | string | boolean {
  if (!tuningCache) tuningCache = new Map(tuningFileSchema.parse(tuningFile).map((t) => [t.id, t.value]));
  const value = tuningCache.get(id);
  if (value === undefined) throw new Error(`No tuning value with id "${id}"`);
  return value;
}

export function tuningNumber(id: string): number {
  const value = tuning(id);
  if (typeof value !== "number") throw new Error(`Tuning value "${id}" is not a number`);
  return value;
}
