# Decisions

Choices that settle something the spec left open, or change it. Newest decisions go at the bottom. Where this file and `docs/SPEC.md` disagree, this file wins.

"Kal" marks a decision Kal made or approved. "Build" marks a choice made during the build under SPEC rule 6.

## Decided by Kal, December 22, 2026

### D-001 Phase 1 lease scope (Kal)
SPEC section 2 says build asset types one at a time; Phase 1 says "lease cash flows for all four asset types"; Phase 4 builds the industrial, retail and office lease rules.
**Decision:** Phase 1 builds the shared lease arithmetic the golden tests need (rent steps, free rent, net effective rent, NNN and base-year recoveries, expense caps, percentage rent) plus the multifamily income model. The industrial, retail and office property models are built in Phase 4.

### D-002 Timing convention for returns (Kal)
The engine is monthly, but golden tests G3 and G4 are annual. The same deal gives 7.891% unlevered on annual timing and 8.116% on monthly timing (levered: 10.416% and 10.633%). That gap is almost the whole 25 bps Excel import tolerance.
**Decision:** Timing (annual or monthly) is an explicit engine setting. The Excel check reruns the player's assumptions on the timing his Submission sheet declares, annual by default. Actual results run monthly. Post-mortems rerun the locked assumptions monthly, so underwritten and actual are compared like for like.

### D-003 Preferred return accrual (Kal)
"8%, compounded annually" does not say what happens inside a year when distributions are monthly.
**Decision:** The preferred return accrues monthly at the rate that equals 8.00% a year, which is (1.08)^(1/12) - 1 a month. This is the same as paying equity first until it has earned an 8% IRR, and it reproduces G5 exactly. The convention is stated on screen.

### D-004 Price and property tax solved together (Kal)
The worked trap's $17,550,000 (SPEC section 9, G14) uses a $90,000 tax increase that assumes a $20,000,000 price. At a lower price the reassessment is smaller. The same reset applies to the player's buyer at exit, which SPEC section 17's exit value ignores.
**Decision:** G14 stays exactly as written, as an arithmetic test. The engine also gets a function that solves the price at which the cap rate holds on taxes reassessed at that same price, and the tutorial teaches both steps. In the simulation, buyers price on reassessed taxes. The player's underwriting gets an explicit "taxes at exit" input.

### D-005 Where the code lives (Kal)
**Decision:** A private GitHub repository named `deal-desk`. Each phase is a reviewable change.

### D-014 Stage 1 economics (Kal)
1. Starting cash stays $750,000. Stage 1 overhead is $3,000 a month.
2. Overhead rises to $6,000 a month only when the player chooses to hire, which also adds attention capacity. Not available before Phase 5.
3. Fees apply only to deals with outside investors, starting in Phase 5: 1.5% of purchase price at closing, and 1.5% a year of invested equity. Both are tunable, disclosed to investors, included in sources and uses or deal cash flow, and paid before the waterfall. They reduce investor returns. Golden test G5 does not change.
4. The player is never paid a fee on a deal funded only with his own cash.
5. Negative carry in Stage 1 is intentional. Monthly burn and months of cash remaining are shown at all times.
6. Balance test: a player who invests $600,000 in one typical deal and loses $25,000 a year on dead deals should last about 3 years without a sale or refinance. Reported across many seeds as a range, including how often the player runs out of cash before the end of year 2. It needs the property generator, so it first runs in Phase 3.

SPEC sections 5, 13 and 20 were updated to match. The values are in `data/tuning/tuning.json`.

Arithmetic behind the 3-year target, using assumptions that are not sourced figures (6.0% bank rate, 30-year amortization, 3% closing costs) and the reported 5.3% multifamily cap rate: $600,000 buys a deal of about $1.36M with a loan near 59% of price, limited by a 1.25x DSCR. It pays about $14,400 a year after debt service. Overhead of $36,000 plus $25,000 of dead deals, less $14,400, burns about $46,600 a year, so the remaining $150,000 lasts about 3.2 years. This counts no capital repairs or reserves: one $30,000 roof cuts it to about 2.6 years.

## Fixes to weak spots in the spec (in the approved Phase 0 plan)

