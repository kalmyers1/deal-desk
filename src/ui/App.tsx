/** Phase 0 start screen. Every area is labelled honestly: nothing here pretends to work. */

const AREAS = [
  { name: "Map", purpose: "Find listed deals, comps and development sites.", phase: 2 },
  { name: "Deal Desk", purpose: "Documents, underwriting, email and deadlines for one deal.", phase: 2 },
  { name: "Portfolio", purpose: "Assets you own and how they are performing.", phase: 2 },
  { name: "Capital", purpose: "Lenders, investors, loans and waterfalls.", phase: 5 },
  { name: "Research", purpose: "Market data you have obtained, with its source and date.", phase: 3 },
  { name: "Inbox", purpose: "Messages from brokers, lenders, investors and the city.", phase: 3 },
  { name: "Journal", purpose: "Your locked underwriting, reasons and post-mortems.", phase: 3 },
] as const;

export function App() {
  return (
    <main className="shell">
      <header>
        <h1>Deal Desk</h1>
        <p className="tagline">A real estate deal simulation set in Salt Lake City.</p>
      </header>

      <section className="notice" aria-label="Fiction notice">
        <strong>This is a game, not an investment tool.</strong> Every property, person and company in it is
        fictional. Nothing here describes a real building as being for sale, distressed or contaminated.
      </section>

      <section aria-label="Build status">
        <h2>Build status</h2>
        <p>
          Phase 0 (foundation) is in place: the project starts, tests itself, and holds its data rules. There is no
          financial model and no game yet. The financial engine is Phase 1.
        </p>
      </section>

      <section aria-label="Game areas">
        <h2>Areas</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Area</th>
              <th scope="col">What it will do</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {AREAS.map((area) => (
              <tr key={area.name}>
                <th scope="row">{area.name}</th>
                <td>{area.purpose}</td>
                <td className="status">Not built yet (Phase {area.phase})</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
