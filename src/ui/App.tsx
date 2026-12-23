/** The app shell: the always-visible status bar, time controls, and the pages. */
import { useState } from "react";
import type { GameView } from "../game";
import { DataSourcesPage } from "./DataSourcesPage";
import { DealDesk } from "./DealDesk";
import { usd } from "./format";
import { JournalPage } from "./JournalPage";
import { NeighborhoodPage } from "./NeighborhoodPage";
import { PortfolioPage } from "./PortfolioPage";
import { TestPage } from "./TestPage";
import { useGame } from "./useGame";
import type { GameApi } from "./useGame";
import { ConfirmButton, download, Panel } from "./widgets";

const PAGES = ["Neighborhood", "Deal Desk", "Portfolio", "Journal", "Data sources", "Settings", "Engine test page"] as const;
type Page = (typeof PAGES)[number];

const NOT_BUILT = [
  { name: "Capital", purpose: "Several lenders, investors and waterfalls.", phase: 5 },
  { name: "Research", purpose: "Comps and market data you have to go and get.", phase: 3 },
  { name: "Inbox", purpose: "Messages from brokers, lenders, investors and the city.", phase: 3 },
] as const;

function StatusBar({ game, view }: { game: GameApi; view: GameView }) {
  const s = view.status;
  const over = view.outcome !== null;
  return (
    <section className="statusbar" aria-label="Status">
      <dl>
        <div>
          <dt>Date</dt>
          <dd data-testid="date">{s.date}</dd>
        </div>
        <div>
          <dt>Cash</dt>
          <dd data-testid="cash">{usd(s.cash)}</dd>
        </div>
        <div>
          <dt>Committed</dt>
          <dd>{usd(s.committedCash)}</dd>
        </div>
        <div>
          <dt>Monthly burn</dt>
          <dd title={s.burnBasis}>{s.monthlyBurn > 0 ? usd(s.monthlyBurn) : `${usd(-s.monthlyBurn)} gain`}</dd>
        </div>
        <div>
          <dt>Months of cash</dt>
          <dd>{s.monthsOfCash === null ? "Not falling" : s.monthsOfCash.toFixed(0)}</dd>
        </div>
        <div>
          <dt>Next deadline</dt>
          <dd>{s.nextDeadline ? `${s.nextDeadline.date}: ${s.nextDeadline.label}` : "None"}</dd>
        </div>
        <div>
          <dt>Attention</dt>
          <dd>{s.attention}</dd>
        </div>
      </dl>
      <p className="detail">{s.burnBasis}</p>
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
      {view.blockers.length ? (
        <ul className="blockers" role="status">
          {view.blockers.map((b) => (
            <li key={b}>Time is stopped: {b}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function StartPage({ game }: { game: GameApi }) {
  const [seed, setSeed] = useState("first-game");
  return (
    <>
      <section className="notice" aria-label="Fiction notice">
        <strong>This is a game, not an investment tool.</strong> Every property, person and company in it is fictional. Nothing here describes a real building as being for sale, distressed or contaminated.
      </section>
      <Panel title="New game" note="Phase 2: one apartment deal, one bank loan. You start with $750,000 and overhead of $3,000 a month. Every market figure behind the deal is listed under Data sources with its source, and marked where it is an assumption that has not been approved.">
        <div className="fields">
          <label>
            Seed <input name="seed" value={seed} onChange={(e) => setSeed(e.target.value)} />
          </label>
        </div>
        <p className="note">The seed fixes how the market moves after you buy. The same seed and the same decisions always give the same game.</p>
        <button type="button" disabled={seed.trim() === ""} onClick={() => game.start(seed.trim())}>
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
              if (save) download(`deal-desk-save-${view.seed}.json`, new Blob([JSON.stringify(save)], { type: "application/json" }));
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
          <input type="checkbox" name="inGameModel" checked={view.settings.inGameModel} onChange={(e) => game.perform({ type: "setInGameModel", allowed: e.target.checked })} /> Allow the in-game model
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
  const view = game.view;
  const pages = view ? PAGES : (["Engine test page"] as const);
  const showEngine = page === "Engine test page";
  return (
    <main className="shell">
      <header>
        <h1>Deal Desk</h1>
        <p className="tagline">A real estate deal simulation set in Salt Lake City. Fictional properties, people and companies.</p>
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
      {view && !showEngine ? <StatusBar game={game} view={view} /> : null}
      {showEngine ? (
        <TestPage />
      ) : game.loading ? (
        <p className="note">Loading.</p>
      ) : !view ? (
        <StartPage game={game} />
      ) : page === "Neighborhood" ? (
        <NeighborhoodPage view={view} onOpen={() => setPage("Deal Desk")} />
      ) : page === "Deal Desk" ? (
        <DealDesk game={game} view={view} />
      ) : page === "Portfolio" ? (
        <PortfolioPage game={game} view={view} />
      ) : page === "Journal" ? (
        <JournalPage view={view} />
      ) : page === "Data sources" ? (
        <DataSourcesPage />
      ) : (
        <Settings game={game} view={view} />
      )}
    </main>
  );
}
