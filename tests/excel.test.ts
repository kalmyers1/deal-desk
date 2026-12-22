/** Excel export and import, round-tripped through real .xlsx files. */
import readExcelFile from "read-excel-file/universal";
import writeExcelFile from "write-excel-file/universal";
import { describe, expect, it } from "vitest";
import { buildWorkbook, exportWorkbookBytes, importWorkbook, parseSubmissionRows, SUBMISSION_SHEET } from "../src/excel";
import { act, FIELDS, newSession, view } from "../src/game";
import { world } from "../src/game/rules";
import { baseSubmission, withCorrectResults } from "./helpers/play";

const reviewing = act(act(newSession("excel"), { type: "signConfidentiality" }), { type: "requestLoanQuote" });
const withQuote = act(reviewing, { type: "advance", to: "event" });

describe("export", () => {
  it("has the seven sheets the spec lists, in order", () => {
    expect(buildWorkbook(view(withQuote)).map((s) => s.sheet)).toEqual(["Read Me", "Property Facts", "Rent Roll", "T-12", "Market Research", "Loan Quotes", "Submission"]);
  });

  it("is a real .xlsx file that reads back with the rent roll and T-12 as received", async () => {
    const bytes = await exportWorkbookBytes(view(withQuote));
    const sheets = await readExcelFile(bytes);
    const roll = sheets.find((s) => s.sheet === "Rent Roll")!.data;
    expect(roll.some((row) => row.includes("Occupied") && row.includes(1250))).toBe(true);
    const t12 = sheets.find((s) => s.sheet === "T-12")!.data;
    const rent = t12.find((row) => row[0] === "Rent collected")!;
    expect(rent[13]).toBe(102_760);
    const loans = sheets.find((s) => s.sheet === "Loan Quotes")!.data;
    expect(loans.flat().join(" ")).toMatch(/LESSER/);
  });

  it("contains no model, no formulas, no hints and no pre-filled judgment", () => {
    const sheets = buildWorkbook(view(withQuote));
    const text = JSON.stringify(sheets);
    expect(text).not.toMatch(/"formula"/);
    const submission = sheets.find((s) => s.sheet === SUBMISSION_SHEET)!.data;
    for (const field of FIELDS) {
      const row = submission.find((r) => r[0] === field.key)!;
      const cell = row[2] as { value?: unknown };
      expect(cell.value === undefined || cell.value === "").toBe(true);
    }
  });

  it("holds nothing the player has not been told: no truth, and only documents he has received", () => {
    const { truth } = world("excel");
    const before = JSON.stringify(buildWorkbook(view(newSession("excel"))));
    expect(before).toMatch(/do not have the rent roll yet/);
    expect(before).not.toMatch(/Tanaka/);
    const after = JSON.stringify(buildWorkbook(view(withQuote)));
    for (const secret of [String(truth.sellerMinimum), String(Math.round(truth.fairValue))]) expect(after.includes(secret)).toBe(false);
    expect(after).not.toMatch(/lease audit|no rent received|replaced in 2019/i);
    expect(after).toMatch(/NOT YET APPROVED/);
  });

  it("states the units and conventions on the Read Me sheet", () => {
    const readMe = JSON.stringify(buildWorkbook(view(reviewing)).find((s) => s.sheet === "Read Me"));
    for (const phrase of ["per unit per MONTH", "12 months AFTER the sale", "30/360", "annualized", "25 basis points"]) expect(readMe).toContain(phrase);
  });
});