### D-006 Tax bills follow budgets, not values (Build)
Utah's certified tax rate falls when values rise, so a taxing entity collects about the same revenue plus new growth. Tax bills in the market model follow the taxing entities' budgets. A sale is the event that resets one property's share. G9 is unaffected. Still to do: confirm against the Utah State Tax Commission's own description before this is encoded in Phase 3.

### D-007 Required returns are a tuning table (Build)
"Fair risk-adjusted return" (SPEC section 6) is undefined, and the 15% / 35% / 50% deal mix depends on it. A required-return table by risk level goes in the tuning data. **Kal approves it before Phase 3.**

### D-008 Post-mortem is a four-step bridge (Build)
The spec's leverage, market and property effects sum to actual levered IRR minus underwritten unlevered IRR, and do not separate the player's forecast error from market luck. The post-mortem instead bridges from underwritten levered IRR to actual levered IRR in four steps: the player's market view against the neutral forecast (judgment), the neutral forecast against the actual market (luck), property and execution, then financing. The neutral forecast is saved in the locked record from Phase 3.

### D-009 New golden tests need Kal's check (Build)
The spec has no expected values for interest-only periods, actual/360, floating rates and caps, prepayment costs, expense caps, or multifamily income. Each new test case is written with its hand derivation and Kal checks it before it is locked. Expected values are never tuned to make a test pass.

### D-010 Returns are pre-tax (Build)
All returns are before income tax and are labelled so. The exit tax estimate stays a labelled simplification.

### D-011 How truth is kept from the screens (Build)
Types alone cannot do it. Three things do: one function (`buildPropertyView`) builds every view as a frozen copy; a layer rule stops screens and the Excel layer importing simulation code; a canary test plants marker values in the truth and fails if any reaches a view. With no server, the truth still sits in browser memory and the save file, so this stops accidents, not a determined player.

Knowledge is kept per actor (player, each lender, each rival), not just for the player. Documents are claims: a record of what someone said, with a source and a date. Reliability is shown only as the kind of source, never as a score derived from the truth.

### D-012 Data record format (Build)
Added to the spec's format: `retrievedOn`, `definition`, `low` and `high`, plus `id`, `measure` and `asOfPeriodEnd`. A record marked `reported` or `verified` must name its source, URL and retrieval date. `verified` means checked against the primary source; a value confirmed only in a summary document stays `reported`.

Lender and investor types carry descriptions only until their terms are researched, so no realistic-looking placeholder number exists.

### D-013 Saves, replays and locked records (Build)
A save holds state snapshots as the authority, plus the action log. A locked underwriting record stores its computed outputs with the engine and data versions that produced them. The "same seed, same actions, same world" test applies within one version of the game.

One underwriting-input schema is designed in Phase 1. The Excel Submission sheet, the in-game form and the locked record are all generated from it.

## Technical choices (Build)

### D-015 Tools
Versions and licences were read from the npm registry on December 22, 2026.

| Need | Choice | Why |
|---|---|---|
| Language | TypeScript 6.0.3, strict | The newest release is 7.1, but typescript-eslint 8.77 supports versions below 6.1. Move up when it does. |
| App and build | React 19.3, Vite 8.4 (MIT) | Named in the spec. |
| Tests | Vitest 5.1 (MIT) | Named in the spec. Needs Node.js 22.12 or newer. |
| Layer rules | dependency-cruiser 18.9, ESLint 10 (MIT) | Fails the build on a forbidden import, including type-only imports. |
| Data checking | Zod 4.6 (MIT) | Data files, saves and submissions are checked when loaded. |
| Randomness | Own sfc32 generator seeded by xmur3, one named stream per subject | No dependency, fully saveable state. |
| Dates | Own `CalendarDate` ("YYYY-MM-DD") | The engine may not read the system clock. |
| Money | Ledger in whole cents; engine at full numeric precision, rounded for display only | SPEC section 17. Built in Phase 1. |

Chosen but not installed until the phase that uses them (re-check versions then): `idb` for IndexedDB, ExcelJS behind the project's own adapter (its last release was October 2023; SheetJS on npm is stuck at a March 2022 version with a known vulnerability), MapLibre GL with OpenFreeMap tiles (no key, no uptime guarantee), Playwright.

`src/schema` was added to the spec's folder list as a home for the data file formats. It imports nothing, and the engine may not import it.

## Phase 1

