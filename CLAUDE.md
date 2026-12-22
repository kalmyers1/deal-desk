# Deal Desk

A single-player real estate deal simulation. The master specification is `docs/SPEC.md`. **Read all of it before writing code.** Where `DECISIONS.md` settles something the spec left open or got wrong, `DECISIONS.md` wins.

`docs/SPEC.md` mirrors the copy in the project's shared files (`SPEC.md`). Change both together.

## Rules (from SPEC section 0)

1. **Build one phase at a time.** At the end of a phase, run its acceptance checks, report results honestly, and stop. Wait for Kal's approval before the next phase.
2. **Financial correctness outranks everything else.** Never change an expected test value to make a test pass. If an expected value looks wrong, stop and show the math.
3. **Don't fake it.** No placeholder numbers that look real, no buttons that do nothing. If something isn't built, hide it or label it "Not built yet."
4. **Every market number, tax rate, loan term and zoning rule lives in a data file** under `/data`, never in code, with a source, date and status. Never invent a source.
5. **Don't add features that aren't in the spec.** Put ideas in `IDEAS.md`.
6. **Ask Kal only when an answer would change the architecture or the finance.** Otherwise choose, and record it in `DECISIONS.md`.
7. Keep `PROGRESS.md` current so a new session can pick up the work.

Kal is a finance and real estate student, not a professional developer. Explain decisions in plain English.

## Commands

Needs Node.js 22.12 or newer.

| Command | What it does |
|---|---|
| `npm install` | One-time setup |
| `npm run dev` | Start the game in the browser |
| `npm test` | Run all tests once |
| `npm run check` | Type check, lint, layer rules and tests. Run before calling anything done. |
| `npm run lint` | Lint and layer rules only |
| `npm run e2e` | Builds the app and plays the whole deal in Chrome by the Excel route. Needs Chrome and LibreOffice. |
| `npm run build` | Production build into `dist/` |

## Layout and layer rules

```
src/engine   Pure finance functions. No React, no randomness, no system clock. Imports nothing else.
src/schema   Shapes of the data files. Imports nothing else.
src/sim      World, market, characters, TRUTH. Seeded randomness only. May import engine, schema.
src/game     Player state, actions, ledger, KNOWLEDGE. May import sim, engine, schema.
src/excel    Export and import. May import game, engine, schema. Never sim.
src/ui       Screens. May import game, excel, engine, schema. Never sim.
data/        Market data, finance data, tuning values. JSON, checked against src/schema.
tests/       Vitest tests.
```

`npm run lint` and `tests/layers.test.ts` fail on any import that breaks these rules.

Two narrower rules since Phase 2: screens and the Excel layer import the game only through `src/game/index.ts` (`newSession`, `act`, `view`, `toSave`, `fromSave`), and only `src/sim` may read `data/deals/`, which holds hidden facts. The game state is opaque to screens: they get `view(session)`, a frozen copy of what the player knows, and change it only with `act(session, action)`. A save is the seed plus the list of actions.

Do not print a deal's hidden facts in chat, commit messages or PROGRESS.md: Kal is the player. They go in `docs/SPOILERS_PHASE2.md`.

Write code files with the editor's write tool, not shell heredocs.

## The rules that must never be broken

- **Truth and knowledge are separate.** `PropertyTruth` (src/sim) is what is real. Screens and the Excel export receive only views from `buildPropertyView` in `src/game/knowledge.ts`. That function is the one door: do not add a second. `tests/truthBoundary.test.ts` is the canary test and must be extended to every new view.
- **One engine.** Underwriting, Excel checking, actual results and post-mortems call the same functions. Never write a second version of a calculation, least of all in a screen.
- **Deterministic.** Same seed and same actions give the same world. Use the named streams in `src/sim/rng.ts`. `Date` and `Math.random` are lint errors outside `src/ui`.
- **Cash ledger.** Every dollar that moves is a dated ledger entry. Balances are computed from it. Sources equal uses at every closing.
- **Golden tests** (SPEC section 17) are written before the code they test and their expected values are never edited to pass. They live in `src/engine/selfcheck/goldenCases.ts`. New cases go in `newCases.ts` with a hand derivation and await Kal's check (D-009).
- **Every IRR carries its timing** (annual or monthly) and is never displayed without it (D-002, D-016).
