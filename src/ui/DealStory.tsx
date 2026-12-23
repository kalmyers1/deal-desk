/**
 * The whole deal on one line: the player's cash from the first day to today,
 * with each milestone marked. It answers "where did it start and where did it
 * end" at a glance.
 *
 * Cash is the running sum of the cash ledger, the same definition the Journal
 * and the status bar use. Nothing here is an estimate or a forecast.
 */
import { parseDate, toDayNumber } from "../engine";
import type { GameView } from "../game";
import { usd } from "./format";
import { Panel } from "./widgets";

const WIDTH = 1000;
const HEIGHT = 260;
const LEFT = 8;
const RIGHT = 8;
const TOP = 62;
const BOTTOM = 34;

export function DealStory({ view }: { view: GameView }) {
  const entries = view.ledger.filter((e) => e.account === "cash");
  if (entries.length === 0) return null;
  const day = (date: string) => toDayNumber(parseDate(date));
  const first = day(entries[0]!.date);
  const last = Math.max(day(view.status.date), first + 1);

  // One point per day on which cash moved: the balance at the end of that day.
  const points: { day: number; cash: number }[] = [];
  let cents = 0;
  for (const e of entries) {
    cents += e.cents;
    const d = day(e.date);
    const tail = points[points.length - 1];
    if (tail && tail.day === d) tail.cash = cents / 100;
    else points.push({ day: d, cash: cents / 100 });
  }
  const start = points[0]!;
  const now = { day: last, cash: view.status.cash };
  const high = Math.max(...points.map((p) => p.cash), now.cash, 1);
  const low = Math.min(...points.map((p) => p.cash), now.cash, 0);
  const x = (d: number) => LEFT + ((d - first) / (last - first)) * (WIDTH - LEFT - RIGHT);
  const y = (cash: number) => TOP + (1 - (cash - low) / (high - low)) * (HEIGHT - TOP - BOTTOM);

  // Cash holds its level until the next entry, so the line is drawn in steps.
  let path = `M ${x(start.day).toFixed(1)} ${y(start.cash).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) path += ` H ${x(points[i]!.day).toFixed(1)} V ${y(points[i]!.cash).toFixed(1)}`;
  path += ` H ${x(now.day).toFixed(1)}`;

  const signedOn = view.contract?.signedOn ?? view.offers.find((o) => o.response.kind === "accept")?.date ?? null;
  const milestones = [
    { date: entries[0]!.date, label: "Start" },
    ...(signedOn ? [{ date: signedOn, label: "Under contract" }] : []),
    ...(view.owned ? [{ date: view.owned.closedOn, label: "Bought" }] : []),
    ...(view.sale ? [{ date: view.sale.closedOn, label: "Sold" }] : []),
  ].filter((m) => day(m.date) >= first && day(m.date) <= last);

  return (
    <Panel title="The deal so far" note="Your cash from the first day to today. It moves only when the ledger does.">
      <figure className="chart">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Line chart of your cash from ${entries[0]!.date} to ${view.status.date}. It started at ${usd(start.cash)} and is ${usd(now.cash)} now.`}>
          {low < 0 ? <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(0)} y2={y(0)} className="chart-zero" /> : null}
          {milestones.map((m, i) => (
            <g key={m.label}>
              <line x1={x(day(m.date))} x2={x(day(m.date))} y1={20 + (i % 3) * 16} y2={HEIGHT - BOTTOM} className="chart-mark" />
              <text x={x(day(m.date))} y={14 + (i % 3) * 16} textAnchor={x(day(m.date)) > WIDTH - 120 ? "end" : "start"} className="chart-label chart-milestone">
                {m.label}
              </text>
            </g>
          ))}
          <path d={path} className="chart-line" />
          <circle cx={x(start.day)} cy={y(start.cash)} r="5" className="chart-dot" />
          <circle cx={x(now.day)} cy={y(now.cash)} r="5" className="chart-dot" />
          <text x={LEFT} y={HEIGHT - 10} className="chart-label">
            {entries[0]!.date}
          </text>
          <text x={WIDTH - RIGHT} y={HEIGHT - 10} textAnchor="end" className="chart-label">
            {view.status.date}
          </text>
        </svg>
        <figcaption className="story-ends">
          <span>
            Started with <strong>{usd(start.cash)}</strong>
          </span>
          {milestones.slice(1).map((m) => (
            <span key={m.label}>
              {m.label} {m.date}
            </span>
          ))}
          <span>
            {view.outcome ? "Ended" : "Today"} with <strong>{usd(now.cash)}</strong>
          </span>
        </figcaption>
      </figure>
    </Panel>
  );
}
