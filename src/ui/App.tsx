/** The app shell: the always-visible status bar, time controls, and the pages. */
import { useState } from "react";
import { daysBetween, parseDate } from "../engine";
import type { GameView } from "../game";
import { DataSourcesPage } from "./DataSourcesPage";
import { DealDesk } from "./DealDesk";
import { usd } from "./format";
import { JournalPage } from "./JournalPage";
import { MomentCard, momentBetween } from "./moments";
import type { Moment } from "./moments";
import { NeighborhoodPage } from "./NeighborhoodPage";
import { nextStep } from "./nextStep";
import type { DeskTab, Go, PageName } from "./nextStep";
import { PortfolioPage } from "./PortfolioPage";
import { TestPage } from "./TestPage";
import { useGame } from "./useGame";
import type { GameApi } from "./useGame";
import { ConfirmButton, download, Panel } from "./widgets";

const PAGES: readonly PageName[] = ["Neighborhood", "Deal Desk", "Portfolio", "Journal", "Data sources", "Settings", "Engine test page"];
type Page = PageName;

const NOT_BUILT = [
  {
    name: "Capital",
    purpose: "Several lenders, investors and waterfalls.",
    phase: 5,
  },
  {
    name: "Research",
    purpose: "Comps and market data you have to go and get.",
    phase: 3,
  },
  {
    name: "Inbox",
    purpose: "Messages from brokers, lenders, investors and the city.",
    phase: 3,
  },
] as const;

/** What changed with the last action, worked out from the two views. Shown once, then replaced. */
interface News {
  readonly id: number;
  readonly moment: Moment | null;
  readonly cashChange: number;
  readonly items: readonly {
    readonly tone: "info" | "risk" | "done";
    readonly text: string;
  }[];
}

function newsBetween(before: GameView, after: GameView, id: number): News {
  const items: News["items"][number][] = [];
  if (before.seed !== after.seed) return { id, moment: null, cashChange: 0, items };
  if (after.stage !== before.stage)
    items.push({
      tone: after.outcome && after.outcome !== "sold" ? "risk" : "done",
      text: `Stage: ${after.stage}`,
    });
  const held = new Set(before.documents.map((d) => d.document.id));
  for (const d of after.documents) if (!held.has(d.document.id)) items.push({ tone: "info", text: `Received: ${d.document.title}` });
  return { id, moment: momentBetween(before, after), cashChange: after.status.cash - before.status.cash, items };
}

