/**
 * Plays the whole Phase 2 deal in a real browser, by the Excel route:
 * the workbook is downloaded from the page, filled in outside the game,
 * re-saved by LibreOffice, and imported through the file picker.
 * The cash at the end must equal the scripted player's, to the dollar.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import readExcelFile from "read-excel-file/universal";
import { preview } from "vite";
import type { PreviewServer } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";
import writeExcelFile from "write-excel-file/universal";
import { view } from "../src/game";
import { usd } from "../src/ui/format";
import { ANSWER, baseSubmission, playToSale, withCorrectResults } from "../tests/helpers/play";

const SEED = "browser-playthrough";
const CHROME = "/usr/bin/google-chrome";
const SOFFICE = "/usr/bin/soffice";
const work = mkdtempSync(join(tmpdir(), "deal-desk-e2e-"));

let server: PreviewServer;
let browser: Browser;
let page: Page;
let url = "";
const pageErrors: string[] = [];

beforeAll(async () => {
  server = await preview({ preview: { port: 4317, strictPort: false }, logLevel: "silent" });
  url = server.resolvedUrls!.local[0]!;
  browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const context = await browser.newContext({ acceptDownloads: true });
  // The map's tiles are outside the test: block them so the test does not depend on the network.
  await context.route(/openfreemap\.org/, (route) => route.abort());
  page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(e.message));
});

afterAll(async () => {
  await browser?.close();
  await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
});

const button = (name: string) => page.getByRole("button", { name, exact: true });
const confirm = async (label: string, yes: string) => {
  await button(label).click();
  await button(yes).click();
};
const blockers = () => page.locator(".blockers li").count();
async function advanceUntilBlocked(control: string, limit: number) {
  for (let i = 0; i < limit && (await blockers()) === 0; i++) await button(control).click();
}

/** Fills column C of the Submission sheet by key, as a player would in a spreadsheet, and saves a new file. */
async function fillWorkbook(downloaded: string): Promise<string> {
  const bytes = readFileSync(downloaded);
  const sheets = await readExcelFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const values = withCorrectResults(baseSubmission()) as Record<string, number | string | null>;
  const out = sheets.map((s) => ({
    sheet: s.sheet,
    data: s.data.map((row) => {
      const key = row[0];
      if (s.sheet !== "Submission" || typeof key !== "string" || !(key in values)) return row;
      const next = [...row];
      next[2] = values[key] ?? null;
      return next;
    }),
  }));
  const filled = join(work, "filled.xlsx");
  writeFileSync(filled, Buffer.from(await writeExcelFile(out as never).toArrayBuffer()));
  return filled;
}

/** Opens and re-saves the file with LibreOffice, so the import is tested on a file a spreadsheet program wrote. */
function resaveWithLibreOffice(file: string): string {
  const outDir = join(work, "libreoffice");
  execFileSync(SOFFICE, ["--headless", `-env:UserInstallation=file://${join(work, "profile")}`, "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", outDir, file], { stdio: "ignore", timeout: 120_000 });
  const saved = join(outDir, "filled.xlsx");
  if (!existsSync(saved)) throw new Error("LibreOffice did not write the file");
  return saved;
}

