/** The Deal Desk: documents, tasks, underwriting, the offer, the contract and the loan for one deal. */
import { useState } from "react";
import { daysBetween, parseDate } from "../engine";
import type { GameView, OfferTerms } from "../game";
import { percent, usd } from "./format";
import type { DeskTab } from "./nextStep";
import { OfferingMemorandum } from "./OfferingMemorandum";
import { photosFor } from "./photos";
import { Underwriting } from "./Underwriting";
import type { GameApi } from "./useGame";
import { Chip, ConfirmButton, DocumentView, FigureTag, Panel, Row } from "./widgets";

const TABS: readonly DeskTab[] = ["Overview", "Documents", "Tasks", "Underwriting", "Offer and contract", "Loan"];

const STAGES: readonly GameView["stage"][] = ["Listed", "Reviewing the package", "Negotiating", "Under contract", "Owned", "Selling", "Sold"];

const KIND_LABELS: Record<string, string> = {
  teaser: "Broker",
  "offering-memorandum": "Broker",
  "rent-roll": "Seller",
  t12: "Seller",
  "tax-bill": "County",
  "loan-quote": "Bank",
  "tour-notes": "Your notes",
  "call-notes": "Your notes",
  report: "Report",
  letter: "Letter",
  "closing-statement": "Closing",
};

const FINDING_LABELS: Record<string, string> = {
  "non-paying-unit": "Lease audit: a unit that is not paying",
  "water-heaters": "Condition report: water heaters at the end of their life",
};

