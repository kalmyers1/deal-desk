# Progress

## Where things stand

**Phase 0 (Foundation): approved by Kal, tagged `phase-0`.**
**Phase 1 (Financial engine): built. Report in `docs/PHASE1_REPORT.md`.**
**Phase 2 (One complete deal): built, awaiting Kal's play-through.** Kal approved the sourced loan and market figures, the rent growth path and six convention changes on December 22, 2026 (D-024). Phase 3 is not approved. Work has stopped here.

## Phase 2.5 (The neighborhood): step 1 of 4 merged; interface refresh awaiting Kal's review

Kal approved the plan on December 23, 2026 (D-025; SPEC section 18). Work happens on branch `claude/project-thread-wbjzja`, off `phase-2-one-deal`, so the copy on Kal's PC does not change until he approves a step.

| Step | Status |
|---|---|
| 1. The neighborhood is the main screen | **Built.** A 3D neighborhood replaces the flat map. The listed building is marked; clicking it, its label or the list opens the Deal Desk. "Full" and "Light" detail settings, a frame counter, three camera positions. The list works when 3D cannot start. |
| 2. The building shows what you know; steps with more feel; offering memorandum as a broker's package | Not started |
| 3. Offer to closing | Not started |
| 4. Hold, sale and ending | Not started |

**Interface refresh (D-026), built December 23, 2026, awaiting Kal's review.** Not one of the four steps: Kal asked for it after seeing step 1. Every screen has the new dark look. The status bar shows cash, the next deadline and a "Next step" line. The Deal Desk opens on an Overview with a stage rail and the road to an offer. The offer is shown as a letter. The offering memorandum has the standard sections and four AI-made photos, and opens over the whole window. Files: `src/ui/app.css`, `App.tsx`, `DealDesk.tsx`, `OfferingMemorandum.tsx`, `nextStep.ts`, `photos.ts`, `public/om/`, and the memorandum in `src/sim/firstDealDocuments.ts`. No view field was added, so the truth-boundary test did not need a new case. Checks: 261 tests and the 3 browser tests pass. Not checked: how it looks on Kal's screen size, and Excel-saved imports (unchanged).

**Second pass (D-027), built December 23, 2026, awaiting Kal's review.** The building on the map is drawn from the player's facts (`src/ui/scene/subject.ts`): window marks, a stage board, vans for things on the way. Moment cards (`src/ui/moments.tsx`) mark each step. The Portfolio has a cash-by-month chart. The scene drops to Light by itself under 30 frames a second. Checks: 264 tests (three new truth-boundary tests for the scene) and the 3 browser tests pass. Third pass, same day: the Journal opens with cash over the whole deal, and the map has a replay slider from the listing to the sale (`src/ui/scene/story.ts`). 265 tests and the 3 browser tests pass. Kal's PC measured 44 to 51 frames a second on Full in City view with the window in front, so the 30 floor is met. Not built: underwriting drawn against actual cash month by month, which needs the engine to produce the underwritten monthly cash and Kal's approval.

Checks for step 1: 260 tests pass (`npm run check`), and the browser tests pass (`npm run e2e`): the whole deal still plays through, the scene starts and draws, and the list opens the deal when 3D is blocked.

**Not verified:** the frame rate. The building machine has no graphics card. Kal must read the number on the Neighborhood page on his PC: the floor is 30 a second in the City view, the target 60.

What step 1 does not do, on purpose: the building is a plain shape, because the scene shows only what the player knows and at this stage that is a name. The streets are generated, not Salt Lake City's. Nothing rises or is renovated, because the one-deal game does not model that.

For step 2, the scene needs each apartment's status as the player knows it. That is a new view and must come through `buildPropertyView` and be added to `tests/truthBoundary.test.ts`.

## Phase 2 acceptance (SPEC section 21)

| Done when | Result |
|---|---|
| The player can finish it with the Excel route | Yes. `npm run e2e` plays the whole deal in Chrome: downloads the workbook from the page, fills the Submission sheet outside the game, re-saves it with LibreOffice, imports it through the file picker, and plays on to the post-mortem. Ending cash equals the scripted game's to the dollar. |
| Both traps are discoverable | Yes. Each has clues in documents the player receives before offering and a report or call that confirms it. Tests prove the clues are in those documents. |
| The ledger reconciles | Yes. Cash equals the sum of ledger entries to the cent at every step; sources equal uses at closing; each month's ledger postings equal the simulation's month. |
| Is it interesting? | **Kal's call.** The spec says to ask before building more. |

Tests: 256 pass (`npm run check`), plus the browser play-through. No golden or Phase 1 expected value was changed.

What Phase 2 contains: the deal and its documents (`src/sim`), the rules, ledger, bank, committee, model check and post-mortem (`src/game`), Excel export and import (`src/excel`), and the screens (`src/ui`): status bar with time controls, map, deal desk, portfolio, journal, data sources, settings and saves.