function StatusBar({ game, view, news, moment, onGo, onDismiss }: { game: GameApi; view: GameView; news: News | null; moment: Moment | null; onGo: (go: Go) => void; onDismiss: () => void }) {
  const s = view.status;
  const over = view.outcome !== null;
  const step = nextStep(view);
  const daysLeft = s.nextDeadline ? daysBetween(parseDate(s.date), parseDate(s.nextDeadline.date)) : null;
  return (
    <>
      <section className="statusbar" aria-label="Status">
        <div className="hud">
          <div className="hud-tile hud-date">
            <span className="hud-label">Date</span>
            <span className="hud-value" data-testid="date">
              {s.date}
            </span>
            <div className="actions" aria-label="Time controls">
              <button type="button" disabled={over} onClick={() => game.perform({ type: "advance", to: "day" })}>
                Next day
              </button>
              <button type="button" disabled={over} onClick={() => game.perform({ type: "advance", to: "event" })}>
                Next event
              </button>
              <button type="button" disabled={over} onClick={() => game.perform({ type: "advance", to: "month" })}>
                Next month
              </button>
            </div>
          </div>
          <div className="hud-tile hud-cash">
            <span className="hud-label">Cash</span>
            <span className="hud-value" data-testid="cash">
              {usd(s.cash)}
            </span>
            <span className="hud-sub">
              In escrow: {usd(s.committedCash)}
              {news && news.cashChange !== 0 ? (
                <span key={news.id} className="hud-change" data-direction={news.cashChange > 0 ? "in" : "out"}>
                  {" "}
                  {news.cashChange > 0 ? "+" : "-"}
                  {usd(Math.abs(news.cashChange))} just now
                </span>
              ) : null}
            </span>
          </div>
          <div className="hud-tile">
            <span className="hud-label">Monthly burn</span>
            <span className="hud-value" title={s.burnBasis}>
              {s.monthlyBurn > 0 ? usd(s.monthlyBurn) : `${usd(-s.monthlyBurn)} gain`}
            </span>
            <span className="hud-sub">Months of cash: {s.monthsOfCash === null ? "not falling" : s.monthsOfCash.toFixed(0)}</span>
          </div>
          <div className="hud-tile hud-deadline" data-active={daysLeft !== null && daysLeft <= 30}>
            <span className="hud-label">Next deadline</span>
            {s.nextDeadline ? (
              <>
                <span className="hud-value">{daysLeft === 0 ? "Today" : daysLeft === 1 ? "Tomorrow" : `In ${daysLeft} days`}</span>
                <span className="hud-sub">
                  {s.nextDeadline.date}: {s.nextDeadline.label}
                </span>
              </>
            ) : (
              <>
                <span className="hud-value">None</span>
                <span className="hud-sub">Nothing has a date on it yet</span>
              </>
            )}
          </div>
        </div>
        <p className="hud-foot">
          {s.burnBasis} Attention: {s.attention.charAt(0).toLowerCase()}
          {s.attention.slice(1)}.
        </p>
        {view.blockers.length ? (
          <ul className="blockers" role="status">
            {view.blockers.map((b) => (
              <li key={b}>Time is stopped: {b}</li>
            ))}
          </ul>
        ) : null}
      </section>
      <section className="below-bar" aria-label="Next step and news">
        <div className="next-step" role="status" aria-label="Next step">
          <span className="next-label">Next step</span>
          <div>
            <strong>{step.title}</strong>
            {step.detail ? <span className="detail">{step.detail}</span> : null}
          </div>
          {step.go ? (
            <button type="button" className="primary" onClick={() => onGo(step.go!)}>
              {step.go.label}
            </button>
          ) : null}
        </div>
        {news && moment ? <MomentCard key={news.id} moment={moment} onGo={onGo} onDismiss={onDismiss} /> : null}
        {news && news.items.length && !moment ? (
          <ul key={news.id} className="news" aria-label="What just happened">
            {news.items.map((n) => (
              <li key={n.text} data-tone={n.tone}>
                {n.text}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}

function StartPage({ game }: { game: GameApi }) {
  const [seed, setSeed] = useState("first-game");
  return (
    <>
      <section className="hero" aria-label="Deal Desk">
        <p className="om-kicker">Salt Lake City. One building. Your money.</p>
        <h2>Find it, underwrite it, buy it, live with it.</h2>
        <p>You read what the broker sends, check what you can, build your own model, make an offer, borrow, close, operate and sell. Then the game shows you what was true all along.</p>
      </section>
      <section className="notice" aria-label="Fiction notice">
        <strong>This is a game, not an investment tool.</strong> Every property, person and company in it is fictional. Nothing here describes a real building as being for sale, distressed or contaminated.
      </section>
      <Panel
        title="New game"
        note="Phase 2: one apartment deal, one bank loan. You start with $750,000 and overhead of $3,000 a month. Every market figure behind the deal is listed under Data sources with its source, and marked where it is an assumption that has not been approved."
      >
        <div className="fields">
          <label>
            Seed <input name="seed" value={seed} onChange={(e) => setSeed(e.target.value)} />
          </label>
        </div>
        <p className="note">The seed fixes how the market moves after you buy. The same seed and the same decisions always give the same game.</p>
        <button type="button" className="primary" disabled={seed.trim() === ""} onClick={() => game.start(seed.trim())}>
          Start a new game
        </button>
        <LoadSave game={game} />
      </Panel>
      <NotBuilt />
    </>
  );
}

function NotBuilt() {
  return (
    <Panel title="Not built yet">
      <table>
        <tbody>
          {NOT_BUILT.map((area) => (
            <tr key={area.name}>
              <th scope="row">{area.name}</th>
              <td>{area.purpose}</td>
              <td className="status">Phase {area.phase}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function LoadSave({ game }: { game: GameApi }) {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="fields">
      <label>
        Load a save file{" "}
        <input
          type="file"
          name="saveFile"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void file
              .text()
              .then((text) => setMessage(game.load(JSON.parse(text)) ? "Loaded." : "That file could not be loaded."))
              .catch(() => setMessage("That file is not a Deal Desk save."));
            e.target.value = "";
          }}
        />
      </label>
      {message ? <p className="note">{message}</p> : null}
    </div>
  );
}

function Settings({ game, view }: { game: GameApi; view: GameView }) {
  return (
    <>
      <Panel title="Save" note="The game saves in this browser after every action. A save file is the seed and the list of your actions; loading it replays them, so it always gives the same game.">
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              const save = game.save();
              if (save)
                download(
                  `deal-desk-save-${view.seed}.json`,
                  new Blob([JSON.stringify(save)], {
                    type: "application/json",
                  }),
                );
            }}
          >
            Export save file
          </button>
        </div>
        <LoadSave game={game} />
        <p className="note">Seed: {view.seed}</p>
      </Panel>
      <Panel title="Underwriting route" note="The game expects you to build the model in Excel and import your numbers. The in-game model is an override.">
        <label className="check">
          <input
            type="checkbox"
            name="inGameModel"
            checked={view.settings.inGameModel}
            onChange={(e) =>
              game.perform({
                type: "setInGameModel",
                allowed: e.target.checked,
              })
            }
          />{" "}
          Allow the in-game model
        </label>
        <p className="note">What you give up: with the in-game model the engine does the arithmetic, so the game cannot check your modelling and the journal records that the version was not built by you.</p>
      </Panel>
      <Panel title="Start over">
        <ConfirmButton label="Abandon this game" onConfirm={game.abandon}>
          <p>The saved game in this browser is deleted. Export a save file first if you want to keep it.</p>
        </ConfirmButton>
      </Panel>
      <NotBuilt />
    </>
  );
}

export function App() {
  const game = useGame();
  const [page, setPage] = useState<Page>("Neighborhood");
  const [deskTab, setDeskTab] = useState<DeskTab>("Overview");
  const view = game.view;
  // What changed with the last action: kept beside the view it was worked out from.
  const [seen, setSeen] = useState<{
    view: GameView | null;
    news: News | null;
  }>({ view, news: null });
  if (seen.view !== view)
    setSeen({
      view,
      news: seen.view && view ? newsBetween(seen.view, view, (seen.news?.id ?? 0) + 1) : null,
    });
  const [dismissed, setDismissed] = useState(0);
  const moment = seen.view === view && seen.news && seen.news.id !== dismissed ? seen.news.moment : null;
  const pages = view ? PAGES : (["Engine test page"] as const);
  const showEngine = page === "Engine test page";
  const go = (target: Go) => {
    if (target.kind === "advance") {
      game.perform({ type: "advance", to: "event" });
      return;
    }
    setPage(target.page);
    if (target.tab) setDeskTab(target.tab);
  };
  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <h1>Deal Desk</h1>
          <p className="tagline">A real estate deal simulation set in Salt Lake City. Fictional properties, people and companies.</p>
        </div>
        <nav aria-label="Pages">
          {!view ? (
            <button type="button" aria-current={!showEngine} onClick={() => setPage("Neighborhood")}>
              Start
            </button>
          ) : null}
          {pages.map((p) => (
            <button key={p} type="button" aria-current={page === p} onClick={() => setPage(p)}>
              {p}
            </button>
          ))}
        </nav>
      </header>
      {game.error ? (
        <div className="error" role="alert">
          {game.error}{" "}
          <button type="button" onClick={game.dismissError}>
            Dismiss
          </button>
        </div>
      ) : null}
      {view && !showEngine ? <StatusBar game={game} view={view} news={seen.view === view ? seen.news : null} moment={moment} onGo={go} onDismiss={() => setDismissed(seen.news?.id ?? 0)} /> : null}
      <div className="page" key={page}>
        {showEngine ? (
          <TestPage />
        ) : game.loading ? (
          <p className="note">Loading.</p>
        ) : !view ? (
          <StartPage game={game} />
        ) : page === "Neighborhood" ? (
          <NeighborhoodPage
            view={view}
            onOpen={() => {
              setPage("Deal Desk");
              setDeskTab("Overview");
            }}
          />
        ) : page === "Deal Desk" ? (
          <DealDesk game={game} view={view} tab={deskTab} onTab={setDeskTab} />
        ) : page === "Portfolio" ? (
          <PortfolioPage game={game} view={view} />
        ) : page === "Journal" ? (
          <JournalPage view={view} />
        ) : page === "Data sources" ? (
          <DataSourcesPage />
        ) : (
          <Settings game={game} view={view} />
        )}
      </div>
    </main>
  );
}
