/** Journal: what happened, the underwriting you locked in, the cash ledger, and after the sale the post-mortem. */
import { DealStory } from "./DealStory";
import { useState } from "react";
import type { GameView, PostMortem } from "../game";
import { LEDGER_CATEGORIES } from "../game";
import { irrText, multiple, percent, usd } from "./format";
import { Panel, Row } from "./widgets";

const points = (v: number | null) => (v === null ? "n/a" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(2)} pts`);
const rate = (v: number | null, timing: "annual" | "monthly") => (v === null ? "No single IRR" : irrText({ kind: "unique", rate: v }, timing));

function PostMortemView({ pm }: { pm: PostMortem }) {
  return (
    <section aria-label="Post-mortem" className="post-mortem">
      <h2>Post-mortem</h2>
      <div className="notice">
        <strong>{pm.verdict}</strong>
      </div>
      <Panel title="1. Underwritten against actual" note={pm.timingNote}>
        <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Case</th>
              <th scope="col" className="num">Unlevered IRR</th>
              <th scope="col" className="num">Levered IRR</th>
              <th scope="col" className="num">Unlevered multiple</th>
              <th scope="col" className="num">Equity multiple</th>
            </tr>
          </thead>
          <tbody>
            {pm.returns.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="num">{rate(r.unleveredIrr, r.timing)}</td>
                <td className="num">{r.leveredIrr === null ? "No loan" : rate(r.leveredIrr, r.timing)}</td>
                <td className="num">{multiple(r.unleveredMultiple, 2)}</td>
                <td className="num">{multiple(r.leveredMultiple, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="note">You held the property for {pm.holdMonths} months.</p>
        <table>
          <caption>{pm.linesNote}</caption>
          <thead>
            <tr>
              <th scope="col">Line</th>
              <th scope="col" className="num">You underwrote</th>
              <th scope="col" className="num">Actual</th>
              <th scope="col" className="num">Difference</th>
            </tr>
          </thead>
          <tbody>
            {pm.lines.map((l) => (
              <tr key={l.label}>
                <th scope="row">{l.label}</th>
                <td className="num">{usd(l.underwritten)}</td>
                <td className="num">{usd(l.actual)}</td>
                <td className="num">{usd(l.difference)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="2. What drove the result" note={pm.bridgeNote}>
        <table>
          <thead>
            <tr>
              <th scope="col">Step, in this order</th>
              <th scope="col" className="num">Change in unlevered IRR</th>
              <th scope="col" className="num">Unlevered IRR after (monthly timing, annualized)</th>
            </tr>
          </thead>
          <tbody>
            {pm.bridge.map((s, i) => (
              <tr key={s.label}>
                <th scope="row">
                  {i + 1}. {s.label}
                  <div className="detail">{s.explanation}</div>
                </th>
                <td className="num">{i === 0 ? "" : points(s.change)}</td>
                <td className="num">{s.unleveredIrrAfter === null ? "n/a" : percent(s.unleveredIrrAfter, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="results">
          <caption>Leverage: levered IRR minus unlevered IRR</caption>
          <tbody>
            <Row label="In your underwriting">{points(pm.leverage.underwritten)}</Row>
            <Row label="Actual">{points(pm.leverage.actual)}</Row>
          </tbody>
        </table>
        <p>{pm.leverage.note}</p>
      </Panel>
      <Panel title="3. Clues" note="What was there to be found, where it was, and what you did about it.">
        {pm.clues.map((c) => (
          <div key={c.name} className="clue">
            <h4>
              {c.name} ({c.kind})
            </h4>
            <p>
              <strong>{c.status}</strong>
            </p>
            <ul>
              {c.clues.map((x) => (
                <li key={x.what}>
                  {x.document}, "{x.page}": {x.what} {x.youHadIt ? "You had this document." : "You never received this document."}
                </li>
              ))}
              <li>Confirmed by: {c.confirmedBy}.</li>
            </ul>
            <p>{c.effect}</p>
          </div>
        ))}
      </Panel>
      <Panel title="4. Your reasons, as you wrote them">
        <table className="results">
          <tbody>
            <tr>
              <th scope="row">Why you bought</th>
              <td>{pm.reasons.reasonsForBuying}</td>
            </tr>
            <tr>
              <th scope="row">What you said would prove you wrong</th>
              <td>{pm.reasons.whatWouldProveMeWrong}</td>
            </tr>
            {pm.reasons.committee.map((c) => (
              <tr key={c.question}>
                <th scope="row">{c.question}</th>
                <td>{c.answer}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="5. One lesson">
        <p>
          <strong>{pm.lesson}</strong>
        </p>
        <p className="note">{pm.practice}</p>
        <table className="results">
          <tbody>
            <Row label="Cash at the start">{usd(pm.cash.start)}</Row>
            <Row label="From the deal, all in">{usd(pm.cash.fromDeal)}</Row>
            <Row label="Overhead paid">{usd(pm.cash.overhead)}</Row>
            <Row label="Cash at the end">{usd(pm.cash.end)}</Row>
          </tbody>
        </table>
      </Panel>
    </section>
  );
}

export function JournalPage({ view }: { view: GameView }) {
  const [showLedger, setShowLedger] = useState(false);
  const cashEntries = view.ledger.filter((e) => e.account === "cash");
  const byCategory = LEDGER_CATEGORIES.map((category) => ({ category, total: cashEntries.filter((e) => e.category === category).reduce((t, e) => t + e.cents, 0) / 100 })).filter((c) => c.total !== 0);
  return (
    <>
      <DealStory view={view} />
      {view.postMortem ? <PostMortemView pm={view.postMortem} /> : null}
      {view.outcome === "no-deal" ? <div className="notice">This deal ended without a purchase. Post-mortems on deals you passed arrive in Phase 3, when there is a market to compare against.</div> : null}
      <Panel title="What happened">
        <ol className="log" reversed>
          {[...view.journal].reverse().map((j, i) => (
            <li key={i}>
              <span className="detail">{j.date}</span> {j.text}
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title="Underwriting versions" note="Each submission is kept. An offer freezes the version it was made on.">
        {view.underwriting.length === 0 ? (
          <p className="note">None yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Date</th>
                <th scope="col">Route</th>
                <th scope="col" className="num">Price</th>
                <th scope="col" className="num">Unlevered IRR</th>
                <th scope="col" className="num">Levered IRR</th>
                <th scope="col">Model check</th>
              </tr>
            </thead>
            <tbody>
              {view.underwriting.map((u) => (
                <tr key={u.version}>
                  <th scope="row">{u.version}</th>
                  <td>{u.submittedOn}</td>
                  <td>{u.route === "excel" ? "Excel" : "In-game"}</td>
                  <td className="num">{usd(u.result.deal.sourcesAndUses.uses.purchasePrice)}</td>
                  <td className="num">{irrText(u.result.unleveredIrr.irr, u.result.unleveredIrr.timing)}</td>
                  <td className="num">{u.result.deal.sourcesAndUses.sources.loan > 0 ? irrText(u.result.leveredIrr.irr, u.result.leveredIrr.timing) : "No loan"}</td>
                  <td>{u.status === "ok" ? "Matches the engine" : u.status === "explained" ? `Differs, explained: ${u.explanation}` : "Differs, not yet fixed or explained"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel title="Cash ledger" note="Every dollar that has moved. Your cash is the sum of these entries.">
        <table className="results">
          <tbody>
            {byCategory.map((c) => (
              <Row key={c.category} label={c.category}>
                {usd(c.total, 2)}
              </Row>
            ))}
            <Row label="Cash now">{usd(view.status.cash, 2)}</Row>
          </tbody>
        </table>
        <button type="button" aria-expanded={showLedger} onClick={() => setShowLedger(!showLedger)}>
          {showLedger ? "Hide" : "Show"} all {cashEntries.length} entries
        </button>
        {showLedger ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">Date</th>
                  <th scope="col">Category</th>
                  <th scope="col">Memo</th>
                  <th scope="col" className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {cashEntries.map((e) => (
                  <tr key={e.seq}>
                    <th scope="row">{e.seq}</th>
                    <td>{e.date}</td>
                    <td>{e.category}</td>
                    <td>{e.memo}</td>
                    <td className="num">{usd(e.cents / 100, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>
    </>
  );
}
