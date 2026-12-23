/**
 * Excel export and import (SPEC section 10).
 *
 * EXPORT builds a workbook from the player's VIEW only: documents he has
 * received and facts he has been told. This layer cannot import the
 * simulation, so the truth cannot leak into a spreadsheet. The workbook
 * contains no finished model, no formulas and no hints: building the model
 * is the exercise.
 *
 * IMPORT reads only the Submission sheet, and reads it by the key in column
 * A, not by fixed addresses, so inserted rows do not break it. It returns
 * values and the cell each came from. It never runs macros: the file is
 * parsed as data and nothing in it is executed.
 *
 * Libraries: write-excel-file and read-excel-file (MIT). See DECISIONS D-019
 * for why these replaced ExcelJS and SheetJS.
 */
import readExcelFile from "read-excel-file/universal";
import writeExcelFile from "write-excel-file/universal";
import type { Row } from "write-excel-file/universal";
import { FIELD_BY_KEY, FIELDS, validateSubmission } from "../game";
import type { FieldProblem, GameView, Submission, SubmissionField, SubmissionValue } from "../game";
import type { DocTable, GameDocument } from "../schema/documents";
import { allRecords } from "../schema/figures";

export interface WorkbookSheet {
  readonly sheet: string;
  readonly data: Row[];
  readonly columns: { width: number }[];
  readonly stickyRowsCount?: number;
}

const bold = (value: string) => ({ value, fontWeight: "bold" as const });
const heading = (value: string) => ({ value, fontWeight: "bold" as const, fontSize: 14 });

function tableRows(table: DocTable): Row[] {
  return [table.columns.map(bold), ...table.rows.map((row) => row.map((cell) => (typeof cell === "number" ? { value: cell, type: Number, format: Number.isInteger(cell) ? "#,##0" : "#,##0.00" } : cell)))];
}

function documentRows(document: GameDocument | undefined, missing: string): Row[] {
  if (!document) return [[missing]];
  const rows: Row[] = [[heading(document.title)], [`From: ${document.from}`], []];
  for (const section of document.sections) {
    rows.push([bold(section.heading)]);
    for (const paragraph of section.paragraphs) rows.push([paragraph]);
    if (section.table) rows.push([], ...tableRows(section.table));
    rows.push([]);
  }
  return rows;
}

const UNIT_TEXT: Record<SubmissionField["unit"], string> = {
  USD: "dollars",
  "USD/month": "dollars per unit per MONTH",
  "USD/year": "dollars per YEAR, whole building",
  "USD/unit/month": "dollars per unit per month",
  "USD/unit/year": "dollars per unit per year",
  percent: "percent (cell is formatted as %: type 6 for 6%)",
  years: "years",
  months: "months",
  x: "multiple, e.g. 1.25",
  text: "text",
  choice: "choice",
};

export const SUBMISSION_SHEET = "Submission";
const VALUE_COLUMN = 2; // column C
const VALUE_LETTER = "C";

function inputCell(field: SubmissionField, value: SubmissionValue | undefined) {
  const style = { backgroundColor: "#FFF8DC", borderStyle: "thin" as const, borderColor: "#999999" };
  if (field.unit === "text" || field.unit === "choice") return { ...style, type: String, value: typeof value === "string" ? value : "", wrap: true };
  const format = field.unit === "percent" ? "0.00%" : field.unit === "x" ? "0.00" : field.unit === "years" || field.unit === "months" ? "0" : "#,##0.00";
  return typeof value === "number" ? { ...style, type: Number, format, value } : { ...style, type: Number, format };
}

function submissionRows(prefill: Submission): Row[] {
  const rows: Row[] = [
    [heading("Submission")],
    ["Fill in every yellow cell in column C. The game reads column C of each row by the key in column A, so you may add rows and columns, but do not change column A."],
    ["Your assumptions go here, and under \"Your results\" the answers from YOUR model. The game reruns your assumptions through its engine and compares. Nothing here is pre-filled: every number is your judgment."],
    [],
    ["Key (do not change)", "Input", "Your value", "Unit", "Notes"].map(bold),
  ];
  let group = "";
  for (const field of FIELDS) {
    if (field.group !== group) {
      group = field.group;
      rows.push([], [null, bold(group)]);
    }
    const unit = field.unit === "choice" ? `one of: ${field.choices!.join(", ")}` : UNIT_TEXT[field.unit];
    rows.push([field.key, field.label, inputCell(field, prefill[field.key]), unit, `${field.required ? "" : "Optional. "}${field.help}`]);
  }
  return rows;
}

