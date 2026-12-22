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