### D-016 Conditions on Phase 1 (Kal, December 22, 2026)
Kal approved four conditions on the Phase 1 work:
1. **The lease model is designed for all four asset types now**, so Phase 4 does not force a rebuild. One `Lease` record has four parts: rent, expense structure (gross, NNN with optional caps, base-year stop), percentage rent, and co-tenancy. See `docs/LEASE_DESIGN.md`. G7 and G8 stay in Phase 1, and test N9 proves the general model reproduces both.
2. **Timing is a required field** on every underwriting submission, with no default. The player's Excel is checked on the timing it declares. Actual results run monthly. Post-mortems compare both sides on the same timing. **Every IRR is labelled with its timing wherever it appears**: the engine returns IRRs with their timing attached.
3. **The preferred return is an 8% effective annual IRR hurdle**, with a monthly rate of 1.08^(1/12) - 1. G5 passes unchanged. Test N1 is the new case with monthly distributions, with its math.
4. **G14's $17,550,000 is labelled "taxes held at the $20M assessment."** Tests N2 and N3 add the consistent version for apartments ($17,774,413 at a 0.605% effective rate) and commercial property ($17,929,577 at 1.10%). The $57,000 management fee stays fixed in both.

Each approved phase is committed and tagged (`phase-0`, `phase-1`, ...). No keys or passwords are ever committed.

### D-017 Conventions chosen in Phase 1 (Build)
Real practice varies on each of these. The choice is stated here and on screen.
- **Multifamily deductions.** Loss to lease, vacancy, concessions and bad debt are each a share of gross potential rent.
- **Market rent given is the year 1 rent.** Growth entry k is the increase from year k to year k + 1.
- **Property tax is entered year by year**, because reassessment after purchase is the player's judgment.
- **Renovations.** A renovated unit is empty for its downtime, then earns market rent plus a premium that grows with market rent. Cost falls in the month work starts.
- **Year 1 cash-on-cash** = year 1 cash flow after debt service and capital items / equity at closing.
- **Equity multiple** = all cash received / all cash paid in.
- **Breakeven occupancy** = (year 1 operating expenses + debt service) / year 1 potential gross income.
- **Stabilized yield on cost** = NOI in the year the player names as stabilized / (price + closing costs + loan fees + renovation cost to that year).
- **Recoveries and percentage rent** are annual calculations spread evenly over the months a lease is in place. Estimates and reconciliations are not modelled.
- **Loans.** The level payment is always computed on 30/360. On actual/360 the same payment is made and interest accrues on actual days, so less principal is repaid (test N5). Underwriting uses 30/360; actual/360 applies to real loans in the game, which have calendar dates.
- **Sensitivity tables.** Each cell reruns the whole underwriting. In the price against interest rate table the loan keeps the same share of price.
- **IRR.** Returned as a labelled result: one rate, none (with the reason), or several (all listed). A missing IRR is never shown as a number.
- **Waterfall with further promote tiers** is supported: a tier ends when cash paid to equity amounts to that tier's IRR on contributed capital. Only the default single-tier structure has a golden test. A multi-tier case needs Kal's check before Phase 5 uses it.

`src/schema` may import the engine's types (and nothing else), so that the submission schema can be proved identical to the engine's input type at build time.

### D-018 Phase 2 may start on unapproved figures (Kal, December 22, 2026)
Kal: "Keep building, phase 2 can start with the research figures marked not yet approved." The researched loan, market and expense figures are loaded with an approval flag set to "not yet approved", shown that way wherever the game displays them, and kept in data files so they are easy to swap. Work stops at the end of Phase 2.

## Phase 2

### D-019 Excel files are written and read with write-excel-file and read-excel-file (Build)
The Phase 0 plan named SheetJS. Its current version is not published on the npm registry, and the registry copy is old. `write-excel-file` and `read-excel-file` are small, maintained, and do only what the spec needs: write plain cells and read plain cells. Nothing in an imported file is run: formulas are read as their last saved values, and only the Submission sheet is used.

Import reads by the key in column A, not by position, so rows may be moved and other sheets added. Every problem names its cell (`Submission!C12`). Tested on files written by the library and on a file re-saved by LibreOffice. **Not tested on files saved by Excel, Google Sheets or Numbers**: none is available on the build machine.