const SUBJECT_LABELS: Record<string, string> = {
  "facts.name": "Property name",
  "facts.units": "Number of units",
  "facts.yearBuilt": "Year built",
  "facts.askingPrice": "Asking price",
  "facts.buildingSf": "Rentable area",
  "facts.landSf": "Lot size",
  "rentroll.monthlyRentTotal": "Rent roll total",
  "rentroll.unitsOccupied": "Units shown as occupied on the rent roll",
  "rentroll.count.1BR": "One-bedroom units",
  "rentroll.count.2BR": "Two-bedroom units",
  "rentroll.averageSf.1BR": "Average size, one-bedroom",
  "rentroll.averageSf.2BR": "Average size, two-bedroom",
  "taxbill.assessedValue": "Assessor's market value, 2026 notice",
  "taxbill.amount": "Property tax, 2026 notice",
  "taxbill.effectiveRate": "Tax as a share of the assessor's market value",
  "om.proFormaNoi": "Broker's pro forma NOI, year 1",
  "om.proFormaVacancy": "Broker's pro forma vacancy",
  "om.marketRent1BR": "Broker's market rent, one-bedroom",
  "om.marketRent2BR": "Broker's market rent, two-bedroom",
  "t12.noi": "NOI, trailing 12 months, as stated",
  "insurance.quoteYearOne": "Insurance quote, first year",
  "condition.roofRemainingLifeYears": "Roof: remaining life per engineer",
  "condition.immediateRepairs": "Engineer's expected costs, next five years",
  "leaseAudit.unitsPaying": "Units paying, per lease audit",
  "leaseAudit.unpaidBalance": "Unpaid rent balance, per lease audit",
};

