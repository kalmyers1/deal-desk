/**
 * Phase 1 test page: type in inputs, read the engine's answer, compare with
 * Excel. Every number shown comes from src/engine. Nothing is calculated here.
 * Defaults are the golden test inputs from SPEC section 17, so each
 * calculator opens on a figure that can be checked against the spec.
 */
import { useState } from "react";
import {
  annualizeRate,
  balanceAfterPayments,
  baseYearRecovery,
  buildLoanSchedule,
  capRate,
  constructionInterest,
  growingMonthlyNoi,
  irr,
  levelPayment,
  naturalBreakpoint,
  netEffectiveRent,
  percentageRent,
  projectDeal,
  propertyTax,
  refinanceGap,
  residualLandValue,
  runWaterfall,
  sizeLoan,
  taxConsistentPrice,
  valueAtCap,
} from "../engine";
import type { Timing } from "../engine";
import { goldenCases } from "../engine/selfcheck/goldenCases";
import { newCases } from "../engine/selfcheck/newCases";
import { formatValue, runCases } from "../engine/selfcheck/types";
import type { CheckCase } from "../engine/selfcheck/types";
import { irrText, multiple, percent, usd } from "./format";

type Row = readonly [label: string, value: string];
interface Field {
  readonly key: string;
  readonly label: string;
  readonly initial: string;
}