### D-020 Phase 2 design values and stated limits (Build; all tunable, none approved)
Design values live in `data/tuning/tuning.json` with `decidedIn: "D-020"`. They are game-design numbers, not market data, and each is an assumption: seller answers at most 3 offers; counters come down by round and never reveal the seller's limit; earnest money at least 1% of price; one 15-day extension; sale closes 60 days after listing; a forced sale takes 5% off the market price; earliest listing in month 12; committee asks 3 to 5 questions with one follow-up each.

Stated limits, also printed in the game where they apply:
- One deal, one bank, one seller. The seller answers the same day. No rival buyers.
- The loan rate does not move between quote and closing. The bank loan accrues interest on 30/360.
- Operations and loan payments start on the first of the month after closing. No prorations at closing.
- Property tax is paid evenly through the year. The replacement reserve is treated as spent each month.
- No refinancing: the property must be sold before the loan falls due. The sale is at the market price; the player does not negotiate it.
- Attention (hours per week) is not modelled. The status bar says so.
- An unsupported request for a price reduction is refused and counted, with no further effect. Reputation arrives in Phase 3.
- **The market after purchase is a stand-in** (`src/sim/market.ts`): rent growth, vacancy, expense growth and cap rate move year by year around the research values, from the seed. It does not move in year 1. Phase 3 replaces it.
- If an accepted offer cannot close for lack of cash, closing is refused, time stops at the closing date, and the player must walk away and lose the deposit (unless the financing condition applies).
- Running out of cash stops time. The only way forward is a forced sale.

Post-mortem (builds on D-008): forecast and actual are always compared on monthly timing, labelled. The bridge is on the unlevered IRR, in a fixed order that is printed with it: underwriting, then the deal actually closed and held, then property and execution under the market a careful buyer would have expected, then the market. The steps sum exactly. Leverage is shown separately. The verdict judges the forecast as well as the search for clues: a player who finds everything but buys a deal his own model said would lose money is told so.

Engine change: `MultifamilyInputs` gained `capitalItems` (a dated one-time cost). No golden or new-case expected value changed.

Data records gained a required `approval` field (`approved` or `not-yet-approved`). Every record is `not-yet-approved` today.

### D-021 Advice taken from the advisor thread on Phase 2 (Build; the advisor is also Claude and wrote the spec, so this is not an independent check)
The advice concerns what the deal hides and teaches, so its detail is in `docs/SPOILERS_PHASE2.md`. Not spoilers: Excel import reads by key and names the cell; the bank's quote states exactly how the loan amount is set; a price reduction is granted only on a finding in a report the player holds; counters never reveal the seller's limit; running out of cash has a real, shown consequence.

### D-022 Advisor's Phase 1 review: recommendations deferred for Kal (Build)
The advisor recomputed N1 to N10 (38 values) and agrees with all of them. That satisfies neither D-009 nor independence: Kal's check is still owed. Full text: `docs/reviews/phase1-review.md`.

It recommends six changes to D-017. **None is applied.** Each changes a finance convention, so each is Kal's call:
1. Underwriting refuses actual/360 loans. Let it use the day count on the loan quote. (Phase 2 avoids the mismatch by making the bank loan 30/360.)
2. Year 1 cash-on-cash: take renovation capital out of the numerator and add the renovation budget to the denominator; show the after-capital figure as a second line.
3. Breakeven occupancy: divide by gross potential rent less loss to lease, plus other income, not by rent at full market.
4. Renovations: vacancy, concessions and bad debt are taken on units already deducted as renovation downtime. Apply them net of downtime.
5. Price against interest rate table: the loan stays at the same share of price even where the DSCR test would fail, and tax and closing costs do not move with price.
6. DSCR and debt yield use NOI before reserves; lenders size after reserves. Label which is shown, or show both. (The Phase 2 screen labels it.)

Test gaps it named, also open: N1 never returns capital mid-stream; N7 has no renovation; N10's second co-tenancy remedy cannot catch a bug in the total and needs a "lesser of" cap; N10's first remedy needs a breakpoint choice on the lease; N8 caps all recoverable expenses where real caps cover controllable ones only. One further note of its bears on the Phase 2 deal and is in the spoiler file.