describe("import", () => {
  const filled = withCorrectResults(baseSubmission());

  it("round trip: a filled Submission sheet reads back to the same values, percentages included", async () => {
    const bytes = await exportWorkbookBytes(view(reviewing), filled);
    const result = await importWorkbook(bytes);
    expect(result.problems).toEqual([]);
    for (const field of FIELDS) {
      const expected = filled[field.key] ?? null;
      const actual = result.submission[field.key] ?? null;
      if (typeof expected === "number") expect(actual as number).toBeCloseTo(expected, 9);
      else expect(actual).toEqual(expected);
    }
    expect(result.submission["exitCapRate"]).toBeCloseTo(0.06, 12);
  });

  it("the imported file is accepted by the game and passes the model check", async () => {
    const result = await importWorkbook(await exportWorkbookBytes(view(reviewing), filled));
    const s = act(reviewing, { type: "submitUnderwriting", route: "excel", submission: result.submission });
    expect(view(s).underwriting[0]!.status).toBe("ok");
  });

  it("names the cell for each problem, and the cell is where the value really is", async () => {
    const bad = { ...filled, exitCapRate: 6, marketRent1BR: null };
    const bytes = await exportWorkbookBytes(view(reviewing), bad as never);
    const result = await importWorkbook(bytes);
    const sheet = (await readExcelFile(bytes)).find((s) => s.sheet === SUBMISSION_SHEET)!.data;
    const cap = result.problems.find((p) => p.key === "exitCapRate")!;
    expect(cap.cell).toMatch(/^Submission!C\d+$/);
    const rowNumber = Number(cap.cell!.split("C")[1]);
    expect(sheet[rowNumber - 1]![0]).toBe("exitCapRate");
    expect(sheet[rowNumber - 1]![2]).toBe(6);
    const rent = result.problems.find((p) => p.key === "marketRent1BR")!;
    expect(rent.message).toMatch(/^Missing.*formula/);
    expect(result.problems).toHaveLength(2);
  });

  it("reads by key, so inserted rows, moved rows and extra sheets do not break it", async () => {
    const rows = buildWorkbook(view(reviewing), filled).find((s) => s.sheet === SUBMISSION_SHEET)!.data;
    const shuffled = [["my own notes"], [], ...rows.slice(5).reverse(), ["another note", 1, 2, 3]];
    const bytes = await writeExcelFile([
      { sheet: "My model", data: [["NOI", 1], ["anything", 2]] },
      { sheet: "submission", data: shuffled },
    ]).toArrayBuffer();
    const result = await importWorkbook(bytes);
    expect(result.problems).toEqual([]);
    expect(result.submission["purchasePrice"]).toBe(1_100_000);
  });

  it("numbers typed as text are read as numbers; duplicate keys and missing keys are reported", () => {
    const rows = FIELDS.map((f) => [f.key, f.label, filled[f.key] ?? null]);
    const price = rows.findIndex((r) => r[0] === "purchasePrice");
    rows[price] = ["purchasePrice", "x", "$1,100,000"];
    const cap = rows.findIndex((r) => r[0] === "exitCapRate");
    rows[cap] = ["exitCapRate", "x", "6%"];
    const parsed = parseSubmissionRows(rows);
    expect(parsed.problems).toEqual([]);
    expect(parsed.submission["purchasePrice"]).toBe(1_100_000);
    expect(parsed.submission["exitCapRate"]).toBeCloseTo(0.06, 12);
    const duplicated = parseSubmissionRows([...rows, ["holdYears", "x", 3]]);
    expect(duplicated.problems[0]!.message).toMatch(/appears twice/);
    const missing = parseSubmissionRows(rows.filter((r) => r[0] !== "vacancyRate"));
    expect(missing.problems).toHaveLength(1);
    expect(missing.problems[0]!.message).toMatch(/No row with the key "vacancyRate"/);
  });

  it("a file that is not a workbook, or has no Submission sheet, gets a plain message", async () => {
    const notExcel = await importWorkbook(new TextEncoder().encode("hello").buffer as ArrayBuffer);
    expect(notExcel.problems[0]!.message).toMatch(/could not be read/);
    const noSheet = await importWorkbook(await writeExcelFile([{ sheet: "Other", data: [["a"]] }]).toArrayBuffer());
    expect(noSheet.problems[0]!.message).toMatch(/no sheet named "Submission".*Other/);
  });
});