function Calculator(props: { title: string; note?: string; fields: readonly Field[]; compute: (get: (key: string) => number, text: (key: string) => string) => Row[] }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(props.fields.map((f) => [f.key, f.initial])));
  let rows: Row[] = [];
  let error: string | null = null;
  try {
    rows = props.compute(
      (key) => {
        const n = Number((values[key] ?? "").replace(/[$,\s]/g, ""));
        if (!Number.isFinite(n)) throw new Error(`"${props.fields.find((f) => f.key === key)?.label}" is not a number`);
        return n;
      },
      (key) => values[key] ?? "",
    );
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return (
    <section className="calc">
      <h3>{props.title}</h3>
      {props.note && <p className="note">{props.note}</p>}
      <div className="calc-grid">
        <div className="fields">
          {props.fields.map((field) => (
            <label key={field.key}>
              <span>{field.label}</span>
              <input value={values[field.key] ?? ""} onChange={(e) => setValues({ ...values, [field.key]: e.target.value })} inputMode="decimal" />
            </label>
          ))}
        </div>
        <div className="results" aria-live="polite">
          {error ? (
            <p className="error">{error}</p>
          ) : (
            <table>
              <tbody>
                {rows.map(([label, value]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td className="num">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}

function SelfCheck(props: { title: string; note: string; cases: readonly CheckCase[] }) {
  const results = runCases(props.cases);
  const failed = results.filter((r) => !r.pass).length;
  return (
    <section>
      <h3>{props.title}</h3>
      <p className="note">
        {props.note} {results.length - failed} of {results.length} values match{failed > 0 ? `, ${failed} do not` : ""}. Computed in this browser just now.
      </p>
      <table className="checks">
        <thead>
          <tr>
            <th scope="col">Test</th>
            <th scope="col">Value</th>
            <th scope="col" className="num">Expected</th>
            <th scope="col" className="num">Engine</th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={`${r.caseId}-${r.label}`}>
              <th scope="row">{r.caseId}</th>
              <td>{r.label}</td>
              <td className="num">{formatValue(r.expected, r.format)}</td>
              <td className="num">{r.error ?? formatValue(r.actual, r.format)}</td>
              <td className={r.pass ? "pass" : "fail"}>{r.pass ? "Match" : "DOES NOT MATCH"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const pctIn = (value: number) => value / 100;

export function TestPage() {
  return (
    <div className="testpage">
      <p>
        Enter inputs, read the engine's answer, and compare with your own Excel. Rates are entered as percentages (6 means 6%). Every IRR is labelled with its timing.
      </p>

      <h2>Calculators</h2>

      <Calculator
        title="Loan payment and balance"
        fields={[
          { key: "p", label: "Loan amount", initial: "10,000,000" },
          { key: "r", label: "Rate %", initial: "6" },
          { key: "n", label: "Amortization, months (0 = interest-only)", initial: "360" },
          { key: "io", label: "Interest-only months", initial: "0" },
          { key: "k", label: "Balance after month", initial: "60" },
        ]}
        compute={(get) => {
          const schedule = buildLoanSchedule({ principal: get("p"), annualRate: pctIn(get("r")), amortizationMonths: get("n"), termMonths: Math.max(1, get("k")), interestOnlyMonths: get("io"), dayCount: "30/360", startDate: null });
          const last = schedule.periods[schedule.periods.length - 1]!;
          return [
            ["Level payment (30/360)", get("n") > 0 ? usd(levelPayment(get("p"), pctIn(get("r")), get("n")), 2) : "Interest-only"],
            ["First payment", usd(schedule.periods[0]!.payment, 2)],
            [`Payment in month ${last.month}`, usd(last.payment, 2)],
            [`Balance after month ${last.month}`, usd(schedule.balloon, 2)],
            ["Interest paid to that month", usd(schedule.totalInterest, 2)],
            ["Closed-form check (no interest-only)", get("n") > 0 ? usd(balanceAfterPayments(get("p"), pctIn(get("r")), get("n"), get("k")), 2) : "n/a"],
          ];
        }}
      />

      <Calculator
        title="Loan sizing and refinance gap"
        note="The largest loan is the lowest of three limits, on the lender's NOI and value."
        fields={[
          { key: "noi", label: "Lender NOI", initial: "1,000,000" },
          { key: "cap", label: "Lender cap rate %", initial: "6" },
          { key: "ltv", label: "Maximum LTV %", initial: "65" },
          { key: "dscr", label: "Minimum DSCR", initial: "1.25" },
          { key: "rate", label: "Sizing rate %", initial: "6.25" },
          { key: "n", label: "Amortization, months", initial: "360" },
          { key: "dy", label: "Minimum debt yield %", initial: "9" },
          { key: "bal", label: "Maturing balance (optional)", initial: "0" },
        ]}
        compute={(get) => {
          const value = valueAtCap(get("noi"), pctIn(get("cap")));
          const s = sizeLoan({ lenderNoi: get("noi"), value, maxLtv: pctIn(get("ltv")), minDscr: get("dscr"), sizingRate: pctIn(get("rate")), amortizationMonths: get("n"), minDebtYield: pctIn(get("dy")) });
          return [
            ["Value", usd(value)],
            ["LTV limit", usd(s.ltvLimit)],
            ["DSCR limit", usd(s.dscrLimit)],
            ["Debt yield limit", usd(s.debtYieldLimit)],
            ["Maximum loan", usd(s.maxLoan)],
            ["Binding test", s.binding],
            ["Refinance gap before costs", usd(refinanceGap(get("bal"), s.maxLoan))],
          ];
        }}
      />

      <Calculator
        title="Property returns"
        note="Year 1 NOI grows once a year. Sale at the end of the hold on the following year's NOI. Set the loan to 0 for unlevered only. Timing: type annual or monthly."
        fields={[
          { key: "price", label: "Purchase price", initial: "10,000,000" },
          { key: "closing", label: "Closing costs", initial: "0" },
          { key: "noi", label: "Year 1 NOI", initial: "600,000" },
          { key: "g", label: "NOI growth %", initial: "3" },
          { key: "hold", label: "Hold, years", initial: "5" },
          { key: "exit", label: "Exit cap rate %", initial: "6.25" },
          { key: "sell", label: "Selling costs %", initial: "2" },
          { key: "loan", label: "Loan amount", initial: "6,000,000" },
          { key: "rate", label: "Loan rate %", initial: "6" },
          { key: "n", label: "Amortization, months", initial: "360" },
          { key: "timing", label: "Timing (annual or monthly)", initial: "annual" },
        ]}
        compute={(get, text) => {
          const timing = text("timing").trim().toLowerCase();
          if (timing !== "annual" && timing !== "monthly") throw new Error('Timing must be "annual" or "monthly"');
          const loan = get("loan");
          const result = projectDeal({
            purchasePrice: get("price"),
            closingCosts: get("closing"),
            monthlyNoi: growingMonthlyNoi(get("noi"), pctIn(get("g")), get("hold") + 1),
            monthlyCapital: [],
            holdMonths: get("hold") * 12,
            exitCapRate: pctIn(get("exit")),
            sellingCostRate: pctIn(get("sell")),
            timing: timing as Timing,
            loan: loan > 0 ? { amount: loan, annualRate: pctIn(get("rate")), amortizationMonths: get("n"), interestOnlyMonths: 0, feeRate: 0, prepaymentCostRate: 0, dayCount: "30/360", startDate: null } : null,
          });
          const y1 = result.years[0]!;
          const rows: Row[] = [
            ["Going-in cap rate", percent(result.goingInCapRate)],
            ["Gross sale price", usd(result.sale.grossPrice)],
            ["Net of selling costs", usd(result.sale.netOfSellingCosts)],
            ["Unlevered IRR", irrText(result.unlevered.irr, result.timing)],
            ["Unlevered multiple", multiple(result.unlevered.multiple)],
          ];
          if (loan > 0) {
            rows.push(
              ["Year 1 debt service", usd(y1.debtService)],
              ["Year 1 DSCR", multiple(y1.dscr)],
              ["Year 1 cash-on-cash, after all capital", percent(result.yearOneCashOnCash)],
              ["Debt yield", percent(result.debtYield ?? 0)],
              ["Loan balance at sale", usd(result.sale.loanPayoff)],
              ["Equity invested", usd(result.sourcesAndUses.sources.equity)],
              ["Levered IRR", irrText(result.levered.irr, result.timing)],
              ["Levered multiple", multiple(result.levered.multiple)],
            );
          }
          return rows;
        }}
      />

      <Calculator
        title="Equity waterfall"
        note="Preferred return, then capital, then the promote split. Distributions: one per period, separated by commas. Periods per year: 1 or 12. The preferred return accrues each period at the rate that compounds to the annual rate."
        fields={[
          { key: "eq", label: "Equity", initial: "10,000,000" },
          { key: "lp", label: "LP share %", initial: "90" },
          { key: "pref", label: "Preferred return %", initial: "8" },
          { key: "promote", label: "Promote %", initial: "20" },
          { key: "ppy", label: "Periods per year", initial: "1" },
          { key: "dist", label: "Distributions", initial: "500000, 600000, 700000, 800000, 16000000" },
        ]}
        compute={(get, text) => {
          const distributions = text("dist").split(",").map((part) => Number(part.replace(/[$\s]/g, "")));
          if (distributions.some((d) => !Number.isFinite(d))) throw new Error("Distributions must be numbers separated by commas");
          const ppy = get("ppy");
          const timing: Timing = ppy === 1 ? "annual" : "monthly";
          const w = runWaterfall({
            contributions: [get("eq"), ...distributions.map(() => 0)],
            distributions: [0, ...distributions],
            lpShare: pctIn(get("lp")),
            prefRate: pctIn(get("pref")),
            promoteTiers: [{ promote: pctIn(get("promote")), untilEquityIrr: null }],
            periodsPerYear: ppy,
          });
          const last = w.periods[w.periods.length - 1]!;
          return [
            ["Last period: preferred return paid", usd(last.preferredReturnPaid, 2)],
            ["Last period: capital returned", usd(last.capitalReturned, 2)],
            ["Last period: remaining cash", usd(last.aboveHurdle, 2)],
            ["Last period: promote", usd(last.promote, 2)],
            ["Last period: LP cash", usd(last.lpCash, 2)],
            ["Last period: GP cash", usd(last.gpCash, 2)],
            ["Total promote", usd(w.totalPromote, 2)],
            ["LP IRR", irrText(w.lp.irr, timing)],
            ["LP multiple", multiple(w.lp.multiple)],
            ["GP IRR", irrText(w.gp.irr, timing)],
            ["Deal IRR", irrText(w.deal.irr, timing)],
          ];
        }}
      />

      <Calculator
        title="Net effective rent (undiscounted)"
        note="Rent per SF per YEAR. For rent quoted per SF per month, multiply by 12 first."
        fields={[
          { key: "rent", label: "Base rent, $/SF/year", initial: "24" },
          { key: "term", label: "Term, months", initial: "60" },
          { key: "esc", label: "Annual increase %", initial: "3" },
          { key: "free", label: "Free rent, months", initial: "6" },
          { key: "ti", label: "Tenant improvements, $/SF", initial: "40" },
          { key: "lc", label: "Commission, % of rent paid", initial: "6" },
        ]}
        compute={(get) => {
          const r = netEffectiveRent({ baseRentPerSfYear: get("rent"), termMonths: get("term"), annualEscalation: pctIn(get("esc")), freeRentMonths: get("free"), tenantImprovementsPerSf: get("ti"), commissionRate: pctIn(get("lc")) });
          return [
            ["Rent paid per SF over the term", usd(r.rentPaidPerSf, 4)],
            ["Commission per SF", usd(r.commissionPerSf, 4)],
            ["Net effective rent, $/SF/year", usd(r.netEffectiveRentPerSfYear, 4)],
          ];
        }}
      />

      <Calculator
        title="Base-year stop and percentage rent"
        fields={[
          { key: "sf", label: "Tenant SF", initial: "10,000" },
          { key: "base", label: "Base-year expenses, $/SF", initial: "10" },
          { key: "cur", label: "Current expenses, $/SF", initial: "10.5" },
          { key: "rent", label: "Base rent, $/year", initial: "200,000" },
          { key: "rate", label: "Percentage rent rate %", initial: "6" },
          { key: "sales", label: "Tenant sales, $/year", initial: "5,000,000" },
        ]}
        compute={(get) => [
          ["Expense recovery", usd(baseYearRecovery({ tenantSf: get("sf"), baseYearExpensePerSf: get("base"), currentExpensePerSf: get("cur") }), 2)],
          ["Natural breakpoint", usd(naturalBreakpoint(get("rent"), pctIn(get("rate"))), 2)],
          ["Percentage rent", usd(percentageRent({ baseRent: get("rent"), rate: pctIn(get("rate")), sales: get("sales") }), 2)],
        ]}
      />

      <Calculator
        title="Property tax, cap rate and the tax-consistent price"
        note="Defaults are the worked trap as an apartment property. The broker's NOI is corrected for the management fee and for tax at the asking price; the last rows solve price and tax together. Exempt share: 45 for Utah apartments, 0 for commercial."
        fields={[
          { key: "ask", label: "Asking price", initial: "20,000,000" },
          { key: "noi", label: "Broker NOI", initial: "1,200,000" },
          { key: "taxgap", label: "Tax understated by", initial: "90,000" },
          { key: "fee", label: "Missing management fee", initial: "57,000" },
          { key: "cap", label: "Target cap rate %", initial: "6" },
          { key: "rate", label: "Tax rate %", initial: "1.1" },
          { key: "ex", label: "Exempt share %", initial: "45" },
        ]}
        compute={(get) => {
          const corrected = get("noi") - get("taxgap") - get("fee");
          const taxAtAsk = propertyTax({ marketValue: get("ask"), taxRate: pctIn(get("rate")), exemptShare: pctIn(get("ex")) });
          const noiBeforeTax = corrected + taxAtAsk;
          const solved = taxConsistentPrice({ noiBeforePropertyTax: noiBeforeTax, capRate: pctIn(get("cap")), taxRate: pctIn(get("rate")), exemptShare: pctIn(get("ex")) });
          return [
            ["Apparent cap rate", percent(capRate(get("noi"), get("ask")))],
            ["Corrected NOI", usd(corrected)],
            ["Corrected cap rate at asking", percent(capRate(corrected, get("ask")))],
            ["Tax at the asking price", usd(taxAtAsk)],
            ["Price at target cap, taxes held at the asking-price assessment", usd(valueAtCap(corrected, pctIn(get("cap"))))],
            ["Price at target cap, taxes reassessed to that price", usd(solved.price)],
            ["Tax at that price", usd(solved.propertyTax)],
          ];
        }}
      />

      <Calculator
        title="Construction interest and residual land value"
        fields={[
          { key: "draw", label: "Draw each month", initial: "1,000,000" },
          { key: "months", label: "Months", initial: "12" },
          { key: "rate", label: "Construction rate %", initial: "8" },
          { key: "noi", label: "Stabilized NOI", initial: "3,000,000" },
          { key: "yoc", label: "Required yield on cost %", initial: "6.55" },
          { key: "cost", label: "All costs except land", initial: "41,000,000" },
        ]}
        compute={(get) => {
          const c = constructionInterest({ monthlyDraws: new Array<number>(Math.max(0, Math.round(get("months")))).fill(get("draw")), annualRate: pctIn(get("rate")) });
          const land = residualLandValue({ stabilizedNoi: get("noi"), requiredYieldOnCost: pctIn(get("yoc")), costsExcludingLand: get("cost") });
          return [
            ["Construction loan ending balance", usd(c.endingBalance, 2)],
            ["Capitalized interest", usd(c.totalInterest, 2)],
            ["Maximum total cost", usd(land.maximumTotalCost)],
            ["Residual land value", usd(land.residualLandValue)],
          ];
        }}
      />

      <Calculator
        title="IRR of any cash flows"
        note="One number per period, separated by commas, starting with the investment as a negative. Periods per year: 1 for yearly flows, 12 for monthly."
        fields={[
          { key: "flows", label: "Cash flows", initial: "-1000000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 1010000" },
          { key: "ppy", label: "Periods per year", initial: "12" },
        ]}
        compute={(get, text) => {
          const flows = text("flows").split(",").map((part) => Number(part.replace(/[$\s]/g, "")));
          if (flows.some((f) => !Number.isFinite(f))) throw new Error("Cash flows must be numbers separated by commas");
          const result = irr(flows);
          const ppy = get("ppy");
          if (result.kind === "none") return [["IRR", `None. ${result.reason}`]];
          if (result.kind === "multiple") return [["IRR", `More than one: ${result.rates.map((r) => percent(r, 4)).join(", ")} per period`]];
          return [
            ["IRR per period", percent(result.rate, 4)],
            [`Annualized, (1 + rate)^${ppy} - 1`, percent(annualizeRate(result.rate, ppy), 4)],
          ];
        }}
      />

      <h2>Engine self-check</h2>
      <SelfCheck title="Golden tests, SPEC section 17" note="Expected values come from the spec and are never edited." cases={goldenCases} />
      <SelfCheck title="New cases" note="Written during the build, each with its derivation in the Phase 1 report. They await Kal's check." cases={newCases} />
    </div>
  );
}
