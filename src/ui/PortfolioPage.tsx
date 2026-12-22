/** Portfolio: the property you own, month by month, and the decision to sell. */
import type { GameView } from "../game";
import { usd } from "./format";
import type { GameApi } from "./useGame";
import { ConfirmButton, Panel, Row } from "./widgets";

export function PortfolioPage({ game, view }: { game: GameApi; view: GameView }) {
  const owned = view.owned;
  if (!owned) return <p className="note">You do not own anything yet. A property appears here when you close on it.</p>;
  const sale = view.sale;
  const rows = owned.statements;
  const total = (key: "income" | "noi" | "capital" | "cashFlow") => rows.reduce((t, r) => t + r[key], 0);
  const outOfCash = view.blockers.some((b) => b.includes("out of cash"));
  return (
    <>
      <Panel title={view.listing.name}>
        <table className="results">
          <tbody>
            <Row label="Bought">{owned.closedOn} for {usd(owned.price)}</Row>
            <Row label="Months of operations so far">{owned.monthsOwned}</Row>
            <Row label="Loan balance" detail={owned.loanDueOn ? `Balance falls due ${owned.loanDueOn}. There is no refinancing in this phase, so you must sell before then.` : "No loan"}>
              {usd(owned.loanBalance)}
            </Row>
            <Row label="NOI to date">{usd(total("noi"))}</Row>
            <Row label="Cash flow to date, after loan payments and capital">{usd(total("cashFlow"))}</Row>
          </tbody>
        </table>
        {sale ? (
          <p>
            Sold {sale.closedOn} for {usd(sale.price)}
            {sale.forced ? " in a forced sale" : ""}. The post-mortem is in the Journal.
          </p>
        ) : owned.saleClosesOn ? (
          <p>
            {owned.forcedSale ? "Forced sale" : "Sale"} under way. It closes on the first of the month after {owned.saleClosesOn}.
          </p>
        ) : (
          <div className="actions">
            <button type="button" onClick={() => game.perform({ type: "askBrokerOpinion" })}>
              Ask the broker what it would sell for
            </button>
            {outOfCash ? (
              <ConfirmButton label="Start a forced sale" onConfirm={() => game.perform({ type: "forcedSale" })}>
                <p>You are out of cash. A forced sale closes in about a month, but buyers know you must sell and will pay less than the market price. After selling costs and the loan payoff you may still be short.</p>
              </ConfirmButton>
            ) : (
              <ConfirmButton label="Sell the property" disabled={owned.monthsOwned < owned.canListFromMonth} onConfirm={() => game.perform({ type: "sell" })}>
                <p>
                  The property goes to market and sells at the market price about two months from now. You will pay selling costs, repay the loan balance of about {usd(owned.loanBalance)}, and pay the bank's prepayment charge if you are in the first three years of the loan. Once listed, the sale cannot be called off. The game ends with the post-mortem.
                </p>
              </ConfirmButton>
            )}
            {owned.monthsOwned < owned.canListFromMonth ? <p className="note">In this phase you can list from month {owned.canListFromMonth} of ownership.</p> : null}
          </div>
        )}
      </Panel>
      <Panel title="Monthly statements" note="Actual results, from the ledger. NOI excludes loan payments and capital spending. The yearly reserve per unit is treated as spent on routine replacements; larger items such as building systems are charged on top of it.">
        {rows.length === 0 ? (
          <p className="note">Operations start {owned.firstMonth}. The first month's results post a month later.</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col" className="num">Income</th>
                  <th scope="col" className="num">Operating expenses</th>
                  <th scope="col" className="num">Property tax</th>
                  <th scope="col" className="num">Management</th>
                  <th scope="col" className="num">NOI</th>
                  <th scope="col" className="num">Capital</th>
                  <th scope="col" className="num">Loan interest</th>
                  <th scope="col" className="num">Loan principal</th>
                  <th scope="col" className="num">Cash flow</th>
                  <th scope="col">Events</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((r) => (
                  <tr key={r.month}>
                    <th scope="row">{r.month}</th>
                    <td className="num">{usd(r.income)}</td>
                    <td className="num">{usd(r.operatingExpenses)}</td>
                    <td className="num">{usd(r.propertyTax)}</td>
                    <td className="num">{usd(r.managementFee)}</td>
                    <td className="num">{usd(r.noi)}</td>
                    <td className="num">{usd(r.capital)}</td>
                    <td className="num">{usd(r.loanInterest)}</td>
                    <td className="num">{usd(r.loanPrincipal)}</td>
                    <td className="num">{usd(r.cashFlow)}</td>
                    <td>{r.notes.join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
