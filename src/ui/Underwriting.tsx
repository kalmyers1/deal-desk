/**
 * Underwriting on the Deal Desk: the Excel route (export, import, model
 * check), the in-game model when the setting allows it, the results the
 * engine gets from the player's own assumptions, and the investment committee.
 */
import { useState } from "react";
import type { SensitivityTable } from "../engine";
import { exportWorkbook, importWorkbook } from "../excel";
import { FIELDS, validateSubmission } from "../game";
import type { FieldProblem, GameView, Submission, SubmissionField, UnderwritingView } from "../game";
import { irrText, multiple, percent, usd } from "./format";
import type { GameApi } from "./useGame";
import { download, Panel, Row } from "./widgets";

function Problems({ problems }: { problems: readonly FieldProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <div className="problems" role="alert">
      <strong>
        {problems.length} problem{problems.length === 1 ? "" : "s"} to fix before this can be submitted
      </strong>
      <table>
        <thead>
          <tr>
            <th scope="col">Cell</th>
            <th scope="col">Input</th>
            <th scope="col">Problem</th>
          </tr>
        </thead>
        <tbody>
          {problems.map((p, i) => (
            <tr key={i}>
              <td>{p.cell ?? ""}</td>
              <th scope="row">{p.label}</th>
              <td>{p.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExcelRoute({ game, view }: { game: GameApi; view: GameView }) {
  const [problems, setProblems] = useState<readonly FieldProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <Panel title="Excel route" note="Export the deal, build your own model, fill in the Submission sheet and import the file. The game reruns your assumptions through its engine and compares the results with yours.">
      <p>
        <button
          type="button"
          onClick={() => {
            void exportWorkbook(view).then((blob) => download(`deal-desk-${view.listing.id}-${view.status.date}.xlsx`, blob));
          }}
        >
          Export workbook (.xlsx)
        </button>
      </p>
      <label className="file">
        Import your workbook (.xlsx){" "}
        <input
          type="file"
          accept=".xlsx"
          aria-label="Import your workbook"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setBusy(true);
            setFileName(file.name);
            void importWorkbook(file)
              .then((result) => {
                setProblems(result.problems);
                if (result.problems.length === 0) game.perform({ type: "submitUnderwriting", route: "excel", submission: result.submission });
              })
              .finally(() => setBusy(false));
          }}
        />
      </label>
      {fileName ? <p className="note">Last file read: {fileName}. Only its Submission sheet is used. Nothing in the file is run.</p> : null}
      <Problems problems={problems} />
    </Panel>
  );
}

function fieldText(field: SubmissionField, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return field.unit === "percent" ? String(Math.round(value * 1e8) / 1e6) : String(value);
  return String(value);
}

function InGameModel({ game, view }: { game: GameApi; view: GameView }) {
  const inputs = FIELDS.filter((f) => f.group !== "Your results");
  const previous = view.underwriting.at(-1)?.submission ?? {};
  // Starts from the player's own last submission, never from suggested values.
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(inputs.map((f) => [f.key, fieldText(f, previous[f.key])])));
  const [problems, setProblems] = useState<readonly FieldProblem[]>([]);
  const submit = () => {
    const submission: Record<string, number | string | null> = {};
    for (const field of inputs) {
      const raw = (text[field.key] ?? "").trim();
      if (raw === "") submission[field.key] = null;
      else if (field.unit === "text" || field.unit === "choice") submission[field.key] = raw;
      else {
        const value = Number(raw.replace(/[$,%\s]/g, ""));
        submission[field.key] = Number.isFinite(value) ? (field.unit === "percent" ? value / 100 : value) : raw;
      }
    }
    const found = validateSubmission(submission as Submission);
    setProblems(found);
    if (found.length === 0) game.perform({ type: "submitUnderwriting", route: "in-game", submission: submission as Submission });
  };
  const groups = [...new Set(inputs.map((f) => f.group))];
  return (
    <Panel title="In-game model" note="Switched on in Settings. Every input is yours: nothing is pre-filled. Percentages are typed as numbers, so 6 means 6%.">
      {groups.map((group) => (
        <fieldset key={group}>
          <legend>{group}</legend>
          <div className="fields">
            {inputs
              .filter((f) => f.group === group)
              .map((field) => (
                <label key={field.key} title={field.help}>
                  <span>
                    {field.label} <span className="unit">({field.unit === "choice" ? field.choices!.join(" or ") : field.unit === "percent" ? "%" : field.unit})</span>
                  </span>
                  {field.unit === "text" ? (
                    <textarea name={field.key} value={text[field.key] ?? ""} onChange={(e) => setText({ ...text, [field.key]: e.target.value })} rows={2} />
                  ) : field.unit === "choice" ? (
                    <select name={field.key} value={text[field.key] ?? ""} onChange={(e) => setText({ ...text, [field.key]: e.target.value })}>
                      <option value="">Choose</option>
                      {field.choices!.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input name={field.key} inputMode="decimal" value={text[field.key] ?? ""} onChange={(e) => setText({ ...text, [field.key]: e.target.value })} />
                  )}
                </label>
              ))}
          </div>
        </fieldset>
      ))}
      <p>
        <button type="button" className="primary" onClick={submit}>
          Submit underwriting
        </button>
      </p>
      <Problems problems={problems} />
    </Panel>
  );
}

function Sensitivity({ table }: { table: SensitivityTable }) {
  const rowText = (v: number) => (table.rowLabel === "Purchase price" ? usd(v) : percent(v, 2));
  const columnText = (v: number) => (table.columnLabel.startsWith("Rent growth") ? `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)} pts` : percent(v, 2));
  return (
    <div className="scroll">
      <table>
        <caption>
          {table.measure} ({table.timing} timing): {table.rowLabel.toLowerCase()} down the side, {table.columnLabel.toLowerCase()} across
        </caption>
        <thead>
          <tr>
            <th scope="col">{table.rowLabel}</th>
            {table.columns.map((c) => (
              <th key={c} scope="col" className="num">
                {columnText(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={r}>
              <th scope="row">{rowText(r)}</th>
              {table.cells[i]!.map((cell, j) => (
                <td key={j} className="num">
                  {cell === null ? "n/a" : percent(cell, 2)}
                  {table.loanLimited?.[i]?.[j] ? " (loan cut)" : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        {table.note}
        {table.loanLimited?.some((row) => row.some(Boolean)) ? ' "Loan cut" marks a cell where the coverage test allows a smaller loan than your share of price.' : ""}
      </p>
    </div>
  );
}

function CheckTable({ version, game }: { version: UnderwritingView; game: GameApi }) {
  const [explanation, setExplanation] = useState("");
  const { check } = version;
  const show = (key: string, v: number | null) => (v === null ? "n/a" : key.endsWith("Irr") ? percent(v, 2) : key === "equityMultiple" || key === "dscrYear1" ? multiple(v, 2) : usd(v));
  if (check.reportedCount === 0) return <p className="note">Submitted through the in-game model, so there are no results of your own to compare.</p>;
  return (
    <>
      <table>
        <caption>Your model against the engine, on your own assumptions</caption>
        <thead>
          <tr>
            <th scope="col">Result</th>
            <th scope="col" className="num">Yours</th>
            <th scope="col" className="num">Engine</th>
            <th scope="col">Tolerance</th>
            <th scope="col">Check</th>
          </tr>
        </thead>
        <tbody>
          {check.comparisons.map((c) => (
            <tr key={c.key}>
              <th scope="row">{c.label}</th>
              <td className="num">{show(c.key, c.yours)}</td>
              <td className="num">{show(c.key, c.engine)}</td>
              <td>{c.toleranceText}</td>
              <td className={c.within ? "pass" : "fail"}>{c.within ? "Matches" : "Differs"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {check.allWithin ? (
        <p className="note">Your model calculates what your assumptions imply. Whether the assumptions are right is a separate question, for the committee and the post-mortem.</p>
      ) : (
        <div className="problems" role="alert">
          <strong>This is a modeling difference, not a judgment about your assumptions.</strong>
          {check.likelyCauses.length ? (
            <>
              <p>Rerunning your assumptions with one common mistake built in reproduces your numbers in {check.likelyCauses.length === 1 ? "this case" : "these cases"}:</p>
              <ul>
                {check.likelyCauses.map((cause) => (
                  <li key={cause}>{cause}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>None of the common mistakes tested reproduces your numbers, so the cause is somewhere else in your model.</p>
          )}
          {version.status === "needs-fix" ? (
            <>
              <p>Fix your model and import it again, or explain why your approach differs and continue.</p>
              <label>
                Why your approach differs
                <textarea name="explanation" rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
              </label>
              <button type="button" onClick={() => game.perform({ type: "explainModelDifference", explanation })}>
                Continue with my approach
              </button>
            </>
          ) : (
            <p>You chose to continue. Your explanation: {version.explanation}</p>
          )}
        </div>
      )}
    </>
  );
}

function Results({ version }: { version: UnderwritingView }) {
  const r = version.result;
  const d = r.deal;
  const hasLoan = d.sourcesAndUses.sources.loan > 0;
  return (
    <>
      <table className="results">
        <caption>What the engine gets from your assumptions</caption>
        <tbody>
          <Row label="Going-in cap rate" detail="Year 1 NOI / purchase price">{percent(r.goingInCapRate, 2)}</Row>
          <Row label="Stabilized yield on cost" detail="Stabilized-year NOI / all costs">{percent(r.stabilizedYieldOnCost, 2)}</Row>
          <Row label="Unlevered IRR">{irrText(r.unleveredIrr.irr, r.unleveredIrr.timing)}</Row>
          <Row label="Unlevered multiple">{multiple(r.unleveredMultiple, 2)}</Row>
          {hasLoan ? (
            <>
              <Row label="Levered IRR">{irrText(r.leveredIrr.irr, r.leveredIrr.timing)}</Row>
              <Row label="Equity multiple">{multiple(r.leveredMultiple, 2)}</Row>
              <Row label="Year 1 DSCR, before reserves" detail="NOI before reserves / debt service. This is the figure compared with your model.">{multiple(r.dscrByYear[0] ?? null, 2)}</Row>
              <Row label="Year 1 DSCR, after reserves" detail="NOI after reserves / debt service. This is the version a lender tests.">{multiple(r.dscrAfterReservesByYear[0] ?? null, 2)}</Row>
              <Row label="Debt yield, before reserves" detail="Year 1 NOI / loan">{r.debtYield === null ? "n/a" : percent(r.debtYield, 2)}</Row>
              <Row label="Debt yield, after reserves" detail="Year 1 NOI after reserves / loan">{r.debtYieldAfterReserves === null ? "n/a" : percent(r.debtYieldAfterReserves, 2)}</Row>
              <Row label="Loan to purchase price">{r.loanToPurchasePrice === null ? "n/a" : percent(r.loanToPurchasePrice, 1)}</Row>
            </>
          ) : null}
          <Row label="Year 1 cash-on-cash" detail="Year 1 cash flow after debt service and reserves, before renovation capital / (equity at closing + renovation budget)">{percent(r.yearOneCashOnCash, 2)}</Row>
          <Row label="Year 1 cash-on-cash, after all capital" detail="Year 1 cash flow after debt service and all capital spending / equity at closing">{percent(r.yearOneCashOnCashAfterCapital, 2)}</Row>
          <Row label="Breakeven occupancy" detail="(Year 1 expenses + debt service) / (year 1 market rent less loss to lease, plus other income)">{percent(r.breakevenOccupancy, 1)}</Row>
          <Row label="Sale price" detail={`NOI for the year after sale ${usd(d.sale.forwardNoi)} / exit cap rate`}>{usd(d.sale.grossPrice)}</Row>
          <Row label="Net sale proceeds to you" detail="After selling costs, loan payoff and prepayment charge">{usd(d.sale.netToEquity)}</Row>
        </tbody>
      </table>
      <div className="scroll">
        <table>
          <caption>By year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              {r.noiByYear.map((_, i) => (
                <th key={i} scope="col" className="num">
                  {i + 1}
                  {i === d.years.length ? " (after sale)" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">NOI</th>
              {r.noiByYear.map((n, i) => (
                <td key={i} className="num">
                  {usd(n)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Reserves and capital</th>
              {r.noiByYear.map((_, i) => (
                <td key={i} className="num">
                  {d.years[i] ? usd(-d.years[i].capital) : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Debt service</th>
              {r.noiByYear.map((_, i) => (
                <td key={i} className="num">
                  {d.years[i] ? usd(-d.years[i].debtService) : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Cash flow after debt</th>
              {r.noiByYear.map((_, i) => (
                <td key={i} className="num">
                  {d.years[i] ? usd(d.years[i].cashFlowAfterDebt) : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">DSCR</th>
              {r.noiByYear.map((_, i) => (
                <td key={i} className="num">
                  {d.years[i] ? multiple(d.years[i].dscr, 2) : ""}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <table className="results">
        <caption>Sources and uses at closing</caption>
        <tbody>
          <Row label="Purchase price">{usd(d.sourcesAndUses.uses.purchasePrice)}</Row>
          <Row label="Closing costs">{usd(d.sourcesAndUses.uses.closingCosts)}</Row>
          <Row label="Lender's fee">{usd(d.sourcesAndUses.uses.loanFees)}</Row>
          <Row label="Total uses">{usd(d.sourcesAndUses.uses.total)}</Row>
          <Row label="Loan">{usd(d.sourcesAndUses.sources.loan)}</Row>
          <Row label="Your equity">{usd(d.sourcesAndUses.sources.equity)}</Row>
        </tbody>
      </table>
      <p className="note">LP and GP returns do not apply: this deal is funded with your own cash, with no outside investors.</p>
      <Sensitivity table={version.sensitivity.exitCapVsRentGrowth} />
      {version.sensitivity.priceVsInterestRate ? <Sensitivity table={version.sensitivity.priceVsInterestRate} /> : null}
    </>
  );
}

function CommitteePanel({ game, view }: { game: GameApi; view: GameView }) {
  const committee = view.committee;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  if (!committee) return null;
  const open = committee.items.filter((q) => q.answer === null || (q.followUp !== null && q.followUpAnswer === null));
  return (
    <Panel title="Investment committee" note="A skeptical colleague. It asks from your own numbers and the documents you hold. It does not say what is right, and in Stage 1 it cannot stop you.">
      <ol className="committee">
        {committee.items.map((q) => (
          <li key={q.id}>
            <p>{q.text}</p>
            {q.answer !== null ? <p className="answer">You: {q.answer}</p> : null}
            {q.followUp !== null ? <p>{q.followUp}</p> : null}
            {q.followUpAnswer !== null ? <p className="answer">You: {q.followUpAnswer}</p> : null}
            {q.answer === null || (q.followUp !== null && q.followUpAnswer === null) ? (
              <textarea name={`answer-${q.id}`} aria-label={`Answer: ${q.text}`} rows={2} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
            ) : null}
          </li>
        ))}
      </ol>
      {open.length ? (
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (game.perform({ type: "answerCommittee", answers })) setAnswers({});
          }}
        >
          Give your answers
        </button>
      ) : (
        <p className="note">Answered. Your answers are locked with your next offer and shown back to you after the sale.</p>
      )}
    </Panel>
  );
}

export function Underwriting({ game, view }: { game: GameApi; view: GameView }) {
  const latest = view.underwriting.at(-1);
  if (!view.done.confidentialitySigned) return <p className="note">Sign the confidentiality agreement to receive the package. You cannot underwrite a teaser.</p>;
  const closed = view.owned !== null;
  return (
    <>
      {closed ? null : <ExcelRoute game={game} view={view} />}
      {!closed && view.settings.inGameModel ? <InGameModel game={game} view={view} /> : null}
      {!closed && !view.settings.inGameModel ? <p className="note">The in-game model is locked for your first three deals in each property type. Settings has an override, and says what you give up.</p> : null}
      {latest ? (
        <Panel title={`Your underwriting, version ${latest.version}`} note={`Submitted ${latest.submittedOn} by the ${latest.route === "excel" ? "Excel" : "in-game"} route. Earlier versions are kept in the Journal.`}>
          <CheckTable version={latest} game={game} />
          <Results version={latest} />
        </Panel>
      ) : null}
      {closed ? null : <CommitteePanel game={game} view={view} />}
    </>
  );
}
