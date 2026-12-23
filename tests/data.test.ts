/** Every data file must match its schema, and nothing may claim a source it does not name. */
import { describe, expect, it } from "vitest";
import {
  dataRecordFileSchema,
  dataRecordSchema,
  investorTypeFileSchema,
  lenderTypeFileSchema,
  submarketFileSchema,
  tuningFileSchema,
} from "../src/schema";
import benchmarks from "../data/cities/slc/benchmarks.json";
import submarkets from "../data/cities/slc/submarkets.json";
import taxes from "../data/cities/slc/taxes.json";
import zoning from "../data/cities/slc/zoning.json";
import investorTypes from "../data/finance/investor-types.json";
import lenderTypes from "../data/finance/lender-types.json";
import tuning from "../data/tuning/tuning.json";
import { allRecords } from "../src/schema/figures";

const recordFiles = { benchmarks, zoning, taxes };

describe("data files", () => {
  for (const [name, file] of Object.entries(recordFiles)) {
    it(`${name}.json matches the data record format`, () => {
      const result = dataRecordFileSchema.safeParse(file);
      expect(result.success ? [] : result.error.issues).toEqual([]);
    });
  }

  it("the other files match their formats", () => {
    expect(submarketFileSchema.safeParse(submarkets).success).toBe(true);
    expect(lenderTypeFileSchema.safeParse(lenderTypes).success).toBe(true);
    expect(investorTypeFileSchema.safeParse(investorTypes).success).toBe(true);
    const result = tuningFileSchema.safeParse(tuning);
    expect(result.success ? [] : result.error.issues).toEqual([]);
  });

  it("ids are unique across all data records and within each other file", () => {
    const ids = Object.values(recordFiles).flatMap((file) => file.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const file of [submarkets, lenderTypes, investorTypes, tuning]) {
      const fileIds = file.map((r) => r.id);
      expect(new Set(fileIds).size).toBe(fileIds.length);
    }
  });

  it("holds the spec's 13 benchmarks, all still 'reported'", () => {
    expect(benchmarks).toHaveLength(13);
    expect(benchmarks.every((r) => r.status === "reported")).toBe(true);
  });

  it("nothing is marked verified yet (no value has been checked against a primary source)", () => {
    const all = Object.values(recordFiles).flat();
    expect(all.filter((r) => r.status === "verified")).toEqual([]);
  });

  it("keeps the unit distinction the spec warns about: industrial monthly, office and retail yearly", () => {
    const unitOf = (id: string) => benchmarks.find((r) => r.id === id)?.unit;
    expect(unitOf("slc.industrial.asking-rent")).toBe("USD/SF/month");
    expect(unitOf("slc.office.asking-rent")).toBe("USD/SF/year");
    expect(unitOf("slc.retail.asking-rent")).toBe("USD/SF/year");
  });

  it("limits development to Salt Lake City proper", () => {
    expect(submarkets).toHaveLength(10);
    for (const s of submarkets) expect(s.developmentAllowed).toBe(s.jurisdiction === "Salt Lake City");
  });

  it("the deal mix adds to 100%", () => {
    const share = (id: string) => Number(tuning.find((t) => t.id === id)?.value);
    expect(share("dealMix.worksAtAsking") + share("dealMix.worksWithChanges") + share("dealMix.pass")).toBeCloseTo(1, 10);
  });
});

describe("the data record format itself", () => {
  const good = benchmarks[0]!;

  it("refuses a sourced value with no source", () => {
    expect(dataRecordSchema.safeParse({ ...good, sourceUrl: null }).success).toBe(false);
    expect(dataRecordSchema.safeParse({ ...good, sourceName: null }).success).toBe(false);
    expect(dataRecordSchema.safeParse({ ...good, retrievedOn: null }).success).toBe(false);
  });

  it("accepts an assumption with a range and no source", () => {
    const assumed = { ...good, status: "assumed", sourceName: null, sourceUrl: null, retrievedOn: null, low: 5, high: 9 };
    expect(dataRecordSchema.safeParse(assumed).success).toBe(true);
  });

  it("refuses a value outside its own range, half a range, unknown units and unknown fields", () => {
    expect(dataRecordSchema.safeParse({ ...good, low: 8, high: 9 }).success).toBe(false);
    expect(dataRecordSchema.safeParse({ ...good, low: 5 }).success).toBe(false);
    expect(dataRecordSchema.safeParse({ ...good, unit: "USD/SF" }).success).toBe(false);
    expect(dataRecordSchema.safeParse({ ...good, grade: "A" }).success).toBe(false);
    expect(dataRecordSchema.safeParse({ ...good, definition: "" }).success).toBe(false);
  });

  it("every record the game uses matches the format and has a unique id", () => {
    const records = allRecords().flatMap((g) => g.records);
    expect(records.length).toBeGreaterThan(40);
    for (const r of records) {
      const result = dataRecordSchema.safeParse(r);
      expect(result.success ? [] : result.error.issues).toEqual([]);
    }
    expect(new Set(records.map((r) => r.id)).size).toBe(records.length);
  });

  it("only what Kal approved on December 22, 2026 is approved: the sourced bank loan and small apartment figures", () => {
    const groups = allRecords();
    const approvedGroups = ["Bank loan terms", "Small apartment buildings"];
    for (const g of groups) {
      for (const r of g.records) {
        const shouldBe = approvedGroups.includes(g.group) && r.status !== "assumed";
        expect(r.approval === "approved", r.id).toBe(shouldBe);
      }
    }
    expect(groups.flatMap((g) => g.records).filter((r) => r.approval === "approved")).toHaveLength(21);
  });

  it("a record without a source is marked assumed, and an assumed record claims no source", () => {
    for (const r of allRecords().flatMap((g) => g.records)) {
      if (!r.sourceUrl) expect(r.status, r.id).toBe("assumed");
      if (r.status === "assumed") expect(r.sourceUrl ?? null, r.id).toBeNull();
    }
  });
});