function daysUntil(view: GameView, date: string): string {
  const days = daysBetween(parseDate(view.status.date), parseDate(date));
  return days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${days} days` : `${-days} days ago`;
}

function MemorandumCard({ view, entry }: { view: GameView; entry: GameView["documents"][number] }) {
  const [open, setOpen] = useState(false);
  const photos = photosFor(view.listing.id);
  const cover = photos[0];
  return (
    <article className="document om-card" aria-label={entry.document.title}>
      {cover ? <img src={cover.src} alt={`${view.listing.name}: ${cover.caption.toLowerCase()} (illustration)`} /> : null}
      <div>
        <p className="om-kicker">Offering memorandum</p>
        <h3>{view.listing.name}</h3>
        <p className="note">
          From: {entry.document.from}. Received {entry.receivedOn}.
        </p>
        <p>This is the broker's sales document. It opens on its own, like the file a broker would send you.</p>
        <ol className="om-toc">
          {entry.document.sections.map((s) => (
            <li key={s.heading}>{s.heading}</li>
          ))}
        </ol>
        <button type="button" className="primary" onClick={() => setOpen(true)}>
          Open the offering memorandum
        </button>
      </div>
      {open ? <OfferingMemorandum document={entry.document} receivedOn={entry.receivedOn} propertyName={view.listing.name} address={view.listing.address} photos={photos} onClose={() => setOpen(false)} /> : null}
    </article>
  );
}

function Documents({ view }: { view: GameView }) {
  const [selected, setSelected] = useState<string>(view.documents[view.documents.length - 1]?.document.id ?? "");
  const current = view.documents.find((d) => d.document.id === selected) ?? view.documents[0];
  return (
    <div className="split">
      <ul className="doc-list" aria-label="Documents you hold">
        {view.documents.map((d) => (
          <li key={d.document.id}>
            <button type="button" aria-current={current?.document.id === d.document.id} onClick={() => setSelected(d.document.id)}>
              <span className={`doc-kind doc-${d.document.kind}`}>{KIND_LABELS[d.document.kind] ?? "Document"}</span>
              {d.document.title}
              <span className="detail">Received {d.receivedOn}</span>
            </button>
          </li>
        ))}
      </ul>
      {!current ? <p className="note">No documents yet.</p> : current.document.kind === "offering-memorandum" ? <MemorandumCard view={view} entry={current} /> : <DocumentView document={current.document} receivedOn={current.receivedOn} />}
    </div>
  );
}

function Overview({ view, go }: { view: GameView; go: (tab: DeskTab) => void }) {
  const c = view.contract;
  const beforeContract = c === null && view.owned === null && view.outcome === null;
  const free = [
    {
      label: "Confidentiality agreement",
      done: view.done.confidentialitySigned,
    },
    { label: "Property tour", done: view.done.toured },
    { label: "Call to the county assessor", done: view.done.assessorCalled },
    { label: "Bank quote", done: view.done.quoteRequested },
  ];
  const recent = [...view.documents].reverse().slice(0, 4);
  return (
    <div className="overview">
      {beforeContract ? (
        <Panel title="The road to an offer" note="The seller's broker takes an offer only when every line here is done.">
          <ol className="road">
            {view.readyToOffer.steps.map((step, i) => (
              <li key={step.label} data-done={step.done}>
                <span className="road-mark">{step.done ? "Done" : i + 1}</span>
                <div>
                  <strong>{step.label}</strong>
                  {step.done ? null : <span className="detail">{step.where}</span>}
                </div>
              </li>
            ))}
          </ol>
          <div className="actions">
            <button type="button" onClick={() => go("Tasks")}>
              Go to Tasks
            </button>
            <button type="button" onClick={() => go("Underwriting")}>
              Go to Underwriting
            </button>
            <button type="button" onClick={() => go("Offer and contract")}>
              Go to Offer and contract
            </button>
          </div>
        </Panel>
      ) : null}
      {c && !view.owned ? (
        <Panel title="The contract clock" note="Dates you are bound to. Time moves only when you advance it.">
          <ol className="clock">
            <li data-done="true">
              <span className="detail">{c.signedOn}</span>
              <strong>Contract signed at {usd(c.price)}</strong>
            </li>
            <li data-done={c.contingencyWaived} data-risk={!c.contingencyWaived}>
              <span className="detail">
                {c.diligenceExpires}
                {c.contingencyWaived ? "" : `, ${daysUntil(view, c.diligenceExpires)}`}
              </span>
              <strong>{c.contingencyWaived ? "Due diligence ended" : "Due diligence ends"}</strong>
              <span className="detail">
                Deposit of {usd(c.deposit)}: {c.depositRefundable ? "refundable today" : "at risk"}
              </span>
            </li>
            <li>
              <span className="detail">
                {c.closingDate}, {daysUntil(view, c.closingDate)}
              </span>
              <strong>Closing</strong>
              <span className="detail">Cash you must bring: {usd(c.closing.cashDue)}</span>
            </li>
          </ol>
          <div className="actions">
            <button type="button" onClick={() => go("Tasks")}>
              Go to Tasks
            </button>
            <button type="button" onClick={() => go("Loan")}>
              Go to Loan
            </button>
            <button type="button" onClick={() => go("Offer and contract")}>
              Go to Offer and contract
            </button>
          </div>
        </Panel>
      ) : null}
      {view.owned ? (
        <Panel title="Closed">
          <p>
            You closed on {view.owned.closedOn} at {usd(view.owned.price)}. The property is in your Portfolio, and the closing statement is in your documents.
          </p>
        </Panel>
      ) : null}
      <div className="overview-side">
        <Panel title="On its way">
          {view.pending.length ? (
            <ul className="incoming">
              {view.pending.map((p) => (
                <li key={p.label}>
                  <strong>{p.label}</strong>
                  <span className="detail">
                    Due {p.dueOn}, {daysUntil(view, p.dueOn)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">Nothing is on its way.</p>
          )}
        </Panel>
        <Panel title="Free steps before an offer">
          <ul className="chips">
            {free.map((f) => (
              <li key={f.label}>
                <Chip tone={f.done ? "done" : "open"}>{f.done ? "Done" : "Not done"}</Chip> {f.label}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Latest documents">
          <ul className="incoming">
            {recent.map((d) => (
              <li key={d.document.id}>
                <strong>{d.document.title}</strong>
                <span className="detail">
                  {KIND_LABELS[d.document.kind] ?? "Document"}. Received {d.receivedOn}
                </span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => go("Documents")}>
            Go to Documents
          </button>
        </Panel>
      </div>
    </div>
  );
}

function Tasks({ game, view }: { game: GameApi; view: GameView }) {
  const underContract = view.contract !== null && view.owned === null;
  return (
    <>
      <Panel title="Before an offer" note="Each of these is free. Answers take a day or two to arrive.">
        <div className="task-grid">
          {(
            [
              {
                title: "Confidentiality agreement",
                text: "The broker sends the offering memorandum, rent roll, trailing 12 months and tax bill.",
                done: view.done.confidentialitySigned,
                locked: false,
                doneLabel: "Signed",
                label: "Sign",
                action: { type: "signConfidentiality" },
              },
              {
                title: "Tour the property",
                text: "Walk the building with the broker. Your notes arrive the next day.",
                done: view.done.toured,
                locked: !view.done.confidentialitySigned,
                doneLabel: "Booked",
                label: "Book a tour",
                action: { type: "tour" },
              },
              {
                title: "Call the county assessor",
                text: "Ask how the value on the tax notice is set.",
                done: view.done.assessorCalled,
                locked: !view.done.confidentialitySigned,
                doneLabel: "Called",
                label: "Call",
                action: { type: "callAssessor" },
              },
              {
                title: "Ask the bank for a quote",
                text: `${view.loan.bankName} quotes from the seller's statements. Two days.`,
                done: view.done.quoteRequested,
                locked: !view.done.confidentialitySigned,
                doneLabel: "Requested",
                label: "Request a quote",
                action: { type: "requestLoanQuote" },
              },
            ] as const
          ).map((task, i) => (
            <article key={task.title} className="task" data-state={task.done ? "done" : task.locked ? "locked" : "open"}>
              <header>
                <span className="task-number">{i + 1}</span>
                <Chip tone={task.done ? "done" : task.locked ? "locked" : "open"}>{task.done ? "Done" : task.locked ? "Sign the agreement first" : "Open"}</Chip>
              </header>
              <h4>{task.title}</h4>
              <p>{task.text}</p>
              <button type="button" className={task.done || task.locked ? undefined : "primary"} disabled={task.done || task.locked} onClick={() => game.perform(task.action)}>
                {task.done ? task.doneLabel : task.label}
              </button>
            </article>
          ))}
        </div>
      </Panel>
      <Panel
        title="Due diligence reports"
        note="Available once you are under contract. Each has a cost, a lead time and a limit to what it covers. What you spend is gone whether or not you close. Costs and lead times are assumed figures, not yet approved."
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Report</th>
              <th scope="col">What it covers</th>
              <th scope="col" className="num">
                Cost
              </th>
              <th scope="col" className="num">
                Days
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {view.diligence.map((item) => (
              <tr key={item.id}>
                <th scope="row">{item.name}</th>
                <td>{item.scope}</td>
                <td className="num">{usd(item.cost)}</td>
                <td className="num">{item.days}</td>
                <td>
                  {item.received ? (
                    <Chip tone="done">Received</Chip>
                  ) : item.ordered ? (
                    <Chip tone="wait">Ordered</Chip>
                  ) : (
                    <button
                      type="button"
                      disabled={!underContract}
                      onClick={() =>
                        game.perform({
                          type: "orderDiligence",
                          item: item.id as never,
                        })
                      }
                    >
                      Order
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      {view.pending.length ? (
        <Panel title="On its way">
          <ul>
            {view.pending.map((p) => (
              <li key={p.label}>
                {p.label}: due {p.dueOn}, {daysUntil(view, p.dueOn)}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}

function numberOr(text: string, fallback: number): number {
  const value = Number(text.replace(/[$,\s]/g, ""));
  return text.trim() !== "" && Number.isFinite(value) ? value : fallback;
}

function OfferForm({ game, view }: { game: GameApi; view: GameView }) {
  const [form, setForm] = useState({
    price: "",
    earnestMoney: "",
    diligenceDays: "30",
    closingDays: "60",
    sellerCredit: "0",
    financingContingency: true,
    asIs: false,
  });
  const terms: OfferTerms = {
    price: numberOr(form.price, 0),
    earnestMoney: numberOr(form.earnestMoney, 0),
    diligenceDays: numberOr(form.diligenceDays, 0),
    closingDays: numberOr(form.closingDays, 0),
    sellerCredit: numberOr(form.sellerCredit, 0),
    financingContingency: form.financingContingency,
    asIs: form.asIs,
  };
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  return (
    <Panel title="Make an offer" note={`The seller will answer ${view.offerRoundsLeft} more offer${view.offerRoundsLeft === 1 ? "" : "s"}.`}>
      <div className={view.readyToOffer.ready ? "notice" : "notice todo"} role="status">
        <strong>{view.readyToOffer.reason}</strong>
        <ul className="steps">
          {view.readyToOffer.steps.map((step) => (
            <li key={step.label}>
              {step.done ? "Done" : "NOT DONE"}: {step.label}
              {step.done ? "" : <span className="detail"> Where: {step.where}</span>}
            </li>
          ))}
        </ul>
        {view.readyToOffer.ready ? null : <p>The Submit offer button stays grey until every line above says Done.</p>}
      </div>
      <div className="offer-grid">
        <div className="fields">
          <label>
            Price ($) <input name="price" inputMode="decimal" value={form.price} onChange={set("price")} />
          </label>
          <label>
            Earnest money ($) <input name="earnestMoney" inputMode="decimal" value={form.earnestMoney} onChange={set("earnestMoney")} />
          </label>
          <label>
            Due diligence (days) <input name="diligenceDays" inputMode="numeric" value={form.diligenceDays} onChange={set("diligenceDays")} />
          </label>
          <label>
            Closing (days after signing) <input name="closingDays" inputMode="numeric" value={form.closingDays} onChange={set("closingDays")} />
          </label>
          <label>
            Credit asked from the seller at closing ($) <input name="sellerCredit" inputMode="decimal" value={form.sellerCredit} onChange={set("sellerCredit")} />
          </label>
          <label className="check">
            <input type="checkbox" name="financingContingency" checked={form.financingContingency} onChange={(e) => setForm({ ...form, financingContingency: e.target.checked })} /> Depends on my getting the loan I apply for
          </label>
          <label className="check">
            <input type="checkbox" name="asIs" checked={form.asIs} onChange={(e) => setForm({ ...form, asIs: e.target.checked })} /> As-is: I will not ask for repairs
          </label>
        </div>
        <aside className="letter" aria-label="Your offer as the seller will read it">
          <p className="om-kicker">Offer to purchase</p>
          <h4>{view.listing.name}</h4>
          <dl>
            <div>
              <dt>Price</dt>
              <dd className="letter-price">{terms.price > 0 ? usd(terms.price) : "Not set"}</dd>
            </div>
            <div>
              <dt>Earnest money, into escrow at signing</dt>
              <dd>{terms.earnestMoney > 0 ? usd(terms.earnestMoney) : "Not set"}</dd>
            </div>
            <div>
              <dt>Due diligence</dt>
              <dd>{terms.diligenceDays} days</dd>
            </div>
            <div>
              <dt>Closing</dt>
              <dd>{terms.closingDays} days after signing</dd>
            </div>
            <div>
              <dt>Credit asked from the seller</dt>
              <dd>{terms.sellerCredit > 0 ? usd(terms.sellerCredit) : "None"}</dd>
            </div>
            <div>
              <dt>Financing</dt>
              <dd>{terms.financingContingency ? "Depends on the loan" : "No financing condition"}</dd>
            </div>
            <div>
              <dt>Repairs</dt>
              <dd>{terms.asIs ? "As-is" : "May ask for repairs"}</dd>
            </div>
          </dl>
          <p className="detail">This is what the seller's broker will read. Pressing Submit offer shows what it commits before anything is sent.</p>
        </aside>
      </div>
      <ConfirmButton label="Submit offer" confirmLabel="Yes: submit this offer" disabled={!view.readyToOffer.ready || view.offerRoundsLeft === 0} onConfirm={() => game.perform({ type: "submitOffer", terms })}>
        <p>
          You are offering <strong>{usd(terms.price)}</strong> with <strong>{usd(terms.earnestMoney)}</strong> of earnest money. This is a binding offer: if the seller accepts, the contract is signed today and the earnest money leaves your
          account for escrow.
        </p>
        <p>
          You can walk away and get the deposit back during the {terms.diligenceDays} days of due diligence. After that the deposit is at risk
          {terms.financingContingency ? ", unless the bank commits to less than you apply for" : ""}. Your underwriting, the documents you hold and your committee answers are frozen with the offer.
        </p>
      </ConfirmButton>
    </Panel>
  );
}

function OfferHistory({ game, view }: { game: GameApi; view: GameView }) {
  if (view.offers.length === 0) return null;
  const last = view.offers[view.offers.length - 1]!;
  const counter = last.response.kind === "counter" && !view.contract && !view.outcome ? last.response.price : null;
  return (
    <Panel title="Offers">
      <table>
        <thead>
          <tr>
            <th scope="col">Round</th>
            <th scope="col">Date</th>
            <th scope="col" className="num">
              Your price
            </th>
            <th scope="col">Terms</th>
            <th scope="col">Seller's answer</th>
          </tr>
        </thead>
        <tbody>
          {view.offers.map((o) => (
            <tr key={o.round}>
              <th scope="row">{o.round}</th>
              <td>{o.date}</td>
              <td className="num">{usd(o.terms.price)}</td>
              <td>
                {usd(o.terms.earnestMoney)} deposit, {o.terms.diligenceDays} days due diligence, close in {o.terms.closingDays} days
                {o.terms.financingContingency ? ", depends on financing" : ", no financing condition"}
                {o.terms.asIs ? ", as-is" : ""}
                {o.terms.sellerCredit ? `, ${usd(o.terms.sellerCredit)} credit` : ""}
              </td>
              <td>
                {o.response.message}
                {o.response.kind === "counter" ? ` Counter: ${usd(o.response.price)}.` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {counter !== null ? (
        <ConfirmButton label={`Accept the counter of ${usd(counter)}`} confirmLabel="Yes: accept the counter" onConfirm={() => game.perform({ type: "acceptCounter" })}>
          <p>
            You would be under contract at <strong>{usd(counter)}</strong> on the other terms of your last offer, with {usd(last.terms.earnestMoney)} going into escrow today. Your underwriting must cover this price.
          </p>
        </ConfirmButton>
      ) : null}
    </Panel>
  );
}

function ContractPanel({ game, view }: { game: GameApi; view: GameView }) {
  const c = view.contract!;
  const [amount, setAmount] = useState("");
  const [findings, setFindings] = useState<string[]>([]);
  const f = c.closing;
  const short = f.cashDue - view.status.cash;
  return (
    <>
      <Panel title="Under contract">
        <table className="results">
          <tbody>
            <Row label="Price">{usd(c.price)}</Row>
            <Row label="Credits from the seller at closing">{usd(c.credit)}</Row>
            <Row label="Earnest money in escrow" detail={c.depositReason}>
              {usd(c.deposit)} ({c.depositRefundable ? "refundable today" : "at risk"})
            </Row>
            <Row label="Due diligence ends">{c.contingencyWaived ? "Ended" : c.diligenceExpires}</Row>
            <Row label="Closing">{c.closingDate}</Row>
          </tbody>
        </table>
        <div className="actions">
          {!c.contingencyWaived ? (
            <>
              <button type="button" onClick={() => game.perform({ type: "requestExtension" })}>
                Ask for more time
              </button>
              <ConfirmButton label="End due diligence and go ahead" onConfirm={() => game.perform({ type: "waiveContingency" })}>
                <p>
                  From this moment your <strong>{usd(c.deposit)}</strong> deposit is at risk. If you do not close, the seller keeps it
                  {c.financingContingency ? ", unless the bank commits to less than you applied for" : ""}. Reports still outstanding will arrive, but you will no longer be able to walk away over them for free.
                </p>
              </ConfirmButton>
            </>
          ) : null}
          <ConfirmButton label="Walk away" onConfirm={() => game.perform({ type: "walkAway" })}>
            <p>
              {c.depositRefundable ? `Your ${usd(c.deposit)} deposit comes back.` : `You LOSE your ${usd(c.deposit)} deposit.`} {c.depositReason} What you have spent on reports and the appraisal is gone either way. This deal ends, and in
              this phase so does the game.
            </p>
          </ConfirmButton>
        </div>
      </Panel>
      <Panel
        title="Renegotiate the price"
        note="A reduction is granted only for something a report has found. A request without grounds, or a second request for the same thing, is refused and recorded. It has no further cost in this phase: reputation with brokers arrives in Phase 3."
      >
        <div className="fields">
          <label>
            Reduction asked for ($) <input name="retradeAmount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          {c.availableFindings.map((id) => (
            <label key={id} className="check">
              <input type="checkbox" checked={findings.includes(id)} onChange={(e) => setFindings(e.target.checked ? [...findings, id] : findings.filter((x) => x !== id))} /> Cite: {FINDING_LABELS[id] ?? id}
            </label>
          ))}
        </div>
        {c.availableFindings.length === 0 ? <p className="note">None of the reports you hold gives you grounds yet.</p> : null}
        <button
          type="button"
          onClick={() =>
            game.perform({
              type: "requestPriceReduction",
              amount: numberOr(amount, 0),
              findings,
            })
          }
        >
          Ask the seller
        </button>
      </Panel>
      <Panel title="Closing" note="Final sources and uses. No tax or rent prorations are made in this phase.">
        <table className="results">
          <tbody>
            <Row label="Purchase price">{usd(f.price)}</Row>
            <Row label="Closing costs" detail="Title, escrow, legal, recording: an assumed share of price">
              {usd(f.closingCosts)} <FigureTag id="slc.bank-loan.third-party-closing-costs" />
            </Row>
            <Row label="Lender's fee">{usd(f.loanFee)}</Row>
            <Row label="Total uses">{usd(f.uses)}</Row>
            <Row label="Loan" detail={view.loan.commitment ? "As committed by the bank" : "No commitment yet: closing today would be all cash"}>
              {usd(f.loanAmount)}
            </Row>
            <Row label="Seller credits">{usd(f.credit)}</Row>
            <Row label="Earnest money already in escrow">{usd(f.deposit)}</Row>
            <Row label="Cash you must bring" detail="Uses less loan, credits and deposit">
              {usd(f.cashDue)}
            </Row>
            <Row label="Cash you have">{usd(view.status.cash)}</Row>
          </tbody>
        </table>
        {short > 0 ? <p className="error">You are {usd(short)} short of what closing needs.</p> : null}
        <ConfirmButton label="Close the purchase" disabled={view.status.date !== c.closingDate} onConfirm={() => game.perform({ type: "close" })}>
          <p>
            You pay <strong>{usd(f.cashDue)}</strong> from your cash and borrow <strong>{usd(f.loanAmount)}</strong> with a full personal guarantee. You will have {usd(view.status.cash - f.cashDue)} left, against overhead of $3,000 a month.
            This cannot be undone: to leave the property afterwards you must sell it.
          </p>
        </ConfirmButton>
        {view.status.date !== c.closingDate ? <p className="note">Closing is on {c.closingDate}. Advance time to that day.</p> : null}
      </Panel>
    </>
  );
}

function LoanPanel({ game, view }: { game: GameApi; view: GameView }) {
  const t = view.loan.terms;
  const [amount, setAmount] = useState("");
  const underContract = view.contract !== null && view.owned === null;
  return (
    <Panel title={view.loan.bankName} note="One bank loan is available in this phase. Its terms come from national broker sites, not from a Salt Lake City bank: fine for play, not for a real deal.">
      <table className="results">
        <tbody>
          <Row label="Interest rate, fixed">
            {percent(t.annualRate, 2)} <FigureTag id="slc.bank-loan.rate" />
          </Row>
          <Row label="Amortization">
            {t.amortizationYears} years <FigureTag id="slc.bank-loan.amortization" />
          </Row>
          <Row label="Term, then the balance is due">
            {t.termYears} years <FigureTag id="slc.bank-loan.term" />
          </Row>
          <Row label="Largest loan to value">
            {percent(t.maxLtv, 0)} <FigureTag id="slc.bank-loan.max-ltv" />
          </Row>
          <Row label="Least coverage of payments by the bank's NOI">
            {t.minDscr.toFixed(2)}x <FigureTag id="slc.bank-loan.min-dscr" />
          </Row>
          <Row label="Fee">
            {percent(t.feeRate, 1)} of the loan <FigureTag id="slc.bank-loan.origination-fee" />
          </Row>
          <Row label="Prepayment charge, years 1, 2, 3">
            {t.prepaymentByYear.map((r) => percent(r, 0)).join(", ")} <FigureTag id="slc.bank-loan.prepay-year1" />
          </Row>
        </tbody>
      </table>
      <p className="note">{view.loan.quoteReceived ? "The bank's quote is in your documents. Read how the amount is set." : "Ask for a quote under Tasks to see how the bank would size the loan."}</p>
      {view.loan.application ? (
        <p>
          Applied {view.loan.application.appliedOn} for {usd(view.loan.application.requested)}.{" "}
          {view.loan.commitment ? `The bank committed ${usd(view.loan.commitment.amount)} on ${view.loan.commitment.receivedOn}. The appraisal was ${usd(view.loan.commitment.appraisedValue)}.` : "No answer yet."}
        </p>
      ) : (
        <>
          <div className="fields">
            <label>
              Loan amount to apply for ($) <input name="loanAmount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
          </div>
          <ConfirmButton
            label="Apply for the loan"
            disabled={!underContract}
            onConfirm={() =>
              game.perform({
                type: "applyForLoan",
                amount: numberOr(amount, 0),
              })
            }
          >
            <p>You pay the bank's appraisal fee now and it is not refunded. The bank answers in about three weeks, and may commit to less than you ask. You can apply once.</p>
          </ConfirmButton>
          {!underContract ? (
            <p className="error" role="status">
              <strong>The Apply button is grey because you are not under contract yet.</strong> A bank takes an application only once the seller has accepted an offer. Make your offer on the Offer and contract tab first. You can ask for a
              quote before that, on the Tasks tab, and put the loan amount you plan to ask for in your underwriting.
            </p>
          ) : null}
        </>
      )}
    </Panel>
  );
}

function StageRail({ stage }: { stage: GameView["stage"] }) {
  const at = STAGES.indexOf(stage);
  if (at < 0) {
    return (
      <p className="stage-ended" role="status">
        <Chip tone="risk">Ended</Chip> {stage}
      </p>
    );
  }
  return (
    <ol className="stage-rail" aria-label="Stage of the deal">
      {STAGES.map((s, i) => (
        <li key={s} data-state={i < at ? "past" : i === at ? "now" : "ahead"} aria-current={i === at ? "step" : undefined}>
          <span className="stage-dot" />
          {s}
        </li>
      ))}
    </ol>
  );
}

export function DealDesk({ game, view, tab, onTab }: { game: GameApi; view: GameView; tab: DeskTab; onTab: (tab: DeskTab) => void }) {
  const negotiating = view.contract === null && view.owned === null && view.outcome === null;
  const cover = photosFor(view.listing.id)[0];
  return (
    <>
      <header className="desk-head">
        <div className="desk-title">
          {cover ? <img src={cover.src} alt="" /> : null}
          <div>
            <p className="om-kicker">Deal Desk</p>
            <h2>{view.listing.name}</h2>
            <p className="note">{view.listing.address}</p>
          </div>
          <dl className="desk-facts">
            {view.listing.askingPrice ? (
              <div>
                <dt>Asking</dt>
                <dd>{usd(view.listing.askingPrice)}</dd>
              </div>
            ) : null}
            {view.listing.units ? (
              <div>
                <dt>Units</dt>
                <dd>{view.listing.units}</dd>
              </div>
            ) : null}
            <div>
              <dt>Stage</dt>
              <dd>{view.stage}</dd>
            </div>
          </dl>
        </div>
        <StageRail stage={view.stage} />
        <nav aria-label="Deal desk sections">
          {TABS.map((t) => (
            <button key={t} type="button" aria-current={tab === t} onClick={() => onTab(t)}>
              {t}
              {t === "Documents" ? ` (${view.documents.length})` : ""}
            </button>
          ))}
        </nav>
      </header>
      {tab === "Overview" ? <Overview view={view} go={onTab} /> : null}
      {tab === "Documents" ? <Documents view={view} /> : null}
      {tab === "Tasks" ? <Tasks game={game} view={view} /> : null}
      {tab === "Underwriting" ? <Underwriting game={game} view={view} /> : null}
      {tab === "Offer and contract" ? (
        <>
          {negotiating ? <OfferForm game={game} view={view} /> : null}
          <OfferHistory game={game} view={view} />
          {view.contract && !view.owned ? <ContractPanel game={game} view={view} /> : null}
          {negotiating ? (
            <ConfirmButton label="Pass on this deal" onConfirm={() => game.perform({ type: "walkAway" })}>
              <p>You stop pursuing this property. In this phase there is only one deal, so the game ends here.</p>
            </ConfirmButton>
          ) : null}
          {view.owned ? <p className="note">You closed on {view.owned.closedOn}. The closing statement is in your documents, and the property is in your Portfolio.</p> : null}
        </>
      ) : null}
      {tab === "Loan" ? <LoanPanel game={game} view={view} /> : null}
    </>
  );
}