### Balance test, single deal (gate from D-014)
Full table in `docs/PHASE2_BALANCE.md`, rewritten on every test run. Buying the Phase 2 building at $1,100,000 with a $560,000 loan leaves $181,250. With $25,000 a year of dead-deal costs, cash runs out after 43 months of ownership. Without dead-deal costs, which is how the game plays today, it never runs out in 60 months. **The 200 seeds are not a range of outcomes**: they change only the market from year 2. What moves the answer is in the sensitivity table: dead-deal costs of $15,000 or $35,000 give 55 or 35 months; investing the full $600,000 gives 35; one $30,000 repair gives 35; all the bad cases together give 26.

### What is weak or unverified in Phase 2
- **Figures marked `assumed` are still unapproved**: operating costs per unit, closing and selling costs, and every report cost and lead time. The loan terms are approved for play but come from national broker sites, not a local bank.
- **The flat map was replaced by the 3D neighborhood in Phase 2.5**, which uses no outside map service.
- **Excel import is not tested on files saved by Excel, Google Sheets or Numbers.** Only LibreOffice and the library's own files.
- **The market after purchase is a stand-in**, so the "market" step of the post-mortem is driven by a simple yearly random path, and luck can be large against a small deal.
- **One deal has one right answer.** After one play-through the traps are known. Replay value arrives with the generator in Phase 3.
- **The committee's questions are built from templates**, picked from the player's numbers. A thin answer gets one follow-up; the answers are not graded.
- **One design question about what the first deal teaches** is at the end of the spoiler file, for Kal after he has played.
- **The required-return table (D-007) is still unapproved**, so the post-mortem never says whether a return was high enough, only how it compared with the forecast.
- **The advisor reviewed Phase 2 (D-023).** Four findings were fixed, and Kal approved a rent growth path that settles the fifth (D-024). Long-run vacancy and expense growth are researched but not approved.

The deal's hidden facts are in `docs/SPOILERS_PHASE2.md`. Do not read it before playing.

## Phase 1 acceptance

| Check | Result |
|---|---|
| All golden tests pass | G1 to G14: 51 of 51 expected values match, none edited |
| All property tests pass | 17 property and invariant tests, 300 random cases each where randomized |
| Report lists each expected and actual value | `docs/PHASE1_REPORT.md`, regenerated by every `npm test` |
| Plain test page | "Engine test page" in the app: ten calculators and a live self-check |

New cases N1 to N10 (38 values) also pass, but **await Kal's check of their derivations** (D-009). They cover the monthly preferred return, the tax-consistent price, interest-only and actual/360 loans, monthly timing, the multifamily statement, expense caps, the lease model and co-tenancy.

What Phase 1 contains: `src/engine` (money, day count, loans, sizing, IRR and NPV, deal projection, waterfall, lease arithmetic, the four-asset lease model, multifamily income, valuation and property tax, development measures, underwriting and sensitivity tables), `src/schema/underwriting.ts`, and the test page.

Two bugs were found by the property tests and fixed in the engine, neither touching an expected value: loan payments lost precision at near-zero rates, and waterfall totals netted a same-period contribution against a distribution.

Not in Phase 1 by decision D-001: industrial, retail and office property models (Phase 4). The save-and-replay property test needs the game layer and is added in Phase 2.

## Gates set by Kal (December 22, 2026)

Nothing researched under a gate is used in the game until Kal approves it. For every value: a range, a recommended value, a source and a date. Anything without a source is marked `assumed`.

| Gate | Must be done first | Status |
|---|---|---|
| Before Phase 2 | Research local bank terms for a small Salt Lake City apartment loan: rate, LTV, DSCR, amortization, term, recourse, fees. Open the original sources for the multifamily benchmarks. Research rents and operating expenses for small apartments. | Researched in a separate thread. **Not yet approved by Kal.** Phase 2 uses the figures flagged as such (D-018). |
| Before Phase 3 | The same for the remaining apartment lenders. Kal also approves the required-return table (D-007). | Not started |
| Before each Phase 4 module | The same for that asset type (industrial, then retail, then office). | Not started |
| Before Phase 5 | The same for investor return targets and terms. | Not started |
| In Phase 2 | Run a single-deal version of the Stage 1 balance test (D-014) and report months of cash remaining. | Done: `docs/PHASE2_BALANCE.md` |
| In Phase 3 | Run the full balance test across many seeds. | Not started |

## Open items

- **Before Phase 3:** Kal approves the required-return table (D-007).
- **Data:** nothing is `verified` yet. The 13 benchmark sources have not been opened. The Savills office link is on the firm's UK site and needs confirming. The MU zoning heights match the city's information sheet but have not been checked against the current code. Whether Utah's residential exemption needs a county application for rentals is not yet researched.
- **Still to research** (SPEC section 15): apartment rents by class and submarket, current retail rent, operating expenses, construction costs, land prices, tenant improvement and commission norms, insurance, index rates and lender spreads, impact fees, property tax rates by tax area.
- **Balance test (D-014):** single-deal version done in Phase 2. The full version runs in Phase 3, when the property generator exists.
- **Kal to rule on:** the figures marked assumed, the D-020 design values, long-run vacancy and expense growth, and the hand-checked cases in `tests/conventions.test.ts`.