One more item from the same review applies to Phase 2: the loan ledger uses the unrounded monthly payment and rounds each posting to the cent. A real loan pays a payment rounded to the cent. The difference is a few cents over the loan and the ledger still reconciles exactly, but it should be changed before real loan documents are compared with the ledger.

### D-023 Advisor's Phase 2 review: what was fixed and what waits for Kal (Build)
Full text, with hidden facts: `docs/reviews/phase2-review-SPOILERS.md`. The advisor is also Claude and wrote the spec, so this is a second look, not an independent one. It confirmed that the bridge sums exactly, that the market step holds only the market, and the year 1 cash flow by hand.

Fixed in Phase 2:
1. **The post-mortem now separates the player's market view from the property.** The bridge has five lines: underwriting; the deal actually closed and held; your market view against the evidence (your rent growth, vacancy, expense growth and exit cap rate replaced by the research figures you were given); property and execution; market. A market view worth more than 1 point of return on the hopeful side is named in the verdict and gets its own lesson. This restores what D-008 promised. The 1 point threshold is a design value.
2. **The bank's appraisal fee is a financing cost.** It moved from the unlevered time-0 outflow to the levered one, with the loan fee.
3. **A property tax forecast more than 25% above the actual is called "overstated", not "priced".**
4. The Portfolio screen says the per-unit reserve covers routine replacements only.
5. The balance report has a sensitivity table. The seed spread is no longer presented as a range of outcomes.

**Not fixed: needs Kal, because it is a market figure.** The "neutral" market, used for fair value and for judging the player's market view, holds this year's research figures flat for eight years. The advisor's objection, which I think is right: a market does not price on one weak year lasting for ever, so this biases both the deal's value and the judgment of any player who assumes a recovery. The fix is a sourced long-run rent growth and expense growth, with the neutral path moving from today's figure to the long-run one over two or three years; fair value, asking price and the seller's minimum then recompute, since all are derived. Until then the bridge states that holding today's figures flat is itself an unapproved assumption.

Left for Phase 3 tuning: loss to lease is fixed for ever in the truth; the seller grants all of a supported finding; selling costs of 3% are assumed and may be low for a small building.

Research for this arrived on December 22, 2026 and is **not applied**: long-run rent growth 2.5% a year (range 2.0 to 3.0%), vacancy 5.5%, expense growth 3.5% (a judgment), reached by year 3. Sources and dates are in the research document, section "Long-run rent growth and the return to it". Applying it changes fair value, the asking price and the seller's minimum, so it changes the deal Kal is about to play. It waits for his approval of the figures and of the path's shape.

### D-024 Kal's approvals of December 22, 2026 (Kal: "approved")
Kal approved three things the coordinator put to him together. All are now in.

**1. The expected rent growth path (settles D-023):** +1.0% in year 1, +2.0% in year 2, +2.5% a year from year 3. Two new data records carry the year 2 and long-run figures with their sources. Vacancy (6.0%), expense growth (4.0%) and the cap rate (5.8%) stay flat: the research thread also proposed a long-run vacancy of 5.5% and expense growth of 3.5%, but those were not in what Kal approved, and the 3.5% is a judgment. They wait for him.

Effect on the first deal: the asking price, the seller's limit and the tax clue do not change, because the building is valued on year 1 income. What changes is what a careful forecast shows, and the sale value in later years. Numbers are in the spoiler file.

**2. Loan and market figures.** The 21 figures in the bank loan and small apartment files that have a named source are marked approved. Kal's caution, recorded: the loan terms come from national broker sites, not a Salt Lake City bank; fine for play, to be checked with a local lender before relying on them. **Still not approved:** every figure marked `assumed` (closing costs, the bank's vacancy floor, appraisal fee, commitment time, credit loss, insurance, repairs, utilities, administrative, reserve, selling costs, and all report costs and lead times), the 13 older benchmarks, the D-020 design values and the required-return table (D-007).

**3. The six convention changes in D-022.** This replaces the matching lines of D-017.
1. Underwriting accepts an actual/360 loan when given an assumed closing date. The Phase 2 bank loan stays 30/360.
2. Year 1 cash-on-cash = cash flow after debt service and reserves, before renovation capital / (equity at closing + renovation budget). The after-all-capital figure is shown as a second line.
3. Breakeven occupancy = (year 1 expenses + debt service) / (market rent less loss to lease, plus other income).
4. Vacancy, concessions and bad debt are charged on rent net of renovation downtime.
5. The price against interest rate table sizes the loan as the lower of its share of price and what the lender's coverage test allows on year 1 NOI after reserves, marks the cells where the loan was cut, and states that property tax and closing costs are held.
6. DSCR and debt yield are shown both before and after reserves, each labelled. The Excel check still compares the before-reserves DSCR, as the workbook's Read Me says.