/** The seven sheets of the export, as data. */
export function buildWorkbook(view: GameView, prefill: Submission = {}): WorkbookSheet[] {
  const docs = new Map(view.documents.map((d) => [d.document.id, d.document]));
  const widths = (...w: number[]) => w.map((width) => ({ width }));

  const readMe: Row[] = [
    [heading(`Deal Desk: ${view.listing.name}`)],
    [`Exported on game date ${view.status.date}. Game seed: ${view.seed}.`],
    [],
    [bold("What this workbook is")],
    ["Everything you have been given about this property, as you received it, and a Submission sheet for your assumptions and results."],
    ["It contains no model and no hints. Build your own model on new sheets in this file or in another one."],
    [],
    [bold("How to use it")],
    ["1. Read Property Facts, Rent Roll, T-12, Market Research and Loan Quotes. They can disagree with each other. Decide which to believe."],
    ["2. Build your model: income, expenses, NOI, debt service, sale, cash flows and returns."],
    ["3. Fill in the yellow cells on the Submission sheet, save as .xlsx, and import the file in the game."],
    ["4. The game reruns your assumptions through its own engine and tells you where your results differ. It checks your arithmetic, not your judgment."],
    ["If a yellow cell holds a formula, save the file from Excel, Google Sheets, LibreOffice or Numbers before importing, so the calculated result is stored in the file."],
    [],
    [bold("Units and conventions")],
    ["Rents are dollars per unit per MONTH. Expenses are dollars per YEAR for the whole building unless a row says per unit."],
    ["Percentages are stored as fractions: 6% is 0.06. The yellow percentage cells are formatted as %, so typing 6 gives 6%."],
    ["NOI excludes debt service, reserves and capital spending. Reserves and one-time capital sit below NOI."],
    ["Loss to lease, vacancy, credit loss and concessions are each a share of gross potential rent (every unit at market rent)."],
    ["The management fee is a share of effective gross income (rent after those deductions, plus other income)."],
    ["Exit value = NOI for the 12 months AFTER the sale, divided by the exit cap rate. So a 5-year hold needs 6 years of NOI."],
    ["Loan payments are monthly, level, on a 30/360 basis. Yearly debt service is twelve monthly payments."],
    ["Timing: \"annual\" means each year's cash arrives at the end of that year and the IRR is solved on yearly flows. \"monthly\" means cash arrives monthly and the monthly IRR is annualized as (1 + monthly)^12 - 1. The same deal shows a higher IRR on monthly timing. State which you used."],
    ["Equity multiple = all cash received / all cash paid in. Year 1 DSCR = year 1 NOI BEFORE reserves / year 1 debt service. A lender tests NOI after reserves; the game shows both."],
    ["Tolerances when your results are compared: 25 basis points on IRR, 0.02x on multiples and DSCR, 1% on NOI and sale price."],
    [],
    [bold("Fiction notice")],
    ["This is a game. The property, people and companies are fictional. Market figures come from the game's Data Sources screen and are marked there with their source, date and status."],
  ];

  const facts: Row[] = [[heading("Property Facts")], ["Only facts stated in documents you hold, with who said so. A fact is a claim by its source, not a guarantee."], [], ["Fact", "Value", "Unit", "Source", "Document", "Received"].map(bold)];
  for (const claim of view.facts) {
    const label = SUBJECT_LABELS[claim.subject];
    if (!label) continue;
    facts.push([label, typeof claim.value === "boolean" ? (claim.value ? "Yes" : "No") : claim.value, claim.unit, claim.sourceName, claim.documentId ? (docs.get(claim.documentId)?.title ?? claim.documentId) : null, claim.learnedOn]);
  }

  const research: Row[] = [
    [heading("Market Research")],
    ["Only what you have obtained. In this phase that is what the broker and the county have told you, plus the public benchmarks on the game's Data Sources screen."],
    [],
    [bold("From your documents")],
    ["Item", "Value", "Unit", "Source"].map(bold),
    ...view.facts.filter((c) => c.subject.startsWith("om.market") || c.subject === "om.proFormaVacancy").map((c) => [SUBJECT_LABELS[c.subject] ?? c.subject, c.value as number, c.unit, c.sourceName]),
    [],
    [bold("Public benchmarks (Data Sources screen)")],
    ["Measure", "Value", "Low", "High", "Unit", "As of", "Source", "Status", "Approved for the game?"].map(bold),
    ...allRecords()
      .filter((g) => g.group === "Small apartment buildings" || g.group === "Market benchmarks")
      .flatMap((g) => g.records)
      .filter((r) => r.assetType === "multifamily")
      .map((r) => [r.measure, r.value, r.low, r.high, r.unit, r.asOf, r.sourceName ?? "No source: assumed", r.status, r.approval === "approved" ? "Yes" : "NOT YET APPROVED"]),
  ];

  const loanDocs = ["loan-quote", "loan-commitment"].map((id) => docs.get(id)).filter((d): d is GameDocument => d !== undefined);
  const loans: Row[] = loanDocs.length ? loanDocs.flatMap((d) => [...documentRows(d, ""), []]) : [[heading("Loan Quotes")], ["You have not asked a lender for a quote yet."]];

  return [
    { sheet: "Read Me", data: readMe, columns: widths(140) },
    { sheet: "Property Facts", data: facts, columns: widths(44, 18, 22, 44, 44, 14) },
    { sheet: "Rent Roll", data: documentRows(docs.get("rent-roll"), "You do not have the rent roll yet. Sign the confidentiality agreement."), columns: widths(12, 12, 10, 22, 14, 14, 14, 14, 20) },
    { sheet: "T-12", data: documentRows(docs.get("t12"), "You do not have the trailing 12 months yet. Sign the confidentiality agreement."), columns: widths(28, ...new Array<number>(13).fill(12)) },
    { sheet: "Market Research", data: research, columns: widths(44, 12, 10, 10, 16, 16, 44, 12, 22) },
    { sheet: "Loan Quotes", data: loans, columns: widths(44, 16, 70) },
    { sheet: SUBMISSION_SHEET, data: submissionRows(prefill), columns: widths(26, 46, 18, 46, 90), stickyRowsCount: 5 },
  ];
}

/** The workbook as a file, for download. */
export async function exportWorkbook(view: GameView, prefill: Submission = {}): Promise<Blob> {
  return writeExcelFile(buildWorkbook(view, prefill) as never, { fontFamily: "Calibri", fontSize: 11 }).toBlob();
}