it("a player can finish the deal by the Excel route, and the money matches the scripted game", async () => {
  await page.goto(url);
  await page.locator('input[name="seed"]').fill(SEED);
  await button("Start a new game").click();

  // The list works although the map tiles are blocked.
  await expect.poll(() => page.getByText("Marlowe Court Apartments").count()).toBeGreaterThan(0);
  await button("Deal Desk").click();
  await button("Tasks").click();
  await button("Sign").click();
  await button("Book a tour").click();
  await button("Call").click();
  await button("Request a quote").click();
  await button("Next event").click();
  await button("Next event").click();
  await button("Documents (6)").click().catch(() => undefined);
  await page.screenshot({ path: join(work, "documents.png"), fullPage: true });

  // The offering memorandum opens as its own document, with its pictures, and closes again.
  await page.getByRole("button", { name: /^Documents \(/ }).click();
  await page.locator(".doc-list button", { hasText: "offering memorandum" }).click();
  await button("Open the offering memorandum").click();
  const memorandum = page.getByRole("dialog");
  await expect.poll(() => memorandum.getByRole("heading", { name: "7. Year 1 pro forma" }).count()).toBe(1);
  await memorandum.getByRole("heading", { name: "Photographs" }).scrollIntoViewIfNeeded();
  await expect.poll(() => memorandum.locator(".om-photos img").evaluateAll((images) => images.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length)).toBe(4);
  await button("Close the memorandum").click();
  expect(await page.getByRole("dialog").count()).toBe(0);

  // Excel route: download, fill outside the game, re-save with LibreOffice, import.
  await button("Underwriting").click();
  const [download] = await Promise.all([page.waitForEvent("download"), button("Export workbook (.xlsx)").click()]);
  const downloaded = join(work, "export.xlsx");
  await download.saveAs(downloaded);
  const toImport = resaveWithLibreOffice(await fillWorkbook(downloaded));
  await page.getByLabel("Import your workbook").setInputFiles(toImport);
  await expect.poll(() => page.getByText("Investment committee").count()).toBeGreaterThan(0);
  expect(await page.locator(".problems li").count()).toBe(0);
  await page.screenshot({ path: join(work, "underwriting.png"), fullPage: true });

  for (let round = 0; round < 2; round++) {
    const boxes = page.locator(".committee textarea");
    const n = await boxes.count();
    if (n === 0) break;
    for (let i = 0; i < n; i++) await boxes.nth(i).fill(ANSWER);
    await button("Give your answers").click();
  }

  await button("Offer and contract").click();
  await page.locator('input[name="price"]').fill("1100000");
  await page.locator('input[name="earnestMoney"]').fill("33000");
  await confirm("Submit offer", "Yes: submit this offer");
  await expect.poll(() => page.getByText("Under contract").count()).toBeGreaterThan(0);

  await button("Tasks").click();
  for (let i = 0; i < 6; i++) await button("Order").first().click();
  await button("Loan").click();
  await page.locator('input[name="loanAmount"]').fill("560000");
  await confirm("Apply for the loan", "Yes: apply for the loan");
  await advanceUntilBlocked("Next event", 40);

  await button("Offer and contract").click();
  await page.locator('input[name="retradeAmount"]').fill("11950");
  const cites = page.locator('label.check:has-text("Cite:") input');
  expect(await cites.count()).toBe(2);
  for (let i = 0; i < 2; i++) await cites.nth(i).check();
  await button("Ask the seller").click();
  await page.screenshot({ path: join(work, "contract.png"), fullPage: true });
  await confirm("End due diligence and go ahead", "Yes: end due diligence and go ahead");
  await advanceUntilBlocked("Next event", 40);
  await confirm("Close the purchase", "Yes: close the purchase");
  await page.screenshot({ path: join(work, "closed.png"), fullPage: true });

  await button("Portfolio").click();
  for (let i = 0; i < 80 && !(await button("Sell the property").isEnabled().catch(() => false)); i++) await button("Next month").click();
  // The scripted player lists at month 34.
  for (let i = 0; i < 80 && !(await page.getByText("Months of operations so far").locator("xpath=following-sibling::td").innerText()).startsWith("34"); i++) await button("Next month").click();

  await page.screenshot({ path: join(work, "portfolio.png"), fullPage: true });

  // Autosave: reload the page and the game is where it was.
  const dateBefore = await page.getByTestId("date").innerText();
  await page.reload();
  await expect.poll(() => page.getByTestId("date").count()).toBe(1);
  expect(await page.getByTestId("date").innerText()).toBe(dateBefore);

  await button("Portfolio").click();
  await confirm("Sell the property", "Yes: sell the property");
  for (let i = 0; i < 6 && (await page.getByText("The post-mortem is in the Journal").count()) === 0; i++) await button("Next month").click();

  await button("Journal").click();
  await expect.poll(() => page.getByRole("heading", { name: "Post-mortem" }).count()).toBe(1);
  for (const part of ["1. Underwritten against actual", "2. What drove the result", "3. Clues", "4. Your reasons, as you wrote them", "5. One lesson"]) {
    expect(await page.getByText(part).count()).toBeGreaterThan(0);
  }
  expect(await page.getByText("Matches the engine").count()).toBeGreaterThan(0);

  const scripted = view(playToSale({ seed: SEED }));
  expect(scripted.outcome).not.toBeNull();
  expect(await page.getByTestId("cash").innerText()).toBe(usd(scripted.status.cash));
  expect(await page.getByTestId("date").innerText()).toBe(scripted.status.date);
  expect(pageErrors).toEqual([]);
  // The deal on one line: the chart ends on the same cash as the status bar.
  expect(await page.locator(".story-ends strong").last().innerText()).toBe(await page.getByTestId("cash").innerText());
  await page.screenshot({ path: join(work, "post-mortem.png"), fullPage: true });
  // The replay on the map: step back to the listing, see it labeled, and come back to the end.
  await page.getByRole("navigation").getByRole("button", { name: "Neighborhood" }).click();
  const replay = page.getByRole("slider", { name: /Step through the deal/ });
  await replay.waitFor({ timeout: 30000 });
  expect(await page.getByTestId("replay-label").innerText()).toBe("Sold");
  await replay.fill("0");
  expect(await page.getByTestId("replay-label").innerText()).toBe("Listed");
  await replay.fill("12");
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(work, "replay.png"), fullPage: true });
  await page.getByRole("button", { name: "Back to today" }).click();
  expect(await page.getByTestId("replay-label").innerText()).toBe("Sold");
  expect(pageErrors).toEqual([]);
  console.log(`Screenshots and files: ${work}`);
});