No golden test value (G1 to G14) and no N1 to N10 value changed: none of those cases has a renovation, loss to lease in a breakeven figure, or an actual/360 underwriting. `projectDeal`'s own cash-on-cash (G4) is untouched; the new definition lives in `underwrite`. Each change has a hand-checked case in `tests/conventions.test.ts`. Those cases are new and, like N1 to N10, await Kal's check (D-009).

### D-025 A 3D neighborhood replaces the flat map: Phase 2.5 (Kal: "Approve, start step 1")
On December 23, 2026 Kal said the game felt vague and hard to follow and asked for the feel of a city game. He looked at a drawn street sample and a 3D sample, chose the 3D one ("I like this a lot, I think we should work from here"), and approved a four-step plan. SPEC sections 3, 8, 18, 20 and 21 changed to match, in both copies.

What was decided, and why:
1. **The 3D neighborhood is the main screen and the flat map is gone.** MapLibre and the outside tile service are removed, so the game no longer needs a map service to play. Two maps would have been two things to maintain and explain.
2. **The finance does not change.** The scene draws and never calculates. The engine and the ledger remain the only source of numbers.
3. **A deal's building shows only what the player has learned.** In step 1 that is its name and stage, so it is a plain shape. From step 2 the scene needs each apartment's status as the player knows it; that view must come through `buildPropertyView` and be added to the truth-boundary test. Until then the scene receives only `GameView.listing` and `GameView.stage`.
4. **Streets and buildings are generated scenery, not a map of Salt Lake City.** The page says so. The building machine cannot reach map services, and real building outlines with invented problems attached would break the promise that the game describes no real building as for sale or distressed. Real streets with generated buildings on them are a possible fifth step that needs Kal's approval and a recorded license check. The scenery's sizes and colors live in `src/ui/scene`: they are drawing choices, not market data, so they are not in `/data`.
5. **Nothing is drawn that the game does not model.** The samples showed renovations and a rival building going up. The one-deal game has neither, so the scene does not show them. They wait for the Phase 3 market.
6. **Frame rate floor: 30 a second in the widest view on Kal's PC, target 60.** The sample ran at 35 to 60 there. Step 1 computes shadows once instead of every frame, caps sharpness on high-resolution screens, and adds a "Light" setting with no shadows or traffic that draws a frame only when the camera moves. On "Full" the traffic moves, so frames are drawn continuously. The building machine has no graphics card, so the speed can only be measured by Kal; the page shows it.
7. **The deal list stays under the scene** and opens the deal when 3D cannot start. A browser test covers both cases.

### D-026 Interface refresh and a full offering memorandum (Kal: "complete refresh and new feel", December 23, 2026)

Kal said the screens around the 3D map felt "monotoned" and "cluttered or scattered", asked for the important things to jump out, a better organized Deal Desk, and an offering memorandum that opens on its own in the standard structure with photos, the broker's pro forma and the rent roll. He was away and said to guess his answers and record them. What was decided, and which parts are guesses:

1. **One dark theme, four colors with fixed meanings.** Amber is your move, green is cash and done, red is a deadline or money at risk, blue is documents and information. A word always says the same thing as the color. No color says whether a deal is good or bad (SPEC section 2). Kal chose dark with bolder color.
2. **A "Next step" line under the status bar** says where the deal stands and which moves are open, with a button that goes there. It lists what can be done, never what should be found. *Guess:* Kal wants this; it is what "the next step should jump out" asks for.
3. **The Deal Desk opens on a new Overview tab** with a stage rail, the road to an offer (the same checklist the offer screen uses), the contract clock once under contract, what is on its way, and the latest documents. The existing tabs and their buttons are unchanged.
4. **The offer form shows the offer as a letter beside the inputs.** It repeats the terms typed in and calculates nothing.
5. **The offering memorandum has the standard sections:** confidentiality and disclaimer, executive summary, investment highlights, property description, photographs, location, unit mix and rents, rent roll, year 1 pro forma, offer process. It opens over the whole window from the Documents tab. It stays a broker's sales document and unlocks with the confidentiality agreement (Kal: yes to both).
6. **No new fact entered the memorandum.** Every number in the new sections was already in the old memorandum, the teaser or the rent roll sent with it, or is one of those divided by another (price per unit, price per square foot). The pro forma table is unchanged. The location page is description only, with no market figure. The rent roll page repeats the seller's rent roll without tenant names.
7. **Photos are AI-made illustrations** (Canva's image tool, on Kal's account, December 23, 2026), labeled as illustrations in the memorandum, and are scenery: nothing in them is evidence about the property. *Guess:* four photos (front, back, living room, kitchen) are enough for one small building.
8. **Small motion only where something changed:** a strip of what just arrived, the change in cash after a move, a short fade between pages. It is switched off for people who ask their system for reduced motion.
9. **Frame rate:** Kal left it to the build. The 30 floor and 60 target stand, and speed wins over scenery. The scene itself did not change in this work.

### D-027 The map shows the deal, and steps get their moments (Kal away: "continue grinding this out", December 23, 2026)

A second pass on the same branch, on the coordinator's reading of Kal's "complete refresh and new feel". All of it is a guess at what Kal wants, and none of it touches the finance.

1. **The building on the map is drawn from the facts in the player's view** (`src/ui/scene/subject.ts`), and from nothing else. Grey windows: only a unit count is known. Dim lit windows: the seller's rent roll lists the unit as rented and nobody has checked. Bright or dark windows: the player's own lease audit found the unit paying or not. The board shows the stage. One van at the curb for each thing on its way. A legend under the scene says this in words.
2. **No new view was needed.** The scene reads `view.facts`, which already comes through `buildPropertyView`. The lease audit document now also states its finding as one fact per unit, so the scene can mark apartments the way the report does. That fact is in the report's own text already and is not shown in the Excel export. `tests/truthBoundary.test.ts` plays the real deal and proves no window differs from the others until the audit is in the player's documents.
3. **Moments.** When a step lands (signing, documents arriving, the seller's answer, going under contract, closing, listing, the sale, the game ending) a card says what happened, with a stamp and sheets of paper, and a button to the place it concerns. It sits in the page, never over a button, and the next action or Dismiss or Escape removes it. It is worked out from the view before and after the action, so it can only repeat what the game just told the player.
4. **Portfolio chart.** Cash flow by month as bars, from the same ledger figures as the table under it.
5. **Speed.** Kal's PC measured 25 to 29 frames a second in City view on Full, under the 30 floor. The drawing resolution cap went from 1.5 to 1.25, and the scene now drops to Light by itself after three readings in a row under 30, says so, and tries Full again next visit. The detail added to the building is about 20 small boxes.
6. **The memorandum was reread as a skeptical buyer.** Three sentences that asserted things the game has no facts for (who rents in the neighborhood, new buildings going up, that a local bank would finance it) were cut.
7. **A far-off deadline is no longer red.** The deadline tile turns red only inside 30 days.
8. **The deal on one line.** The Journal opens with a chart of the player's cash from the first day to today, with the contract, the purchase and the sale marked. Cash is the running sum of the cash ledger, the same definition the Journal's totals use. It shows no forecast and no underwriting line: drawing what was underwritten month by month would need the engine to produce it, and that was not built.
9. **Replay on the map.** Under the scene a slider steps through the deal from the listing to today: listed, package received, under contract, bought, each month of ownership, sold. Each stop comes from the player's own records (document dates, the contract, monthly statements, the cash ledger) and the building shows only the facts held by that day, using the date each fact was learned. Looking back changes nothing in the game. The building does not change month to month during ownership because the one-deal game models no per-unit events then; the month's collected income and cash flow are shown in words instead. `tests/truthBoundary.test.ts` checks that no stop before the lease audit shows what the audit found.
10. **Auto-switch to Light**, after measuring on Kal's PC (44 to 51 frames a second on Full in City view with the window in front): readings taken while the window is hidden do not count, and once the player picks Full by hand the scene no longer switches by itself.
11. **The "not ready to offer" list is amber, not red.** It is a to-do list, which is the player's move, not a risk.