export async function exportWorkbookBytes(view: GameView, prefill: Submission = {}): Promise<ArrayBuffer> {
  return writeExcelFile(buildWorkbook(view, prefill) as never, { fontFamily: "Calibri", fontSize: 11 }).toArrayBuffer();
}

export interface ImportResult {
  readonly submission: Submission;
  /** Field key to the cell it was read from, e.g. "Submission!C12". */
  readonly cells: Readonly<Record<string, string>>;
  readonly problems: readonly FieldProblem[];
}

type CellValue = string | number | boolean | Date | null | undefined;

/** Reads the rows of a Submission sheet. Pure: no file access. */
export function parseSubmissionRows(rows: readonly (readonly CellValue[])[]): ImportResult {
  const submission: Record<string, SubmissionValue> = {};
  const cells: Record<string, string> = {};
  const problems: FieldProblem[] = [];
  rows.forEach((row, index) => {
    const key = typeof row[0] === "string" ? row[0].trim() : "";
    const field = FIELD_BY_KEY.get(key);
    if (!field) return;
    const cell = `${SUBMISSION_SHEET}!${VALUE_LETTER}${index + 1}`;
    if (cells[key]) {
      problems.push({ key, label: field.label, cell, message: `The key "${key}" appears twice, here and in ${cells[key]}. Keep one.` });
      return;
    }
    cells[key] = cell;
    const raw = row[VALUE_COLUMN];
    if (raw === null || raw === undefined || raw === "") submission[key] = null;
    else if (typeof raw === "number") submission[key] = raw;
    else if (typeof raw === "string") {
      const text = raw.trim();
      // A number typed as text ("1,250" or "6%") is read as a number, with the percent sign honoured.
      const numeric = field.unit !== "text" && field.unit !== "choice" && /^[-+]?[$]?[\d,]*\.?\d+%?$/.test(text);
      if (numeric) {
        const value = Number(text.replace(/[$,%]/g, ""));
        submission[key] = text.endsWith("%") ? value / 100 : value;
      } else submission[key] = field.unit === "choice" ? text.toLowerCase() : text;
    } else submission[key] = String(raw);
  });
  for (const field of FIELDS) {
    if (!(field.key in cells) && field.required) {
      problems.push({ key: field.key, label: field.label, cell: null, message: `No row with the key "${field.key}" in column A of the Submission sheet. Column A must be left as exported.` });
    }
  }
  const present = Object.fromEntries(FIELDS.filter((f) => f.key in cells).map((f) => [f.key, submission[f.key] ?? null]));
  const found = validateSubmission({ ...Object.fromEntries(FIELDS.filter((f) => !(f.key in cells) && f.required).map((f) => [f.key, 0])), ...present }, cells)
    .filter((p) => p.key in cells || p.key === "loanAmount")
    .map((p) => (p.message.startsWith("Missing") ? { ...p, message: `${p.message} If the cell holds a formula, save the file from your spreadsheet program so the result is stored.` } : p));
  return { submission, cells, problems: [...problems, ...found] };
}

/** Reads an .xlsx file. Only the Submission sheet is used. */
export async function importWorkbook(input: Blob | ArrayBuffer): Promise<ImportResult> {
  let sheets: { sheet: string; data: CellValue[][] }[];
  try {
    sheets = (await readExcelFile(input)) as { sheet: string; data: CellValue[][] }[];
  } catch {
    return { submission: {}, cells: {}, problems: [{ key: "file", label: "File", cell: null, message: "This file could not be read as an .xlsx workbook. Save it as \"Excel Workbook (.xlsx)\" and try again." }] };
  }
  const sheet = sheets.find((s) => s.sheet.trim().toLowerCase() === SUBMISSION_SHEET.toLowerCase());
  if (!sheet) {
    return { submission: {}, cells: {}, problems: [{ key: "file", label: "File", cell: null, message: `The workbook has no sheet named "${SUBMISSION_SHEET}". Its sheets are: ${sheets.map((s) => s.sheet).join(", ")}.` }] };
  }
  return parseSubmissionRows(sheet.data);
}
